import { SELF, env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { AUTH_COOKIE_NAMES } from '../src/shared/auth';
import type { BioPageData } from '../src/shared/bio';
import {
	BASE_URL,
	cookieHeaderFromJar,
	createJar,
	DEFAULT_TEST_IP,
} from './helpers/auth';
import {
	bioFetch,
	createBioPageForTest,
	expectBioSuccess,
	JPEG_BYTES,
	PNG_BYTES,
	resetBioData,
	uploadBioAvatarForTest,
	WEBP_BYTES,
} from './helpers/bio';
import { createMember } from './helpers/links';

async function uploadAccountAvatarForTest(
	jar: Map<string, string>,
	bytes: Uint8Array,
	contentType: string,
): Promise<Response> {
	const headers = new Headers({
		Cookie: cookieHeaderFromJar(jar),
		'CF-Connecting-IP': DEFAULT_TEST_IP,
		'Content-Type': contentType,
		'X-CSRF-Token': jar.get(AUTH_COOKIE_NAMES.csrf) ?? '',
	});
	return SELF.fetch(`${BASE_URL}/api/auth/avatar`, {
		method: 'PUT',
		headers,
		body: bytes,
	});
}

async function uploadPageAvatarForTest(
	jar: Map<string, string>,
	pageId: string,
	bytes: Uint8Array,
	contentType: string,
): Promise<Response> {
	const headers = new Headers({
		Cookie: cookieHeaderFromJar(jar),
		'CF-Connecting-IP': DEFAULT_TEST_IP,
		'Content-Type': contentType,
		'X-CSRF-Token': jar.get(AUTH_COOKIE_NAMES.csrf) ?? '',
	});
	return SELF.fetch(`${BASE_URL}/api/bio/pages/${pageId}/avatar`, {
		method: 'PUT',
		headers,
		body: bytes,
	});
}

async function fetchAvatarBytes(path: string, jar?: Map<string, string>): Promise<Response> {
	const headers = new Headers({ 'CF-Connecting-IP': DEFAULT_TEST_IP });
	if (jar) headers.set('Cookie', cookieHeaderFromJar(jar));
	return SELF.fetch(`${BASE_URL}${path}`, { method: 'GET', headers });
}

async function createMemberJar(username: string): Promise<Map<string, string>> {
	const jar = createJar();
	await createMember(jar, username);
	return jar;
}

describe('account avatar and independent Bio avatars', () => {
	beforeEach(async () => {
		await resetBioData();
	});

	it('allows repeated account avatar updates without consuming Bio avatar quota', async () => {
		const jar = await createMemberJar('avatar_owner');
		const page = await createBioPageForTest(jar, {
			title: 'Account avatar page',
			username: 'avatar_page',
			avatarMode: 'account',
		});
		expect(page.avatarMode).toBe('account');
		expect(page.avatarUrl).toBeNull();
		expectBioSuccess(
			await bioFetch(`/api/bio/pages/${page.id}`, {
				method: 'PATCH',
				jar,
				body: { isPublished: true },
			}),
		);

		const firstUpload = await uploadAccountAvatarForTest(jar, PNG_BYTES, 'image/png');
		expect(firstUpload.status).toBe(200);
		const afterFirst = await fetchAvatarBytes('/api/bio/avatar/avatar_page');
		expect(afterFirst.status).toBe(200);
		expect(afterFirst.headers.get('Content-Type')).toBe('image/png');

		const secondUpload = await uploadAccountAvatarForTest(jar, WEBP_BYTES, 'image/webp');
		expect(secondUpload.status).toBe(200);
		const afterSecond = await fetchAvatarBytes('/api/bio/avatar/avatar_page');
		expect(afterSecond.status).toBe(200);
		expect(afterSecond.headers.get('Content-Type')).toBe('image/webp');

		const userRow = await env.DB.prepare('SELECT avatar_key FROM users WHERE id = ?')
			.bind(
				(
					await env.DB.prepare('SELECT id FROM users WHERE username = ?')
						.bind('avatar_owner')
						.first<{ id: string }>()
				)?.id ?? '',
			)
			.first<{ avatar_key: string }>();
		expect(userRow?.avatar_key).toMatch(/^account-avatars\/[^/]+\/[0-9a-f-]+\.webp$/);
		expect(
			await env.DB.prepare('SELECT COUNT(*) AS count FROM bio_avatar_daily_updates').first<{
				count: number;
			}>(),
		).toEqual({ count: 0 });

		// The account-mode page reflects the latest account avatar.
		const ownAvatar = await fetchAvatarBytes(`/api/bio/pages/${page.id}/avatar`, jar);
		expect(ownAvatar.status).toBe(200);
		expect(ownAvatar.headers.get('Content-Type')).toBe('image/webp');

		// Custom avatar upload still has its own independent daily allowance.
		const customUpload = await uploadBioAvatarForTest(jar, PNG_BYTES, 'image/png');
		expect(customUpload.response.status).toBe(200);
		const updated = expectBioSuccess<BioPageData>(customUpload);
		expect(updated.avatarMode).toBe('custom');
	});

	it('enforces one custom Bio avatar update per page per day with per-page quotas', async () => {
		const jar = await createMemberJar('avatar_limit');
		const first = await createBioPageForTest(jar, {
			title: 'First',
			username: 'avatar_first',
			avatarMode: 'custom',
		});
		const second = await createBioPageForTest(jar, {
			title: 'Second',
			username: 'avatar_second',
			avatarMode: 'custom',
		});

		const uploadFirst = await uploadBioAvatarForTest(jar, PNG_BYTES, 'image/png');
		// The legacy upload helper targets /api/bio/avatar (the oldest page).
		expect(uploadFirst.response.status).toBe(200);

		// Legacy route resolves to the first page.
		expect(
			(
				await env.DB.prepare('SELECT avatar_key FROM member_bio_pages WHERE id = ?')
					.bind(first.id)
					.first<{ avatar_key: string }>()
			)?.avatar_key,
		).toMatch(/^bio-avatars\/member\//);

		const againFirst = await uploadPageAvatarForTest(jar, first.id, PNG_BYTES, 'image/png');
		expect(againFirst.status).toBe(429);

		// The second page still has its own quota.
		const secondUploadDirect = await uploadPageAvatarForTest(
			jar,
			second.id,
			PNG_BYTES,
			'image/png',
		);
		expect(secondUploadDirect.status).toBe(200);

		const dayRows = await env.DB.prepare(
			'SELECT page_scope, day_key FROM bio_avatar_daily_updates ORDER BY page_scope',
		).all<{ page_scope: string; day_key: string }>();
		expect(dayRows.results?.map((row) => row.page_scope).sort()).toEqual(
			[`member:${first.id}`, `member:${second.id}`].sort(),
		);

		// A previous Asia/Bangkok day's row does not block today's upload.
		const firstRow = dayRows.results?.find((row) => row.page_scope === `member:${first.id}`);
		expect(firstRow).toBeTruthy();
		await env.DB.prepare(
			'UPDATE bio_avatar_daily_updates SET day_key = ? WHERE page_scope = ?',
		)
			.bind('2000-01-01', `member:${first.id}`)
			.run();
		expect(
			(await uploadPageAvatarForTest(jar, first.id, WEBP_BYTES, 'image/webp')).status,
		).toBe(200);
	});

	it('keeps custom avatars independent of account avatar changes', async () => {
		const jar = await createMemberJar('avatar_independent');
		const page = await createBioPageForTest(jar, {
			title: 'Custom page',
			username: 'avatar_custom',
			avatarMode: 'custom',
		});
		expectBioSuccess(
			await bioFetch(`/api/bio/pages/${page.id}`, {
				method: 'PATCH',
				jar,
				body: { isPublished: true },
			}),
		);
		const custom = await uploadBioAvatarForTest(jar, PNG_BYTES, 'image/png');
		expect(custom.response.status).toBe(200);
		const customPage = expectBioSuccess<BioPageData>(custom);
		expect(customPage.avatarMode).toBe('custom');

		const accountUpload = await uploadAccountAvatarForTest(jar, WEBP_BYTES, 'image/webp');
		expect(accountUpload.status).toBe(200);

		const key = await env.DB.prepare('SELECT avatar_key FROM member_bio_pages WHERE id = ?')
			.bind(page.id)
			.first<{ avatar_key: string }>();
		expect(key?.avatar_key).toMatch(/\.png$/);
		const publicAvatar = await fetchAvatarBytes('/api/bio/avatar/avatar_custom');
		expect(publicAvatar.status).toBe(200);
		expect(publicAvatar.headers.get('Content-Type')).toBe('image/png');
	});

	it('rejects invalid file signatures without consuming quota and removes account avatars', async () => {
		const jar = await createMemberJar('avatar_invalid');
		const invalid = await uploadAccountAvatarForTest(
			jar,
			new TextEncoder().encode('<svg><script>alert(1)</script></svg>'),
			'image/png',
		);
		expect(invalid.status).toBe(422);
		expect(
			(
				await env.DB.prepare('SELECT avatar_key FROM users WHERE username = ?')
					.bind('avatar_invalid')
					.first<{ avatar_key: string | null }>()
			)?.avatar_key,
		).toBeNull();

		const valid = await uploadAccountAvatarForTest(jar, JPEG_BYTES, 'image/jpeg');
		expect(valid.status).toBe(200);
		const removed = await bioFetch('/api/auth/avatar', { method: 'DELETE', jar });
		expect(removed.response.status).toBe(200);
		expect(
			(
				await env.DB.prepare('SELECT avatar_key FROM users WHERE username = ?')
					.bind('avatar_invalid')
					.first<{ avatar_key: string | null }>()
			)?.avatar_key,
		).toBeNull();
	});
});
