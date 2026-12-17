import { SELF, env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { API_ERROR_CODES } from '../src/shared/api';
import type { ShortLinkData } from '../src/shared/links';
import type { PasteData } from '../src/shared/pastes';
import {
	applySetCookies,
	authFetch,
	BASE_URL,
	cookieHeaderFromJar,
	createJar,
	DEFAULT_TEST_IP,
	getSetCookies,
} from './helpers/auth';
import {
	createLinkForTest,
	createMember,
	expectFailure,
	expectSuccess,
	initGuest,
	patchLinkForTest,
	resetLinkData,
} from './helpers/links';
import {
	createPasteForTest,
	createPasteMember,
	getPasteForTest,
	patchPasteForTest,
	pasteDataFrom,
	resetPasteData,
} from './helpers/pastes';

async function manualFetch(
	path: string,
	options: {
		method?: string;
		jar?: Map<string, string>;
		ip?: string;
		headers?: Record<string, string>;
		body?: string;
		csrf?: null;
	} = {},
): Promise<{ response: Response; text: string; setCookies: string[] }> {
	const headers = new Headers(options.headers);
	if (options.jar) headers.set('Cookie', cookieHeaderFromJar(options.jar));
	headers.set('CF-Connecting-IP', options.ip ?? DEFAULT_TEST_IP);
	const response = await SELF.fetch(`${BASE_URL}${path}`, {
		method: options.method ?? 'GET',
		headers,
		body: options.body,
		redirect: 'manual',
	});
	const setCookies = getSetCookies(response);
	if (options.jar) applySetCookies(options.jar, setCookies);
	const text = await response.text();
	return { response, text, setCookies };
}

async function unlockShortLink(
	cardJar: Map<string, string>,
	code: string,
	password: string,
	ip = DEFAULT_TEST_IP,
) {
	return manualFetch(`/${code}/unlock`, {
		method: 'POST',
		jar: cardJar,
		ip,
		headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({ password }).toString(),
	});
}

describe('short link password protection', () => {
	beforeEach(async () => {
		await resetLinkData();
	});

	it('gates the countdown and /go redirect behind a 30-minute item-scoped grant', async () => {
		const jar = createJar();
		await initGuest(jar);
		const created = expectSuccess<ShortLinkData>(
			await createLinkForTest(jar, {
				url: 'https://example.com/secret-destination',
				alias: 'secretgo',
				password: 'link-password-1',
			}),
		);
		expect(created.passwordProtected).toBe(true);
		expect(JSON.stringify(created)).not.toContain('link-password-1');
		expect(JSON.stringify(created)).not.toContain('pbkdf2');

		const row = await env.DB.prepare(
			'SELECT password_hash, password_version FROM short_links WHERE id = ?',
		)
			.bind(created.id)
			.first<{ password_hash: string; password_version: number }>();
		expect(row?.password_hash).toMatch(/^pbkdf2/);
		expect(row?.password_hash).not.toContain('link-password-1');
		expect(row?.password_version).toBe(0);

		const visitor = createJar();
		const gated = await manualFetch('/secretgo', {
			method: 'GET',
			jar: visitor,
			csrf: null,
		});
		expect(gated.response.status).toBe(401);
		expect(gated.text).not.toContain('secret-destination');
		expect(gated.text).not.toContain('example.com');
		expect(gated.text).toContain('type="password"');
		expect(gated.text).not.toContain('data-countdown-root');

		const headGated = await manualFetch('/secretgo', {
			method: 'HEAD',
			jar: visitor,
			csrf: null,
		});
		expect(headGated.response.status).toBe(401);

		const goWithoutGrant = await manualFetch('/secretgo/go', {
			method: 'GET',
			jar: visitor,
			csrf: null,
		});
		expect(goWithoutGrant.response.status).toBe(401);
		expect(goWithoutGrant.response.headers.get('Location')).toBeNull();
		const clickCountBefore = await env.DB.prepare(
			'SELECT click_count FROM short_links WHERE id = ?',
		)
			.bind(created.id)
			.first<{ click_count: number }>();
		expect(clickCountBefore?.click_count).toBe(0);

		const wrong = await unlockShortLink(visitor, 'secretgo', 'not-the-password');
		expect(wrong.response.status).toBe(401);
		expect(wrong.text).not.toContain('secret-destination');

		const unlocked = await unlockShortLink(visitor, 'secretgo', 'link-password-1');
		expect(unlocked.response.status).toBe(303);
		expect(unlocked.response.headers.get('Location')).toBe('/secretgo');
		const grantCookie = unlocked.setCookies.find((cookie) =>
			cookie.startsWith('tp_grant_short_link_'),
		);
		expect(grantCookie).toContain('HttpOnly');
		expect(grantCookie).toContain('Secure');
		expect(grantCookie).toContain('SameSite=Lax');
		expect(grantCookie).toContain('Max-Age=1800');
		expect(grantCookie).not.toContain('link-password-1');

		// Countdown still does not reveal destination and does not count clicks.
		const countdown = await manualFetch('/secretgo', {
			method: 'GET',
			jar: visitor,
			csrf: null,
		});
		expect(countdown.response.status).toBe(200);
		expect(countdown.text).toContain('data-countdown-root');
		expect(countdown.text).not.toContain('secret-destination');
		expect(
			(
				await env.DB.prepare('SELECT click_count FROM short_links WHERE id = ?')
					.bind(created.id)
					.first<{ click_count: number }>()
			)?.click_count,
		).toBe(0);

		const go = await manualFetch('/secretgo/go', {
			method: 'GET',
			jar: visitor,
			csrf: null,
		});
		expect(go.response.status).toBe(302);
		expect(go.response.headers.get('Location')).toBe('https://example.com/secret-destination');
		expect(
			(
				await env.DB.prepare('SELECT click_count FROM short_links WHERE id = ?')
					.bind(created.id)
					.first<{ click_count: number }>()
			)?.click_count,
		).toBe(1);

		// Grants expire after 30 minutes.
		await env.DB.prepare(
			"UPDATE access_grants SET expires_at = '2000-01-01T00:00:00.000Z' WHERE item_id = ?",
		)
			.bind(created.id)
			.run();
		const expired = await manualFetch('/secretgo/go', {
			method: 'GET',
			jar: visitor,
			csrf: null,
		});
		expect(expired.response.status).toBe(401);

		// One item's grant cannot authorize another item.
		const other = expectSuccess<ShortLinkData>(
			await createLinkForTest(jar, {
				url: 'https://example.com/other-destination',
				alias: 'othergo',
				password: 'link-password-2',
			}),
		);
		expect(other.id).not.toBe(created.id);
		const fresh = await unlockShortLink(visitor, 'secretgo', 'link-password-1');
		expect(fresh.response.status).toBe(303);
		const crossItem = await manualFetch('/othergo/go', {
			method: 'GET',
			jar: visitor,
			csrf: null,
		});
		expect(crossItem.response.status).toBe(401);
	});

	it('lets owners change and remove passwords, revoking old grants', async () => {
		const jar = createJar();
		await createMember(jar, 'link_owner');
		const created = expectSuccess<ShortLinkData>(
			await createLinkForTest(jar, {
				url: 'https://example.com/owned',
				alias: 'ownedgo',
				password: 'initial-password',
			}),
		);

		const visitor = createJar();
		expect((await unlockShortLink(visitor, 'ownedgo', 'initial-password')).response.status).toBe(303);
		expect(
			(
				await manualFetch('/ownedgo/go', {
					method: 'GET',
					jar: visitor,
					csrf: null,
				})
			).response.status,
		).toBe(302);

		const changed = expectSuccess<ShortLinkData>(
			await patchLinkForTest(jar, created.id, { password: 'changed-password' }),
		);
		expect(changed.passwordProtected).toBe(true);
		expect(JSON.stringify(changed)).not.toContain('changed-password');
		expect(JSON.stringify(changed)).not.toContain('pbkdf2');
		expect(
			(
				await manualFetch('/ownedgo/go', {
					method: 'GET',
					jar: visitor,
					csrf: null,
				})
			).response.status,
		).toBe(401);
		expect((await unlockShortLink(visitor, 'ownedgo', 'initial-password')).response.status).toBe(401);
		expect((await unlockShortLink(visitor, 'ownedgo', 'changed-password')).response.status).toBe(303);

		const removed = expectSuccess<ShortLinkData>(
			await patchLinkForTest(jar, created.id, { clearPassword: true }),
		);
		expect(removed.passwordProtected).toBe(false);
		expect(
			(
				await manualFetch('/ownedgo/go', {
					method: 'GET',
					jar: visitor,
					csrf: null,
				})
			).response.status,
		).toBe(302);
	});

	it('rate limits failed password attempts and preserves link quotas', async () => {
		const jar = createJar();
		await initGuest(jar);
		const created = expectSuccess<ShortLinkData>(
			await createLinkForTest(jar, {
				url: 'https://example.com/quota',
				alias: 'quotago',
				password: 'quota-password',
			}),
		);
		expect(created.passwordProtected).toBe(true);
		const quota = expectSuccess<{ used: number; dailyLimit: number }>(
			await authFetch('/api/links/quota', { jar }),
		);
		expect(quota.used).toBe(1);
		expect(quota.dailyLimit).toBe(5);

		const visitor = createJar();
		let lastStatus = 0;
		let lastText = '';
		for (let attempt = 0; attempt < 11; attempt += 1) {
			const result = await unlockShortLink(visitor, 'quotago', `wrong-${attempt}`);
			lastStatus = result.response.status;
			lastText = result.text;
		}
		expect(lastStatus).toBe(429);
		expect(lastText).toContain('role="alert"');
	});
});

describe('paste password protection', () => {
	beforeEach(async () => {
		await resetPasteData();
	});

	it('never returns paste content before authorization and revokes on password change', async () => {
		const jar = createJar();
		await createPasteMember(jar, 'paste_owner', '203.0.113.70');
		const created = pasteDataFrom(
			await createPasteForTest(
				jar,
				{
					title: 'Secret notes',
					content: '# Hidden markdown\n\nTOP-SECRET-CONTENT',
					contentType: 'markdown',
					visibility: 'public',
					password: 'paste-password-1',
				},
				{ ip: '203.0.113.70' },
			),
		);
		expect(created.passwordProtected).toBe(true);
		expect(JSON.stringify(created)).not.toContain('paste-password-1');
		expect(JSON.stringify(created)).not.toContain('pbkdf2');

		const row = await env.DB.prepare('SELECT password_hash FROM pastes WHERE id = ?')
			.bind(created.id)
			.first<{ password_hash: string }>();
		expect(row?.password_hash).toMatch(/^pbkdf2/);
		expect(row?.password_hash).not.toContain('paste-password-1');

		const visitor = createJar();
		const locked = await getPasteForTest(visitor, created.id);
		expectFailure(locked, 401, API_ERROR_CODES.PASSWORD_REQUIRED);
		expect(locked.text).not.toContain('TOP-SECRET-CONTENT');
		expect(locked.text).not.toContain('Hidden markdown');
		expect(locked.text).not.toContain('Secret notes');

		// Owners keep full access without a public grant.
		const owner = await getPasteForTest(jar, created.id);
		expect(pasteDataFrom(owner).content).toContain('TOP-SECRET-CONTENT');

		const wrong = await authFetch(`/api/pastes/${created.id}/unlock`, {
			method: 'POST',
			jar: visitor,
			body: { password: 'wrong-password' },
			csrf: null,
		});
		expectFailure(wrong, 401, API_ERROR_CODES.INVALID_PASSWORD);

		const unlocked = await authFetch(`/api/pastes/${created.id}/unlock`, {
			method: 'POST',
			jar: visitor,
			body: { password: 'paste-password-1' },
			csrf: null,
		});
		expect(unlocked.response.status).toBe(200);
		const grantCookie = unlocked.setCookies.find((cookie) =>
			cookie.startsWith('tp_grant_paste_'),
		);
		expect(grantCookie).toContain('HttpOnly');
		expect(grantCookie).toContain('Max-Age=1800');

		const readable = pasteDataFrom(await getPasteForTest(visitor, created.id));
		expect(readable.content).toContain('TOP-SECRET-CONTENT');

		// Grant is scoped to this paste.
		const second = pasteDataFrom(
			await createPasteForTest(
				jar,
				{
					title: 'Second secret',
					content: 'SECOND-SECRET',
					visibility: 'public',
					password: 'paste-password-2',
				},
				{ ip: '203.0.113.70' },
			),
		);
		const crossItem = await getPasteForTest(visitor, second.id);
		expectFailure(crossItem, 401, API_ERROR_CODES.PASSWORD_REQUIRED);
		expect(crossItem.text).not.toContain('SECOND-SECRET');

		// Changing the password revokes previous grants immediately.
		pasteDataFrom(
			await patchPasteForTest(jar, created.id, { password: 'paste-password-new' }),
		);
		const revoked = await getPasteForTest(visitor, created.id);
		expectFailure(revoked, 401, API_ERROR_CODES.PASSWORD_REQUIRED);
		expect(revoked.text).not.toContain('TOP-SECRET-CONTENT');

		// Expired grants are rejected too.
		expect(
			(
				await authFetch(`/api/pastes/${created.id}/unlock`, {
					method: 'POST',
					jar: visitor,
					body: { password: 'paste-password-new' },
					csrf: null,
				})
			).response.status,
		).toBe(200);
		await env.DB.prepare(
			"UPDATE access_grants SET expires_at = '2000-01-01T00:00:00.000Z' WHERE item_id = ?",
		)
			.bind(created.id)
			.run();
		expectFailure(await getPasteForTest(visitor, created.id), 401, API_ERROR_CODES.PASSWORD_REQUIRED);

		// Removing the password opens the paste again.
		pasteDataFrom(await patchPasteForTest(jar, created.id, { clearPassword: true }));
		expect(pasteDataFrom(await getPasteForTest(visitor, created.id)).content).toContain(
			'TOP-SECRET-CONTENT',
		);
	});

	it('rate limits failed paste password attempts', async () => {
		const jar = createJar();
		await createPasteMember(jar, 'paste_ratelimit', '203.0.113.71');
		const created = pasteDataFrom(
			await createPasteForTest(
				jar,
				{ content: 'rate limited paste', password: 'rate-password' },
				{ ip: '203.0.113.71' },
			),
		);
		const visitor = createJar();
		let lastStatus = 0;
		let lastCode = '';
		for (let attempt = 0; attempt < 11; attempt += 1) {
			const result = await authFetch(`/api/pastes/${created.id}/unlock`, {
				method: 'POST',
				jar: visitor,
				body: { password: `wrong-${attempt}` },
				csrf: null,
			});
			lastStatus = result.response.status;
			lastCode = result.payload?.ok === false ? result.payload.error.code : '';
		}
		expect(lastStatus).toBe(429);
		expect(lastCode).toBe(API_ERROR_CODES.RATE_LIMITED);
	});
});
