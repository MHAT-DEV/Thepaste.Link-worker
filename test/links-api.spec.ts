import { SELF, env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { sha256Hex } from '../worker/auth/tokens';
import { createShortLink, getQuotaInfo } from '../worker/links/service';
import { handleShortLinkRoute } from '../worker/routes/redirect';
import type { LinkPrincipal } from '../worker/links/identity';
import { API_ERROR_CODES, type ApiFailure } from '../src/shared/api';
import {
	GUEST_COOKIE_NAME,
	LINK_QUOTAS,
	getQuotaWindow,
	type LinkListData,
	type LinkQuotaData,
	type ShortLinkData,
} from '../src/shared/links';
import { AUTH_COOKIE_NAMES } from '../src/shared/auth';
import {
	authFetch,
	BASE_URL,
	createJar,
	findSetCookie,
	getSetCookies,
	DEFAULT_TEST_IP,
} from './helpers/auth';
import {
	createLinkForTest,
	createMember,
	deleteLinkForTest,
	expectFailure,
	expectSuccess,
	guestCookieValue,
	initGuest,
	patchLinkForTest,
	resetLinkData,
} from './helpers/links';

async function createGuestJar(ip = DEFAULT_TEST_IP): Promise<Map<string, string>> {
	const jar = createJar();
	await initGuest(jar, ip);
	return jar;
}

async function readQuota(jar: Map<string, string>): Promise<LinkQuotaData> {
	const result = await authFetch('/api/links/quota', { method: 'GET', jar });
	return expectSuccess<LinkQuotaData>(result);
}

async function createOk(jar: Map<string, string>, body: Record<string, unknown>) {
	const result = await createLinkForTest(jar, body);
	const link = expectSuccess<ShortLinkData>(result);
	expect(result.response.status).toBe(201);
	return link;
}

async function redirect(path: string, method = 'GET'): Promise<Response> {
	return SELF.fetch(`${BASE_URL}${path}`, { method, redirect: 'manual' });
}

beforeEach(async () => {
	await resetLinkData();
});

describe('guest identity cookies', () => {
	it('issues a secure HttpOnly SameSite=Lax persistent guest cookie and stores only its hash', async () => {
		const jar = createJar();
		const result = await initGuest(jar);
		const quota = expectSuccess<LinkQuotaData>(result);
		expect(quota.accountType).toBe('guest');
		expect(quota.dailyLimit).toBe(LINK_QUOTAS.guest.dailyLimit);
		expect(quota.used).toBe(0);
		expect(quota.remaining).toBe(5);

		const cookie = findSetCookie(getSetCookies(result.response), GUEST_COOKIE_NAME);
		expect(cookie).toBeDefined();
		expect(cookie).toContain('Path=/');
		expect(cookie).toContain('HttpOnly');
		expect(cookie).toContain('Secure');
		expect(cookie).toContain('SameSite=Lax');
		expect(cookie).toContain('Max-Age=31536000');
		expect(cookie).not.toMatch(/Domain=/i);

		const token = guestCookieValue(jar);
		expect(token).toMatch(/^[A-Za-z0-9_-]{32,128}$/);

		const created = await createOk(jar, { url: 'https://example.com/guest' });
		expect(created.originalUrl).toBe('https://example.com/guest');
		const linkRow = await env.DB.prepare('SELECT guest_key_hash FROM short_links WHERE id = ?')
			.bind(created.id)
			.first<{ guest_key_hash: string }>();
		expect(linkRow?.guest_key_hash).toBe(await sha256Hex(token));
		expect(linkRow?.guest_key_hash).not.toBe(token);

		const secondRead = await authFetch('/api/links/quota', { method: 'GET', jar });
		expect(findSetCookie(getSetCookies(secondRead.response), GUEST_COOKIE_NAME)).toBeUndefined();
	});

	it('does not trust malformed or client-supplied guest tokens', async () => {
		const jar = createJar();
		jar.set(GUEST_COOKIE_NAME, 'not-a-valid-token');
		const result = await initGuest(jar);
		expect(expectSuccess<LinkQuotaData>(result).used).toBe(0);
		expect(guestCookieValue(jar)).not.toBe('not-a-valid-token');
	});
});

describe('daily quotas', () => {
	it('allows exactly 5 guest links and rejects the 6th without consuming quota', async () => {
		const jar = await createGuestJar();
		for (let index = 0; index < 5; index += 1) {
			await createOk(jar, { url: `https://example.com/guest/${index}` });
		}

		const quota = await readQuota(jar);
		expect(quota.accountType).toBe('guest');
		expect(quota.used).toBe(5);
		expect(quota.remaining).toBe(0);

		const rejected = await createLinkForTest(jar, { url: 'https://example.com/guest/6' });
		const error = expectFailure(rejected, 429, API_ERROR_CODES.DAILY_QUOTA_EXCEEDED);
		expect(error.params).toMatchObject({
			accountType: 'guest',
			dailyLimit: 5,
			used: 5,
			remaining: 0,
		});
		expect(typeof error.params?.resetAt).toBe('string');
		expect(rejected.response.headers.get('Retry-After')).toMatch(/^\d+$/);

		expect(await readQuota(jar)).toMatchObject({ used: 5, remaining: 0 });
		const rows = await env.DB.prepare('SELECT COUNT(*) AS count FROM short_links').first<{
			count: number;
		}>();
		expect(rows?.count).toBe(5);
	});

	it('allows exactly 10 member links and rejects the 11th', async () => {
		const jar = createJar();
		await createMember(jar, 'quota_member');
		expect(await readQuota(jar)).toMatchObject({
			accountType: 'member',
			dailyLimit: 10,
			used: 0,
			remaining: 10,
		});

		for (let index = 0; index < 10; index += 1) {
			await createOk(jar, { url: `https://example.com/member/${index}` });
		}

		const rejected = await createLinkForTest(jar, { url: 'https://example.com/member/11' });
		expectFailure(rejected, 429, API_ERROR_CODES.DAILY_QUOTA_EXCEEDED);
		expect(await readQuota(jar)).toMatchObject({ used: 10, remaining: 0 });
	});

	it('keeps guest and member quotas separate', async () => {
		const guestJar = await createGuestJar();
		for (let index = 0; index < 5; index += 1) {
			await createOk(guestJar, { url: `https://example.com/guest/${index}` });
		}
		expectFailure(
			await createLinkForTest(guestJar, { url: 'https://example.com/guest/6' }),
			429,
			API_ERROR_CODES.DAILY_QUOTA_EXCEEDED,
		);

		const memberJar = createJar();
		await createMember(memberJar, 'separate_member');
		expect(await readQuota(memberJar)).toMatchObject({ used: 0, remaining: 10 });
		await createOk(memberJar, { url: 'https://example.com/member/1' });
		expect(await readQuota(memberJar)).toMatchObject({ used: 1, remaining: 9 });
	});

	it('does not consume quota for failed creations', async () => {
		const jar = await createGuestJar();
		await createOk(jar, { url: 'https://example.com/one', alias: 'taken' });

		expectFailure(
			await createLinkForTest(jar, { url: 'javascript:alert(1)' }),
			422,
			API_ERROR_CODES.VALIDATION_FAILED,
		);
		expectFailure(
			await createLinkForTest(jar, { url: 'not a url' }),
			422,
			API_ERROR_CODES.VALIDATION_FAILED,
		);
		expectFailure(
			await createLinkForTest(jar, { url: 'https://example.com/two', alias: 'login' }),
			422,
			API_ERROR_CODES.VALIDATION_FAILED,
		);
		expectFailure(
			await createLinkForTest(jar, { url: 'https://example.com/three', alias: 'taken' }),
			409,
			API_ERROR_CODES.ALIAS_TAKEN,
		);

		expect(await readQuota(jar)).toMatchObject({ used: 1, remaining: 4 });
		const count = await env.DB.prepare('SELECT COUNT(*) AS count FROM short_links').first<{
			count: number;
		}>();
		expect(count?.count).toBe(1);
	});

	it('does not consume quota on edit or restore quota on delete', async () => {
		const jar = await createGuestJar();
		const link = await createOk(jar, { url: 'https://example.com/before' });
		expect(await readQuota(jar)).toMatchObject({ used: 1, remaining: 4 });

		const updated = await patchLinkForTest(jar, link.id, { url: 'https://example.com/after' });
		expect(expectSuccess<ShortLinkData>(updated).originalUrl).toBe('https://example.com/after');
		expect(await readQuota(jar)).toMatchObject({ used: 1, remaining: 4 });

		const toggled = await patchLinkForTest(jar, link.id, { status: 'disabled' });
		expect(expectSuccess<ShortLinkData>(toggled).status).toBe('disabled');
		expect(await readQuota(jar)).toMatchObject({ used: 1, remaining: 4 });

		const deleted = await deleteLinkForTest(jar, link.id);
		expect(expectSuccess<{ deleted: true; id: string }>(deleted)).toEqual({
			deleted: true,
			id: link.id,
		});
		expect(await readQuota(jar)).toMatchObject({ used: 1, remaining: 4 });
	});

	it('resets quota at Bangkok midnight (UTC+7), not UTC midnight', async () => {
		const beforeMidnight = Date.parse('2026-12-16T16:59:59.000Z');
		const afterMidnight = Date.parse('2026-12-16T17:00:00.000Z');
		const guestKeyHash = await sha256Hex('test-guest-token-for-midnight-reset');
		const principal: LinkPrincipal = {
			accountType: 'guest',
			membership: null,
			dailyLimit: 5,
			ownerType: 'guest',
			userId: null,
			guestKeyHash,
			quotaKey: `guest:${guestKeyHash}`,
			ipKey: null,
			networkKey: null,
			guestCookie: null,
		};

		await env.DB.prepare(
			`INSERT INTO daily_link_quotas (quota_key, quota_date, account_type, used_count, updated_at)
			 VALUES (?, '2026-12-16', 'guest', 5, ?)`,
		)
			.bind(principal.quotaKey, new Date(beforeMidnight).toISOString())
			.run();

		const before = await getQuotaInfo(env.DB, principal, beforeMidnight);
		expect(before).toMatchObject({
			quotaDate: '2026-12-16',
			used: 5,
			remaining: 0,
			resetAt: '2026-12-16T17:00:00.000Z',
		});

		const after = await getQuotaInfo(env.DB, principal, afterMidnight);
		expect(after).toMatchObject({
			quotaDate: '2026-12-17',
			used: 0,
			remaining: 5,
			resetAt: '2026-12-17T17:00:00.000Z',
		});

		const created = await createShortLink(
			env.DB,
			principal,
			{ url: 'https://example.com/after-midnight' },
			BASE_URL,
			{ nowMs: afterMidnight },
		);
		expect(created.code).toHaveLength(7);
		expect(
			await getQuotaInfo(env.DB, principal, afterMidnight),
		).toMatchObject({ used: 1, remaining: 4 });
		expect(
			await getQuotaInfo(env.DB, principal, beforeMidnight),
		).toMatchObject({ used: 5, remaining: 0 });
	});

	it('prevents parallel requests from exceeding the guest quota', async () => {
		const jar = await createGuestJar();
		const requests = Array.from({ length: 10 }, (_, index) =>
			createLinkForTest(jar, { url: `https://example.com/parallel/${index}` }),
		);
		const results = await Promise.all(requests);
		const created = results.filter((result) => result.response.status === 201);
		const rejected = results.filter((result) => result.response.status === 429);
		expect(created).toHaveLength(5);
		expect(rejected).toHaveLength(5);
		for (const result of rejected) {
			expectFailure(result, 429, API_ERROR_CODES.DAILY_QUOTA_EXCEEDED);
		}
		expect(await readQuota(jar)).toMatchObject({ used: 5, remaining: 0 });
		const count = await env.DB.prepare('SELECT COUNT(*) AS count FROM short_links').first<{
			count: number;
		}>();
		expect(count?.count).toBe(5);
	});

	it('reports the quota window in the existing API envelope', async () => {
		const jar = await createGuestJar();
		const result = await authFetch('/api/links/quota', { method: 'GET', jar });
		expect(result.payload?.ok).toBe(true);
		expect(result.payload?.meta.requestId).toBeTruthy();
		expect(result.response.headers.get('Cache-Control')).toBe('no-store');
		const quota = expectSuccess<LinkQuotaData>(result);
		const currentWindow = getQuotaWindow(Date.now());
		expect(quota.quotaDate).toBe(currentWindow.quotaDate);
		expect(quota.resetAt).toBe(currentWindow.resetAt);

		const badMethod = await authFetch('/api/links/quota', { method: 'POST', jar, body: {} });
		expectFailure(badMethod, 405, API_ERROR_CODES.METHOD_NOT_ALLOWED);
	});
});

describe('short link creation and validation', () => {
	it('creates unique short codes and returns the short URL', async () => {
		const jar = await createGuestJar();
		const links: ShortLinkData[] = [];
		for (let index = 0; index < 5; index += 1) {
			links.push(await createOk(jar, { url: `https://example.com/${index}` }));
		}
		const codes = new Set(links.map((link) => link.code));
		expect(codes.size).toBe(5);
		for (const link of links) {
			expect(link.code).toMatch(/^[a-z0-9]{7}$/);
			expect(link.shortUrl).toBe(`${BASE_URL}/${link.code}`);
			expect(link.status).toBe('active');
			expect(link.clickCount).toBe(0);
			expect(link.expiresAt).toBeNull();
		}
	});

	it('supports normalized custom aliases and rejects duplicate aliases', async () => {
		const jar = await createGuestJar();
		const created = await createOk(jar, {
			url: 'https://example.com/alias',
			alias: '  My-Link_1  ',
		});
		expect(created.code).toBe('my-link_1');
		expect(created.shortUrl).toBe(`${BASE_URL}/my-link_1`);

		const duplicate = await createLinkForTest(jar, {
			url: 'https://example.com/dup',
			alias: 'my-link_1',
		});
		expectFailure(duplicate, 409, API_ERROR_CODES.ALIAS_TAKEN);
		expect(await readQuota(jar)).toMatchObject({ used: 1 });
	});

	it('validates unsafe URLs, malformed URLs, aliases, and reserved routes', async () => {
		const jar = await createGuestJar();
		const unsafe = await createLinkForTest(jar, { url: 'javascript:alert(1)' });
		expectFailure(unsafe, 422, API_ERROR_CODES.VALIDATION_FAILED);
		expect((unsafe.payload as ApiFailure).error.issues?.[0]).toMatchObject({
			path: 'url',
			code: 'UNSAFE_URL',
		});

		for (const unsafeUrl of ['data:text/html,<h1>x</h1>', 'file:///etc/passwd', 'ftp://example.com/x']) {
			const result = await createLinkForTest(jar, { url: unsafeUrl });
			const failure = expectFailure(result, 422, API_ERROR_CODES.VALIDATION_FAILED);
			expect(failure.code).toBe(API_ERROR_CODES.VALIDATION_FAILED);
			expect((result.payload as ApiFailure).error.issues?.[0]?.code).toBe('UNSAFE_URL');
		}

		const malformed = await createLinkForTest(jar, { url: 'https://' });
		expectFailure(malformed, 422, API_ERROR_CODES.VALIDATION_FAILED);
		expect((malformed.payload as ApiFailure).error.issues?.[0]?.code).toBe('INVALID_URL');

		for (const alias of ['login', 'dashboard', 'api', 'p', 'u', 'links', 'assets', 'test-bindings']) {
			const reserved = await createLinkForTest(jar, {
				url: 'https://example.com/reserved',
				alias,
			});
			expectFailure(reserved, 422, API_ERROR_CODES.VALIDATION_FAILED);
			const issues = (reserved.payload as ApiFailure).error.issues ?? [];
			expect(issues.some((issue) => issue.path === 'alias' && issue.code === 'RESERVED')).toBe(
				true,
			);
		}

		for (const alias of ['ab', 'a'.repeat(33), '-bad', 'bad-', 'bad space', 'bad!']) {
			const invalid = await createLinkForTest(jar, {
				url: 'https://example.com/bad-alias',
				alias,
			});
			expectFailure(invalid, 422, API_ERROR_CODES.VALIDATION_FAILED);
		}

		const pastExpiry = await createLinkForTest(jar, {
			url: 'https://example.com/past',
			expiresAt: '2020-01-01T00:00:00.000Z',
		});
		expectFailure(pastExpiry, 422, API_ERROR_CODES.VALIDATION_FAILED);
		expect(await readQuota(jar)).toMatchObject({ used: 0, remaining: 5 });
	});

	it('retries generated-code collisions and accepts a future expiry', async () => {
		const guestKeyHash = await sha256Hex('collision-test-guest');
		const principal: LinkPrincipal = {
			accountType: 'guest',
			membership: null,
			dailyLimit: 5,
			ownerType: 'guest',
			userId: null,
			guestKeyHash,
			quotaKey: `guest:${guestKeyHash}`,
			ipKey: null,
			networkKey: null,
			guestCookie: null,
		};
		const first = await createShortLink(
			env.DB,
			principal,
			{ url: 'https://example.com/first' },
			BASE_URL,
			{ generateCode: () => 'aaaaaaa' },
		);
		expect(first.code).toBe('aaaaaaa');

		const codes = ['aaaaaaa', 'bbbbbbb'];
		const second = await createShortLink(
			env.DB,
			principal,
			{ url: 'https://example.com/second' },
			BASE_URL,
			{ generateCode: () => codes.shift() ?? 'ccccccc' },
		);
		expect(second.code).toBe('bbbbbbb');
		expect(
			await getQuotaInfo(env.DB, principal),
		).toMatchObject({ used: 2, remaining: 3 });

		const jar = await createGuestJar();
		const expiry = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
		const link = await createOk(jar, {
			url: 'https://example.com/expires',
			expiresAt: expiry,
		});
		expect(link.expiresAt).toBe(expiry);
	});

	it('requires CSRF protection for state-changing requests', async () => {
		const jar = await createGuestJar();
		const noCsrf = await createLinkForTest(jar, { url: 'https://example.com/x' }, { csrf: null });
		expectFailure(noCsrf, 403, API_ERROR_CODES.CSRF_INVALID);

		const noCookie = await createLinkForTest(
			jar,
			{ url: 'https://example.com/x' },
			{ omitCsrfCookie: true },
		);
		expectFailure(noCookie, 403, API_ERROR_CODES.CSRF_INVALID);
	});
});

describe('link listing, management, and ownership', () => {
	it('lists, searches, updates, and deletes links for the owner', async () => {
		const jar = await createGuestJar();
		const alpha = await createOk(jar, { url: 'https://alpha.example.com/needle', alias: 'alpha-one' });
		const beta = await createOk(jar, { url: 'https://beta.example.com/other', alias: 'beta-two' });

		const list = expectSuccess<LinkListData>(
			await authFetch('/api/links', { method: 'GET', jar }),
		);
		expect(list.links.map((link) => link.id)).toEqual([beta.id, alpha.id]);

		const searched = expectSuccess<LinkListData>(
			await authFetch('/api/links?q=needle', { method: 'GET', jar }),
		);
		expect(searched.links.map((link) => link.id)).toEqual([alpha.id]);

		const byCode = expectSuccess<LinkListData>(
			await authFetch('/api/links?q=beta-two', { method: 'GET', jar }),
		);
		expect(byCode.links.map((link) => link.id)).toEqual([beta.id]);

		const literalWildcard = expectSuccess<LinkListData>(
			await authFetch('/api/links?q=%25', { method: 'GET', jar }),
		);
		expect(literalWildcard.links).toEqual([]);

		const longSearch = expectSuccess<LinkListData>(
			await authFetch(`/api/links?q=${'a'.repeat(90)}`, { method: 'GET', jar }),
		);
		expect(longSearch.links).toEqual([]);

		const tooLong = await authFetch(`/api/links?q=${'a'.repeat(101)}`, { method: 'GET', jar });
		expectFailure(tooLong, 422, API_ERROR_CODES.VALIDATION_FAILED);

		const single = expectSuccess<ShortLinkData>(
			await authFetch(`/api/links/${alpha.id}`, { method: 'GET', jar }),
		);
		expect(single).toMatchObject({ id: alpha.id, code: 'alpha-one' });

		const updated = expectSuccess<ShortLinkData>(
			await patchLinkForTest(jar, alpha.id, {
				url: 'https://updated.example.com/',
				expiresAt: null,
			}),
		);
		expect(updated.originalUrl).toBe('https://updated.example.com/');
		expect(updated.updatedAt >= alpha.updatedAt).toBe(true);

		const emptyPatch = await patchLinkForTest(jar, alpha.id, {});
		expectFailure(emptyPatch, 422, API_ERROR_CODES.VALIDATION_FAILED);

		const badStatus = await patchLinkForTest(jar, alpha.id, { status: 'deleted' });
		expectFailure(badStatus, 422, API_ERROR_CODES.VALIDATION_FAILED);

		const deleted = await deleteLinkForTest(jar, alpha.id);
		expectSuccess<{ deleted: true }>(deleted);
		const missing = await authFetch(`/api/links/${alpha.id}`, { method: 'GET', jar });
		expectFailure(missing, 404, API_ERROR_CODES.LINK_NOT_FOUND);

		const badId = await authFetch('/api/links/not-a-real-id', { method: 'GET', jar });
		expectFailure(badId, 404, API_ERROR_CODES.LINK_NOT_FOUND);
	});

	it('isolates guest links between guests and prevents cross-owner operations', async () => {
		const guestA = await createGuestJar('203.0.113.21');
		const guestB = await createGuestJar('203.0.113.22');
		const link = await createOk(guestA, { url: 'https://example.com/private-a', alias: 'private-a' });

		const listB = expectSuccess<LinkListData>(
			await authFetch('/api/links', { method: 'GET', jar: guestB }),
		);
		expect(listB.links).toEqual([]);

		expectFailure(
			await authFetch(`/api/links/${link.id}`, { method: 'GET', jar: guestB }),
			404,
			API_ERROR_CODES.LINK_NOT_FOUND,
		);
		const patchB = await patchLinkForTest(guestB, link.id, { url: 'https://evil.example.com' });
		expectFailure(patchB, 404, API_ERROR_CODES.LINK_NOT_FOUND);
		const deleteB = await deleteLinkForTest(guestB, link.id);
		expectFailure(deleteB, 404, API_ERROR_CODES.LINK_NOT_FOUND);

		const stillThere = expectSuccess<ShortLinkData>(
			await authFetch(`/api/links/${link.id}`, { method: 'GET', jar: guestA }),
		);
		expect(stillThere.originalUrl).toBe('https://example.com/private-a');
	});

	it('isolates member links between members and from guests', async () => {
		const memberA = createJar();
		const memberB = createJar();
		const guest = await createGuestJar('203.0.113.31');
		await createMember(memberA, 'owner_a', '203.0.113.32');
		await createMember(memberB, 'owner_b', '203.0.113.33');

		const link = await createOk(memberA, { url: 'https://example.com/member-a', alias: 'member-a' });

		const listA = expectSuccess<LinkListData>(
			await authFetch('/api/links', { method: 'GET', jar: memberA }),
		);
		expect(listA.links.map((item) => item.id)).toEqual([link.id]);

		const listB = expectSuccess<LinkListData>(
			await authFetch('/api/links', { method: 'GET', jar: memberB }),
		);
		expect(listB.links).toEqual([]);

		expectFailure(
			await authFetch(`/api/links/${link.id}`, { method: 'GET', jar: memberB }),
			404,
			API_ERROR_CODES.LINK_NOT_FOUND,
		);
		expectFailure(
			await patchLinkForTest(memberB, link.id, { url: 'https://evil.example.com' }),
			404,
			API_ERROR_CODES.LINK_NOT_FOUND,
		);
		expectFailure(
			await deleteLinkForTest(memberB, link.id),
			404,
			API_ERROR_CODES.LINK_NOT_FOUND,
		);

		expectFailure(
			await authFetch(`/api/links/${link.id}`, { method: 'GET', jar: guest }),
			404,
			API_ERROR_CODES.LINK_NOT_FOUND,
		);
	});

	it('does not merge guest links into a newly registered or signed-in member account', async () => {
		const jar = await createGuestJar();
		const guestLink = await createOk(jar, {
			url: 'https://example.com/guest-only',
			alias: 'guest-only',
		});
		expect(jar.has(GUEST_COOKIE_NAME)).toBe(true);

		await createMember(jar, 'merged_check');

		const list = expectSuccess<LinkListData>(
			await authFetch('/api/links', { method: 'GET', jar }),
		);
		expect(list.links).toEqual([]);
		expect(await readQuota(jar)).toMatchObject({ accountType: 'member', used: 0 });

		expectFailure(
			await authFetch(`/api/links/${guestLink.id}`, { method: 'GET', jar }),
			404,
			API_ERROR_CODES.LINK_NOT_FOUND,
		);

		// The guest cookie is still separate from the auth session cookie and can
		// address the guest link when the session is removed.
		jar.delete(AUTH_COOKIE_NAMES.session);
		const guestAgain = expectSuccess<ShortLinkData>(
			await authFetch(`/api/links/${guestLink.id}`, { method: 'GET', jar }),
		);
		expect(guestAgain.code).toBe('guest-only');
	});
});

describe('short-code redirects and click analytics', () => {
	async function waitForClickCount(id: string, expected: number): Promise<number> {
		for (let attempt = 0; attempt < 20; attempt += 1) {
			const row = await env.DB.prepare('SELECT click_count FROM short_links WHERE id = ?')
				.bind(id)
				.first<{ click_count: number }>();
			if ((row?.click_count ?? 0) >= expected) return row?.click_count ?? 0;
			await new Promise((resolve) => setTimeout(resolve, 25));
		}
		return 0;
	}

	it('serves a 200 countdown page on GET/HEAD and counts clicks only when /go redirects', async () => {
		const jar = await createGuestJar();
		const destination = 'https://destination.example.com/landing?x=1';
		const link = await createOk(jar, { url: destination });

		const get = await redirect(`/${link.code}`, 'GET');
		expect(get.status).toBe(200);
		expect(get.headers.get('Location')).toBeNull();
		expect(get.headers.get('Content-Type')).toContain('text/html');
		expect(get.headers.get('Cache-Control')).toBe('no-store');
		expect(get.headers.get('Referrer-Policy')).toBe('no-referrer');
		expect(get.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
		expect(get.headers.get('Content-Security-Policy')).toContain("default-src 'self'");
		expect(get.headers.get('Content-Security-Policy')).toContain("script-src 'self'");
		const html = await get.text();
		expect(html).toContain(`data-seconds="5"`);
		expect(html).toContain(`data-continue-url="/${link.code}/go"`);
		expect(html).toContain(`href="/${link.code}/go"`);
		expect(html).toContain('/countdown.js');
		expect(html).not.toContain(destination);
		expect(html).not.toContain('destination.example.com');
		expect(html).not.toContain('Location');
		expect(html).not.toContain('<div id="root">');

		const head = await redirect(`/${link.code}`, 'HEAD');
		expect(head.status).toBe(200);
		expect(head.headers.get('Location')).toBeNull();
		expect(head.headers.get('Content-Type')).toContain('text/html');
		expect(await head.text()).toBe('');
		expect(head.headers.get('Content-Length')).toBe(
			String(new TextEncoder().encode(html).byteLength),
		);

		expect(await waitForClickCount(link.id, 1)).toBe(0);

		const go = await redirect(`/${link.code}/go`, 'GET');
		expect(go.status).toBe(302);
		expect(go.headers.get('Location')).toBe(destination);
		expect(go.headers.get('Cache-Control')).toBe('no-store');
		expect(go.headers.get('Referrer-Policy')).toBe('no-referrer');
		expect(go.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
		expect(await go.text()).toBe('');
		expect(await waitForClickCount(link.id, 1)).toBe(1);

		const secondGo = await redirect(`/${link.code}/go`, 'GET');
		expect(secondGo.status).toBe(302);
		expect(await waitForClickCount(link.id, 2)).toBe(2);

		const headGo = await redirect(`/${link.code}/go`, 'HEAD');
		expect(headGo.status).toBe(405);
		expect(headGo.headers.get('Allow')).toBe('GET');
		expect(headGo.headers.get('Location')).toBeNull();
		expect(await headGo.text()).toBe('');
		expect(await waitForClickCount(link.id, 2)).toBe(2);

		const post = await redirect(`/${link.code}`, 'POST');
		expect(post.status).toBe(405);
		expect(post.headers.get('Allow')).toBe('GET, HEAD');

		const unknownGo = await redirect('/doesnotexist/go', 'GET');
		expect(unknownGo.status).toBe(404);
		expect(unknownGo.headers.get('Location')).toBeNull();
		expect(unknownGo.headers.get('content-type')).toContain('text/plain');
		expect(await unknownGo.text()).toBe('Not Found');
	});

	it('uses the server-side 3 second countdown for member links and supports Thai/English copy', async () => {
		const jar = createJar();
		await createMember(jar, 'countdown_member');
		const link = await createOk(jar, {
			url: 'https://example.com/member-target',
			alias: 'member-countdown',
		});

		const thai = await redirect('/member-countdown');
		expect(thai.status).toBe(200);
		const thaiHtml = await thai.text();
		expect(thaiHtml).toContain('lang="th"');
		expect(thaiHtml).toContain('data-seconds="3"');
		expect(thaiHtml).toContain('จะเปิดต่ออัตโนมัติใน');
		expect(thaiHtml).not.toContain('https://example.com/member-target');

		const english = await redirect('/member-countdown?lang=en');
		expect(english.status).toBe(200);
		const englishHtml = await english.text();
		expect(englishHtml).toContain('lang="en"');
		expect(englishHtml).toContain('Opening automatically in');
		expect(englishHtml).not.toContain('https://example.com/member-target');
		expect(await waitForClickCount(link.id, 1)).toBe(0);
	});

	it('returns plain 404 for unknown, disabled, and expired links without redirecting', async () => {
		const jar = await createGuestJar();
		const link = await createOk(jar, { url: 'https://example.com/state', alias: 'state-link' });

		const unknown = await redirect('/doesnotexist');
		expect(unknown.status).toBe(404);
		expect(unknown.headers.get('Location')).toBeNull();
		expect(unknown.headers.get('content-type')).toContain('text/plain');
		const unknownBody = await unknown.text();
		expect(unknownBody).toBe('Not Found');
		expect(unknownBody).not.toContain('<div id="root">');

		const unknownHead = await redirect('/doesnotexist', 'HEAD');
		expect(unknownHead.status).toBe(404);
		expect(await unknownHead.text()).toBe('');

		const disabled = expectSuccess<ShortLinkData>(
			await patchLinkForTest(jar, link.id, { status: 'disabled' }),
		);
		expect(disabled.status).toBe('disabled');
		const disabledResponse = await redirect('/state-link');
		expect(disabledResponse.status).toBe(404);
		expect(disabledResponse.headers.get('Location')).toBeNull();
		const disabledGo = await redirect('/state-link/go');
		expect(disabledGo.status).toBe(404);
		expect(disabledGo.headers.get('Location')).toBeNull();

		await patchLinkForTest(jar, link.id, { status: 'active' });
		const active = await redirect('/state-link');
		expect(active.status).toBe(200);
		const activeGo = await redirect('/state-link/go');
		expect(activeGo.status).toBe(302);
		expect(activeGo.headers.get('Location')).toBe('https://example.com/state');

		await env.DB.prepare('UPDATE short_links SET expires_at = ? WHERE id = ?')
			.bind('2020-01-01T00:00:00.000Z', link.id)
			.run();
		const expired = await redirect('/state-link');
		expect(expired.status).toBe(404);
		expect(expired.headers.get('Location')).toBeNull();
		const expiredGo = await redirect('/state-link/go');
		expect(expiredGo.status).toBe(404);
		expect(expiredGo.headers.get('Location')).toBeNull();
	});

	it('keeps application and asset routes out of short-code redirect handling', async () => {
		const ctx = {
			waitUntil: () => undefined,
			passThroughOnException: () => undefined,
		} as unknown as ExecutionContext;
		for (const path of [
			'/login',
			'/links',
			'/dashboard',
			'/favicon.svg',
			'/assets/index-abc.js',
			'/p/abc1234',
			'/u/alice',
			'/@alice',
		]) {
			const response = await handleShortLinkRoute(
				new Request(`${BASE_URL}${path}`),
				env,
				'request-id',
				ctx,
			);
			expect(response, path).toBeNull();
		}
	});

	it('does not expose or redirect to unsafe stored URLs', async () => {
		const jar = await createGuestJar();
		const link = await createOk(jar, { url: 'https://example.com/safe' });
		await env.DB.prepare('UPDATE short_links SET original_url = ? WHERE id = ?')
			.bind('javascript:alert(1)', link.id)
			.run();
		const response = await redirect(`/${link.code}`);
		expect(response.status).toBe(404);
		expect(response.headers.get('Location')).toBeNull();
		const body = await response.text();
		expect(body).not.toContain('javascript:alert(1)');
		const go = await redirect(`/${link.code}/go`);
		expect(go.status).toBe(404);
		expect(go.headers.get('Location')).toBeNull();
	});
});
