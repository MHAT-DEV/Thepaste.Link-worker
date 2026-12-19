import { SELF, env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { API_ERROR_CODES, type ApiFailure } from '../src/shared/api';
import { AUTH_COOKIE_NAMES } from '../src/shared/auth';
import {
	BIO_LINKS_MAX,
	type BioLinkData,
	type BioLinkListData,
	type BioPageData,
	type PublicBioPageData,
} from '../src/shared/bio';
import { GUEST_COOKIE_NAME } from '../src/shared/links';
import { sha256Hex } from '../worker/auth/tokens';
import { VALIDATION_CODES } from '../worker/http/validation';
import {
	authFetch,
	BASE_URL,
	cookieHeaderFromJar,
	createJar,
	DEFAULT_TEST_IP,
	extractCookieValue,
	findSetCookie,
	registerForTest,
} from './helpers/auth';
import {
	bioFetch,
	createBioLinkForTest,
	createBioPageForTest,
	expectBioFailure,
	expectBioSuccess,
	fetchPublicBioForTest,
	publishBioPage,
	resetBioData,
	uploadBioAvatarForTest,
	PNG_BYTES,
} from './helpers/bio';
import { createMember, guestCookieValue, initGuest } from './helpers/links';

function issueError(result: { payload: unknown }): ApiFailure['error'] {
	if (!result.payload || (result.payload as ApiFailure).ok !== false) {
		throw new Error('Expected an API failure envelope');
	}
	return (result.payload as ApiFailure).error;
}

async function createGuestWithPage(
	username: string,
	extra: Record<string, unknown> = {},
	ip = DEFAULT_TEST_IP,
): Promise<{
	jar: Map<string, string>;
	page: BioPageData;
	guestHash: string;
}> {
	const jar = createJar();
	await initGuest(jar, ip);
	const result = await bioFetch('/api/bio', {
		method: 'POST',
		jar,
		ip,
		body: { title: `${username} studio`, username, ...extra },
	});
	if (result.response.status !== 201) {
		throw new Error(`Expected 201, got ${result.response.status}: ${result.text}`);
	}
	const page = expectBioSuccess<BioPageData>(result);
	const guestHash = await sha256Hex(guestCookieValue(jar));
	return { jar, page, guestHash };
}

beforeEach(async () => {
	await resetBioData();
});

describe('guest bio page ownership', () => {
	it('creates a guest page keyed only by the hashed guest cookie and manages it through the shared API', async () => {
		const jar = createJar();
		await initGuest(jar);
		const token = guestCookieValue(jar);
		const expectedHash = await sha256Hex(token);

		const missing = await bioFetch('/api/bio/me', { jar });
		expectBioFailure(missing, 404, API_ERROR_CODES.BIO_NOT_FOUND);

		const createdResult = await bioFetch('/api/bio', {
			method: 'POST',
			jar,
			body: { title: '  Guest Studio  ', username: '  Guest_Studio  ', description: ' Hello ' },
		});
		expect(createdResult.response.status).toBe(201);
		const created = expectBioSuccess<BioPageData>(createdResult);
		expect(created).toMatchObject({
			username: 'guest_studio',
			profileUrl: 'http://example.com/u/guest_studio',
			title: 'Guest Studio',
			description: 'Hello',
			avatarUrl: null,
			theme: 'minimal',
			isPublished: false,
		});
		expect(createdResult.text).not.toContain(token);
		expect(createdResult.text).not.toContain(expectedHash);

		const row = await env.DB.prepare(
			'SELECT id, guest_key_hash, username FROM guest_bio_pages WHERE id = ?',
		)
			.bind(created.id)
			.first<{ id: string; guest_key_hash: string; username: string }>();
		expect(row).toEqual({
			id: created.id,
			guest_key_hash: expectedHash,
			username: 'guest_studio',
		});
		expect(JSON.stringify(row)).not.toContain(token);
		const memberRows = await env.DB.prepare('SELECT COUNT(*) AS count FROM member_bio_pages').first<{
			count: number;
		}>();
		expect(memberRows?.count).toBe(0);

		const duplicate = await bioFetch('/api/bio', {
			method: 'POST',
			jar,
			body: { title: 'Second', username: 'other_guest' },
		});
		expectBioFailure(duplicate, 409, API_ERROR_CODES.BIO_PAGE_EXISTS);

		const updated = expectBioSuccess<BioPageData>(
			await bioFetch('/api/bio', {
				method: 'PATCH',
				jar,
				body: { title: 'Updated Guest', theme: 'dark', isPublished: true },
			}),
		);
		expect(updated).toMatchObject({
			id: created.id,
			username: 'guest_studio',
			title: 'Updated Guest',
			theme: 'dark',
			isPublished: true,
		});

		const link = await createBioLinkForTest(jar, {
			title: 'Guest link',
			destinationUrl: 'https://example.com/guest-link',
			icon: 'star',
		});
		expect(link.title).toBe('Guest link');
		const links = expectBioSuccess<BioLinkListData>(await bioFetch('/api/bio/links', { jar }));
		expect(links.links.map((entry) => entry.id)).toEqual([link.id]);

		const publicPage = expectBioSuccess<PublicBioPageData>(
			await fetchPublicBioForTest('guest_studio'),
		);
		expect(publicPage).toMatchObject({
			username: 'guest_studio',
			title: 'Updated Guest',
			description: 'Hello',
		});
		expect(publicPage.links).toEqual([
			{
				title: 'Guest link',
				destinationUrl: 'https://example.com/guest-link',
				icon: 'star',
				clickUrl: expect.stringMatching(/^\/api\/bio\/click\/guest_studio\//),
			},
		]);

		const upload = await uploadBioAvatarForTest(jar, PNG_BYTES, 'image/png');
		expect(upload.response.status).toBe(200);
		const avatarPage = expectBioSuccess<BioPageData>(upload);
		expect(avatarPage.avatarUrl).toMatch(/^\/api\/bio\/pages\/[^/]+\/avatar\?v=/);
		const avatarRow = await env.DB.prepare(
			'SELECT avatar_key FROM guest_bio_pages WHERE id = ?',
		)
			.bind(created.id)
			.first<{ avatar_key: string }>();
		expect(avatarRow?.avatar_key).toMatch(
			new RegExp(`^bio-avatars/guest/${expectedHash}/[0-9a-f-]+\\.png$`),
		);
		expect(avatarRow?.avatar_key).not.toContain(token);

		const ownAvatar = await SELF.fetch(`${BASE_URL}/api/bio/me/avatar`, {
			headers: { Cookie: cookieHeaderFromJar(jar) },
		});
		expect(ownAvatar.status).toBe(200);
		const publicAvatar = await SELF.fetch(`${BASE_URL}/api/bio/avatar/guest_studio`);
		expect(publicAvatar.status).toBe(200);

		const deleted = await bioFetch('/api/bio', { method: 'DELETE', jar });
		expect(expectBioSuccess<{ deleted: boolean }>(deleted)).toEqual({ deleted: true });
		expect(await env.BUCKET.get(avatarRow!.avatar_key)).toBeNull();
		expect(
			await env.DB.prepare('SELECT COUNT(*) AS count FROM bio_username_reservations WHERE username = ?')
				.bind('guest_studio')
				.first<{ count: number }>(),
		).toEqual({ count: 0 });
	});

	it('mints a guest cookie on first page creation and never trusts a body-supplied guest id', async () => {
		const jar = createJar();
		await registerForTestDeviceOnly(jar);
		const response = await bioFetch('/api/bio', {
			method: 'POST',
			jar,
			body: {
				title: 'Fresh guest',
				username: 'fresh_guest',
				guestId: 'attacker-supplied-id',
				guestKeyHash: 'a'.repeat(64),
			},
		});
		expect(response.response.status).toBe(201);
		const page = expectBioSuccess<BioPageData>(response);
		expect(page.username).toBe('fresh_guest');
		const guestCookie = findSetCookie(response.setCookies, GUEST_COOKIE_NAME);
		expect(guestCookie).toBeDefined();
		expect(guestCookie).toContain('HttpOnly');
		const rawToken = extractCookieValue(guestCookie!);
		expect(await env.DB.prepare('SELECT guest_key_hash FROM guest_bio_pages WHERE id = ?').bind(page.id).first<{ guest_key_hash: string }>()).toEqual({
			guest_key_hash: await sha256Hex(rawToken),
		});
	});

	it('isolates guest pages between browsers and does not merge them into a member session', async () => {
		const alice = await createGuestWithPage('alice_guest', {}, '203.0.113.30');
		const bobJar = createJar();
		await initGuest(bobJar, '203.0.113.31');

		expectBioFailure(
			await bioFetch('/api/bio/me', { jar: bobJar }),
			404,
			API_ERROR_CODES.BIO_NOT_FOUND,
		);
		expectBioFailure(
			await bioFetch('/api/bio', { method: 'PATCH', jar: bobJar, body: { title: 'Hijack' } }),
			404,
			API_ERROR_CODES.BIO_NOT_FOUND,
		);
		expectBioFailure(
			await bioFetch('/api/bio', { method: 'DELETE', jar: bobJar }),
			404,
			API_ERROR_CODES.BIO_NOT_FOUND,
		);
		const aliceLink = expectBioSuccess<BioLinkData>(
			await bioFetch('/api/bio/links', {
				method: 'POST',
				jar: alice.jar,
				body: { title: 'Alice', destinationUrl: 'https://example.com/alice' },
			}),
		);
		expectBioFailure(
			await bioFetch(`/api/bio/links/${aliceLink.id}`, {
				method: 'PATCH',
				jar: bobJar,
				body: { title: 'Hijack' },
			}),
			404,
			API_ERROR_CODES.BIO_LINK_NOT_FOUND,
		);
		expectBioFailure(
			await bioFetch(`/api/bio/links/${aliceLink.id}`, {
				method: 'DELETE',
				jar: bobJar,
			}),
			404,
			API_ERROR_CODES.BIO_LINK_NOT_FOUND,
		);

		// Active member sessions take precedence and do not see the guest page.
		const memberJar = createJar();
		await createMember(memberJar, 'member_override');
		memberJar.set(GUEST_COOKIE_NAME, guestCookieValue(alice.jar));
		expectBioFailure(
			await bioFetch('/api/bio/me', { jar: memberJar }),
			404,
			API_ERROR_CODES.BIO_NOT_FOUND,
		);
		// Removing the session cookie returns to the guest identity.
		memberJar.delete(AUTH_COOKIE_NAMES.session);
		const backToGuest = expectBioSuccess<BioPageData>(
			await bioFetch('/api/bio/me', { jar: memberJar }),
		);
		expect(backToGuest.username).toBe('alice_guest');
	});

	it('rejects username collisions between accounts and guest bio pages in both directions', async () => {
		const memberJar = createJar();
		const { userId } = await createMember(memberJar, 'taken_name');
		const guestJar = createJar();
		await initGuest(guestJar, '203.0.113.32');
		expectBioFailure(
			await bioFetch('/api/bio', {
				method: 'POST',
				jar: guestJar,
				body: { title: 'Collision', username: 'taken_name' },
			}),
			409,
			API_ERROR_CODES.USERNAME_TAKEN,
		);
		expect(
			await env.DB.prepare('SELECT COUNT(*) AS count FROM guest_bio_pages').first<{ count: number }>(),
		).toEqual({ count: 0 });

		const reserved = await createGuestWithPage('reserved_guest', {}, '203.0.113.33');
		const newMemberJar = createJar();
		const registration = await registerForTest(newMemberJar, {
			username: 'reserved_guest',
			email: 'reserved_guest@example.com',
			ip: '203.0.113.34',
		});
		expect(registration.response.status).toBe(409);
		expect(issueError(registration).code).toBe(API_ERROR_CODES.USERNAME_TAKEN);
		expect(
			await env.DB.prepare('SELECT id FROM users WHERE username = ?')
				.bind('reserved_guest')
				.first(),
		).toBeNull();

		// Member pages may choose a page username; the account username stays reserved.
		const page = expectBioSuccess<BioPageData>(
			await bioFetch('/api/bio', {
				method: 'POST',
				jar: memberJar,
				body: { title: 'Member page', username: 'another_name' },
			}),
		);
		expect(page.username).toBe('another_name');
		expect(
			await env.DB.prepare('SELECT owner_type, owner_id FROM bio_username_reservations WHERE username = ?')
				.bind('taken_name')
				.first<{ owner_type: string; owner_id: string }>(),
		).toEqual({ owner_type: 'account', owner_id: userId });
		expect(
			await env.DB.prepare('SELECT owner_type, owner_id FROM bio_username_reservations WHERE username = ?')
				.bind('another_name')
				.first<{ owner_type: string; owner_id: string }>(),
		).toEqual({ owner_type: 'bio_page', owner_id: page.id });
		expect(reserved.page.username).toBe('reserved_guest');
	});

	it('handles concurrent guest page creation for the same username atomically', async () => {
		const firstJar = createJar();
		const secondJar = createJar();
		await Promise.all([
			initGuest(firstJar, '203.0.113.40'),
			initGuest(secondJar, '203.0.113.41'),
		]);
		const [first, second] = await Promise.all([
			bioFetch('/api/bio', {
				method: 'POST',
				jar: firstJar,
				ip: '203.0.113.40',
				body: { title: 'First', username: 'race_name' },
			}),
			bioFetch('/api/bio', {
				method: 'POST',
				jar: secondJar,
				ip: '203.0.113.41',
				body: { title: 'Second', username: 'race_name' },
			}),
		]);
		const statuses = [first.response.status, second.response.status].sort((a, b) => a - b);
		expect(statuses).toEqual([201, 409]);
		const failures = [first, second].filter((result) => result.response.status === 409);
		expect(issueError(failures[0]!)).toMatchObject({
			code: API_ERROR_CODES.USERNAME_TAKEN,
		});
		expect(
			await env.DB.prepare('SELECT COUNT(*) AS count FROM guest_bio_pages WHERE username = ?')
				.bind('race_name')
				.first<{ count: number }>(),
		).toEqual({ count: 1 });
		expect(
			await env.DB.prepare('SELECT COUNT(*) AS count FROM bio_username_reservations WHERE username = ?')
				.bind('race_name')
				.first<{ count: number }>(),
		).toEqual({ count: 1 });
	});

	it('enforces ten links per page and preserves legacy pages with more than ten rows', async () => {
		const { jar, page } = await createGuestWithPage('limited_guest', {}, '203.0.113.42');
		for (let index = 0; index < BIO_LINKS_MAX; index += 1) {
			await createBioLinkForTest(jar, {
				title: `Link ${index}`,
				destinationUrl: `https://example.com/${index}`,
			});
		}
		const overflow = await bioFetch('/api/bio/links', {
			method: 'POST',
			jar,
			body: { title: 'Too many', destinationUrl: 'https://example.com/overflow' },
		});
		const error = expectBioFailure(overflow, 422, API_ERROR_CODES.VALIDATION_FAILED);
		expect(error.issues).toContainEqual({
			path: 'links',
			code: VALIDATION_CODES.LIMIT_REACHED,
			params: { max: 10 },
		});

		// Simulate a legacy row above the new limit directly in D1.
		const now = new Date().toISOString();
		await env.DB.prepare(
			`INSERT INTO guest_bio_links
				(id, guest_bio_page_id, title, destination_url, icon, sort_order, is_active, created_at, updated_at)
			 VALUES (?, ?, ?, ?, 'link', ?, 1, ?, ?)`,
		)
			.bind(crypto.randomUUID(), page.id, 'Legacy 11', 'https://example.com/legacy', 10, now, now)
			.run();

		const listed = expectBioSuccess<BioLinkListData>(await bioFetch('/api/bio/links', { jar }));
		expect(listed.links).toHaveLength(11);
		const legacyLink = listed.links.find((entry) => entry.title === 'Legacy 11');
		expect(legacyLink).toBeDefined();

		const edited = expectBioSuccess<BioLinkData>(
			await bioFetch(`/api/bio/links/${legacyLink!.id}`, {
				method: 'PATCH',
				jar,
				body: { title: 'Legacy updated' },
			}),
		);
		expect(edited.title).toBe('Legacy updated');

		const stillBlocked = await bioFetch('/api/bio/links', {
			method: 'POST',
			jar,
			body: { title: 'Still too many', destinationUrl: 'https://example.com/overflow-2' },
		});
		expectBioFailure(stillBlocked, 422, API_ERROR_CODES.VALIDATION_FAILED);

		await bioFetch(`/api/bio/links/${legacyLink!.id}`, { method: 'DELETE', jar });
		const afterDelete = expectBioSuccess<BioLinkListData>(
			await bioFetch('/api/bio/links', { jar }),
		);
		expect(afterDelete.links).toHaveLength(10);
	});
});

async function registerForTestDeviceOnly(jar: Map<string, string>): Promise<void> {
	// Bootstraps CSRF only; deliberately does not register or issue a guest cookie.
	const result = await authFetch('/api/auth/me', { method: 'GET', jar, csrf: null });
	expect(result.response.status).toBe(200);
}

describe('explicit guest-to-member claim', () => {
	it('claims atomically preserving page id, username, links, avatar, and publish state without clearing the guest cookie', async () => {
		const guest = await createGuestWithPage(
			'claim_handle',
			{ title: 'Claim Studio', description: 'Preserve me', theme: 'editorial' },
			'203.0.113.50',
		);
		await uploadBioAvatarForTest(guest.jar, PNG_BYTES, 'image/png', { ip: '203.0.113.50' });
		const firstLink = await createBioLinkForTest(guest.jar, {
			title: 'First',
			destinationUrl: 'https://example.com/first',
			icon: 'globe',
		});
		const secondLink = await createBioLinkForTest(guest.jar, {
			title: 'Second',
			destinationUrl: 'https://example.com/second',
			icon: 'mail',
			isActive: false,
		});
		const thirdLink = await createBioLinkForTest(guest.jar, {
			title: 'Third',
			destinationUrl: 'https://example.com/third',
			icon: 'star',
		});
		// Move Third before First while keeping ids and active flags.
		await bioFetch(`/api/bio/links/${thirdLink.id}`, {
			method: 'PATCH',
			jar: guest.jar,
			body: { sortOrder: 0 },
		});
		await publishBioPage(guest.jar);
		const guestBefore = expectBioSuccess<BioPageData>(await bioFetch('/api/bio/me', { jar: guest.jar }));
		const linksBefore = expectBioSuccess<BioLinkListData>(
			await bioFetch('/api/bio/links', { jar: guest.jar }),
		);
		const guestTokenBefore = guestCookieValue(guest.jar);
		const memberRegistration = await registerForTest(guest.jar, {
			username: 'claim_member',
			email: 'claim_member@example.com',
			ip: '203.0.113.51',
		});
		expect(memberRegistration.response.status).toBe(201);
		const memberId = (
			memberRegistration.payload as {
				ok: true;
				data: { user: { id: string } };
			}
		).data.user.id;

		// Member management does not see the guest page before claiming.
		expectBioFailure(
			await bioFetch('/api/bio/me', { jar: guest.jar }),
			404,
			API_ERROR_CODES.BIO_NOT_FOUND,
		);

		const claim = await bioFetch('/api/bio/claim', {
			method: 'POST',
			jar: guest.jar,
			ip: '203.0.113.51',
		});
		expect(claim.response.status).toBe(200);
		const claimed = expectBioSuccess<BioPageData>(claim);
		expect(claimed).toMatchObject({
			id: guestBefore.id,
			username: 'claim_handle',
			title: 'Claim Studio',
			description: 'Preserve me',
			theme: 'editorial',
			isPublished: true,
			createdAt: guestBefore.createdAt,
			updatedAt: guestBefore.updatedAt,
			avatarUrl: guestBefore.avatarUrl,
		});
		expect(claimed.id).not.toBe(guestBefore.username);
		expect(findSetCookie(claim.setCookies, GUEST_COOKIE_NAME)).toBeUndefined();
		expect(guest.jar.get(GUEST_COOKIE_NAME)).toBe(guestTokenBefore);

		const memberPage = await env.DB.prepare(
			'SELECT id, user_id, username, avatar_key, is_published FROM member_bio_pages WHERE id = ?',
		)
			.bind(guestBefore.id)
			.first<{
				id: string;
				user_id: string;
				username: string;
				avatar_key: string;
				is_published: number;
			}>();
		expect(memberPage).toMatchObject({
			id: guestBefore.id,
			user_id: memberId,
			username: 'claim_handle',
			is_published: 1,
		});
		expect(memberPage?.avatar_key).toMatch(/^bio-avatars\/guest\//);

		const guestPages = await env.DB.prepare('SELECT COUNT(*) AS count FROM guest_bio_pages').first<{
			count: number;
		}>();
		const guestLinks = await env.DB.prepare('SELECT COUNT(*) AS count FROM guest_bio_links').first<{
			count: number;
		}>();
		expect(guestPages?.count).toBe(0);
		expect(guestLinks?.count).toBe(0);

		const linksAfter = expectBioSuccess<BioLinkListData>(
			await bioFetch('/api/bio/links', { jar: guest.jar }),
		);
		expect(linksAfter.links.map((link) => link.id)).toEqual(
			linksBefore.links.map((link) => link.id),
		);
		expect(linksAfter.links.map((link) => link.sortOrder)).toEqual([0, 1, 2]);
		expect(linksAfter.links.map((link) => link.isActive)).toEqual(
			linksBefore.links.map((link) => link.isActive),
		);
		expect(linksAfter.links.map((link) => link.createdAt)).toEqual(
			linksBefore.links.map((link) => link.createdAt),
		);

		const reservations = await env.DB.prepare(
			'SELECT username, owner_type, owner_id FROM bio_username_reservations ORDER BY username',
		).all<{ username: string; owner_type: string; owner_id: string }>();
		expect(reservations.results ?? []).toEqual(
			expect.arrayContaining([
				{ username: 'claim_handle', owner_type: 'bio_page', owner_id: guestBefore.id },
				{ username: 'claim_member', owner_type: 'account', owner_id: memberId },
			]),
		);

		const publicPage = expectBioSuccess<PublicBioPageData>(
			await fetchPublicBioForTest('claim_handle'),
		);
		expect(publicPage.title).toBe('Claim Studio');
		expect(publicPage.avatarUrl).toBe('http://example.com/api/bio/avatar/claim_handle');
		expect(publicPage.links.map((link) => link.title)).toEqual(['Third', 'First']);
		const publicAvatar = await SELF.fetch(`${BASE_URL}/api/bio/avatar/claim_handle`);
		expect(publicAvatar.status).toBe(200);
		const ownAvatar = await SELF.fetch(`${BASE_URL}/api/bio/me/avatar`, {
			headers: { Cookie: cookieHeaderFromJar(guest.jar) },
		});
		expect(ownAvatar.status).toBe(200);

		// Deleting the claimed page releases the guest username reservation but
		// keeps the member's account username reserved.
		await bioFetch('/api/bio', { method: 'DELETE', jar: guest.jar });
		const afterDelete = await env.DB.prepare(
			'SELECT username, owner_type FROM bio_username_reservations ORDER BY username',
		).all<{ username: string; owner_type: string }>();
		expect(afterDelete.results ?? []).toEqual([
			{ username: 'claim_member', owner_type: 'account' },
		]);
		const createdNew = await bioFetch('/api/bio', {
			method: 'POST',
			jar: guest.jar,
			body: { title: 'New member page' },
		});
		const newPage = expectBioSuccess<BioPageData>(createdNew);
		expect(newPage.username).toBe('claim_member');
	});

	it('requires an active member session, CSRF, and the owning guest cookie', async () => {
		const guest = await createGuestWithPage('claim_guard', {}, '203.0.113.52');
		await publishBioPage(guest.jar);

		const guestAttempt = await bioFetch('/api/bio/claim', {
			method: 'POST',
			jar: guest.jar,
			ip: '203.0.113.52',
		});
		expectBioFailure(guestAttempt, 401, API_ERROR_CODES.UNAUTHENTICATED);

		const memberJar = createJar();
		await createMember(memberJar, 'claim_guard_member', '203.0.113.53');
		const noCsrf = await bioFetch('/api/bio/claim', {
			method: 'POST',
			jar: memberJar,
			ip: '203.0.113.53',
			csrf: null,
			omitCsrfCookie: true,
		});
		expectBioFailure(noCsrf, 403, API_ERROR_CODES.CSRF_INVALID);
		expect(
			await env.DB.prepare('SELECT COUNT(*) AS count FROM guest_bio_pages WHERE username = ?')
				.bind('claim_guard')
				.first<{ count: number }>(),
		).toEqual({ count: 1 });

		const noGuestCookie = await bioFetch('/api/bio/claim', {
			method: 'POST',
			jar: memberJar,
			ip: '203.0.113.53',
		});
		expectBioFailure(noGuestCookie, 404, API_ERROR_CODES.BIO_NOT_FOUND);
		expect(
			await env.DB.prepare('SELECT COUNT(*) AS count FROM member_bio_pages WHERE user_id IS NOT NULL')
				.first<{ count: number }>(),
		).toEqual({ count: 0 });

		// A different guest's cookie cannot claim the page.
		const otherGuest = createJar();
		await initGuest(otherGuest, '203.0.113.54');
		const claimingOther = await bioFetch('/api/bio/claim', {
			method: 'POST',
			jar: otherGuest,
			ip: '203.0.113.54',
		});
		expectBioFailure(claimingOther, 401, API_ERROR_CODES.UNAUTHENTICATED);

		const memberWithOtherGuest = createJar();
		await createMember(memberWithOtherGuest, 'claim_other_member', '203.0.113.55');
		memberWithOtherGuest.set(GUEST_COOKIE_NAME, guestCookieValue(otherGuest));
		const claimOther = await bioFetch('/api/bio/claim', {
			method: 'POST',
			jar: memberWithOtherGuest,
			ip: '203.0.113.55',
		});
		expectBioFailure(claimOther, 404, API_ERROR_CODES.BIO_NOT_FOUND);
		expect(
			await env.DB.prepare('SELECT COUNT(*) AS count FROM guest_bio_pages WHERE username = ?')
				.bind('claim_guard')
				.first<{ count: number }>(),
		).toEqual({ count: 1 });
		expectBioSuccess<PublicBioPageData>(await fetchPublicBioForTest('claim_guard'));
		expect(guest.page.username).toBe('claim_guard');
	});

	it('fails safely without modifying guest data when the member page limit is reached', async () => {
		const guest = await createGuestWithPage('conflict_guest', {}, '203.0.113.56');
		const guestLink = await createBioLinkForTest(guest.jar, {
			title: 'Guest link',
			destinationUrl: 'https://example.com/conflict-guest',
		});
		await publishBioPage(guest.jar);

		const memberJar = createJar();
		const { userId } = await createMember(memberJar, 'conflict_member', '203.0.113.57');
		for (let index = 0; index < 5; index += 1) {
			await createBioPageForTest(memberJar, {
				title: `Member page ${index}`,
				username: `conflict_member_${index}`,
			});
		}
		memberJar.set(GUEST_COOKIE_NAME, guestCookieValue(guest.jar));

		const conflict = await bioFetch('/api/bio/claim', {
			method: 'POST',
			jar: memberJar,
			ip: '203.0.113.57',
		});
		expectBioFailure(conflict, 409, API_ERROR_CODES.BIO_PAGE_LIMIT_REACHED);

		const guestPageRow = await env.DB.prepare(
			'SELECT id, username FROM guest_bio_pages WHERE id = ?',
		)
			.bind(guest.page.id)
			.first<{ id: string; username: string }>();
		expect(guestPageRow).toEqual({ id: guest.page.id, username: 'conflict_guest' });
		const guestLinkRow = await env.DB.prepare(
			'SELECT id FROM guest_bio_links WHERE id = ? AND guest_bio_page_id = ?',
		)
			.bind(guestLink.id, guest.page.id)
			.first<{ id: string }>();
		expect(guestLinkRow).toEqual({ id: guestLink.id });
		const memberCount = await env.DB.prepare(
			'SELECT COUNT(*) AS count FROM member_bio_pages WHERE user_id = ?',
		)
			.bind(userId)
			.first<{ count: number }>();
		expect(memberCount?.count).toBe(5);
		const guestLinks = await env.DB.prepare(
			'SELECT COUNT(*) AS count FROM guest_bio_links WHERE guest_bio_page_id = ?',
		)
			.bind(guest.page.id)
			.first<{ count: number }>();
		expect(guestLinks?.count).toBe(1);
	});

	it('handles two concurrent claims by returning one success and one conflict', async () => {
		const guest = await createGuestWithPage('concurrent_claim', {}, '203.0.113.58');
		await createBioLinkForTest(guest.jar, {
			title: 'One link',
			destinationUrl: 'https://example.com/concurrent',
		});
		await registerForTest(guest.jar, {
			username: 'concurrent_member',
			email: 'concurrent_member@example.com',
			ip: '203.0.113.59',
		});
		const [first, second] = await Promise.all([
			bioFetch('/api/bio/claim', {
				method: 'POST',
				jar: guest.jar,
				ip: '203.0.113.59',
			}),
			bioFetch('/api/bio/claim', {
				method: 'POST',
				jar: guest.jar,
				ip: '203.0.113.59',
			}),
		]);
		const statuses = [first.response.status, second.response.status].sort((a, b) => a - b);
		expect(statuses[0]).toBe(200);
		expect([404, 409]).toContain(statuses[1]);
		expect(
			await env.DB.prepare('SELECT COUNT(*) AS count FROM member_bio_pages WHERE username = ?')
				.bind('concurrent_claim')
				.first<{ count: number }>(),
		).toEqual({ count: 1 });
		expect(
			await env.DB.prepare('SELECT COUNT(*) AS count FROM member_bio_links').first<{ count: number }>(),
		).toEqual({ count: 1 });
		expect(
			await env.DB.prepare('SELECT COUNT(*) AS count FROM guest_bio_pages').first<{ count: number }>(),
		).toEqual({ count: 0 });
	});
});
