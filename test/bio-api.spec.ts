import { SELF, env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import {
	API_ERROR_CODES,
	type ApiFailure,
} from '../src/shared/api';
import {
	BIO_AVATAR_MAX_BYTES,
	BIO_LINKS_MAX,
	BIO_PALETTES,
	getPublicBioApiPath,
	type BioLinkData,
	type BioLinkListData,
	type BioPageData,
	type PublicBioPageData,
} from '../src/shared/bio';
import { VALIDATION_CODES } from '../worker/http/validation';
import {
	authFetch,
	bootstrapCsrf,
	createJar,
	DEFAULT_TEST_IP,
	registerForTest,
} from './helpers/auth';
import {
	bioFetch,
	clearBioRateLimits,
	createBioLinkForTest,
	createBioPageForTest,
	expectBioFailure,
	expectBioSuccess,
	fetchPublicBioForTest,
	JPEG_BYTES,
	PNG_BYTES,
	publishBioPage,
	resetBioData,
	uploadBioAvatarForTest,
	WEBP_BYTES,
} from './helpers/bio';
import { createMember } from './helpers/links';

async function createMemberSession(
	username: string,
	ip = DEFAULT_TEST_IP,
): Promise<{ jar: Map<string, string>; userId: string }> {
	const jar = createJar();
	const { userId } = await createMember(jar, username, ip);
	return { jar, userId };
}

function issueError(result: { payload: unknown }): ApiFailure['error'] {
	if (!result.payload || (result.payload as ApiFailure).ok !== false) {
		throw new Error('Expected an API failure envelope');
	}
	return (result.payload as ApiFailure).error;
}

beforeEach(async () => {
	await resetBioData();
});

describe('bio management authentication, CSRF, and ownership', () => {
	it('scopes every management endpoint to the guest cookie when no member session is active', async () => {
		const guestJar = createJar();
		await bootstrapCsrf(guestJar, DEFAULT_TEST_IP);

		const notFoundCases: Array<[string, string, unknown?]> = [
			['GET', '/api/bio/me'],
			['PATCH', '/api/bio', { title: 'Nope' }],
			['DELETE', '/api/bio'],
			['GET', '/api/bio/links'],
			['POST', '/api/bio/links', { title: 'Link', destinationUrl: 'https://example.com' }],
			['GET', '/api/bio/me/avatar'],
			['DELETE', '/api/bio/avatar'],
		];
		for (const [method, path, body] of notFoundCases) {
			const result = await bioFetch(path, {
				method,
				jar: guestJar,
				...(body !== undefined ? { body } : {}),
			});
			expectBioFailure(result, 404, API_ERROR_CODES.BIO_NOT_FOUND);
		}

		expectBioFailure(
			await bioFetch('/api/bio/links/any-id', {
				method: 'PATCH',
				jar: guestJar,
				body: { title: 'Link' },
			}),
			404,
			API_ERROR_CODES.BIO_LINK_NOT_FOUND,
		);
		expectBioFailure(
			await bioFetch('/api/bio/links/any-id', { method: 'DELETE', jar: guestJar }),
			404,
			API_ERROR_CODES.BIO_LINK_NOT_FOUND,
		);
		const avatar = await bioFetch('/api/bio/avatar', {
			method: 'PUT',
			jar: guestJar,
			body: { not: 'an image' },
		});
		expect(avatar.response.status).toBe(415);
		expect(issueError(avatar).code).toBe(API_ERROR_CODES.UNSUPPORTED_MEDIA_TYPE);

		const guestCookieJar = createJar();
		await bootstrapCsrf(guestCookieJar);
		const missingUsername = await bioFetch('/api/bio', {
			method: 'POST',
			jar: guestCookieJar,
			body: { title: 'Guest attempt' },
		});
		const error = expectBioFailure(
			missingUsername,
			422,
			API_ERROR_CODES.VALIDATION_FAILED,
		);
		expect(error.issues).toContainEqual({
			path: 'username',
			code: VALIDATION_CODES.REQUIRED,
		});
	});

	it('requires CSRF on every bio mutation and rejects before changing data', async () => {
		const { jar } = await createMemberSession('csrf_member');
		const page = await createBioPageForTest(jar);
		const link = await createBioLinkForTest(jar, {
			title: 'Docs',
			destinationUrl: 'https://example.com/docs',
		});

		const mutations: Array<[string, string, unknown?]> = [
			['POST', '/api/bio', { title: 'Another page' }],
			['PATCH', '/api/bio', { title: 'Changed' }],
			['DELETE', '/api/bio'],
			['POST', '/api/bio/links', { title: 'New', destinationUrl: 'https://example.com' }],
			['PATCH', `/api/bio/links/${link.id}`, { title: 'Changed link' }],
			['DELETE', `/api/bio/links/${link.id}`],
			['DELETE', '/api/bio/avatar'],
		];

		for (const [method, path, body] of mutations) {
			const result = await bioFetch(path, {
				method,
				jar,
				csrf: null,
				omitCsrfCookie: true,
				...(body !== undefined ? { body } : {}),
			});
			expectBioFailure(result, 403, API_ERROR_CODES.CSRF_INVALID);
		}

		const wrongToken = await bioFetch('/api/bio', {
			method: 'PATCH',
			jar,
			csrf: 'not-the-cookie-token',
			body: { title: 'Still not changed' },
		});
		expectBioFailure(wrongToken, 403, API_ERROR_CODES.CSRF_INVALID);

		const avatar = await uploadBioAvatarForTest(jar, PNG_BYTES, 'image/png', { csrf: null });
		expect(avatar.response.status).toBe(403);
		expect(issueError(avatar).code).toBe(API_ERROR_CODES.CSRF_INVALID);

		const stillPage = expectBioSuccess<BioPageData>(
			await bioFetch('/api/bio/me', { jar }),
		);
		expect(stillPage.title).toBe(page.title);
		expect(stillPage.id).toBe(page.id);
		const stillLinks = expectBioSuccess<BioLinkListData>(
			await bioFetch('/api/bio/links', { jar }),
		);
		expect(stillLinks.links).toHaveLength(1);
		expect(stillLinks.links[0]?.title).toBe('Docs');
	});

	it('scopes every read and mutation to the owning member', async () => {
		const alice = await createMemberSession('alice', '203.0.113.10');
		const bob = await createMemberSession('bob', '203.0.113.11');

		const alicePage = await createBioPageForTest(alice.jar, { title: 'Alice page' });
		const aliceLink = await createBioLinkForTest(alice.jar, {
			title: 'Alice link',
			destinationUrl: 'https://example.com/alice',
		});
		await publishBioPage(alice.jar);

		expectBioFailure(
			await bioFetch('/api/bio/me', { jar: bob.jar }),
			404,
			API_ERROR_CODES.BIO_NOT_FOUND,
		);
		expectBioFailure(
			await bioFetch('/api/bio/links', { jar: bob.jar }),
			404,
			API_ERROR_CODES.BIO_NOT_FOUND,
		);
		expectBioFailure(
			await bioFetch('/api/bio', {
				method: 'PATCH',
				jar: bob.jar,
				body: { title: 'Hijacked' },
			}),
			404,
			API_ERROR_CODES.BIO_NOT_FOUND,
		);
		expectBioFailure(
			await bioFetch('/api/bio', { method: 'DELETE', jar: bob.jar }),
			404,
			API_ERROR_CODES.BIO_NOT_FOUND,
		);
		expectBioFailure(
			await bioFetch(`/api/bio/links/${aliceLink.id}`, {
				method: 'PATCH',
				jar: bob.jar,
				body: { title: 'Hijacked link' },
			}),
			404,
			API_ERROR_CODES.BIO_LINK_NOT_FOUND,
		);
		expectBioFailure(
			await bioFetch(`/api/bio/links/${aliceLink.id}`, {
				method: 'DELETE',
				jar: bob.jar,
			}),
			404,
			API_ERROR_CODES.BIO_LINK_NOT_FOUND,
		);
		expectBioFailure(
			await bioFetch('/api/bio/links', {
				method: 'POST',
				jar: bob.jar,
				body: { title: 'Bob link', destinationUrl: 'https://example.com/bob' },
			}),
			404,
			API_ERROR_CODES.BIO_NOT_FOUND,
		);
		expectBioFailure(
			await bioFetch('/api/bio/me/avatar', { jar: bob.jar }),
			404,
			API_ERROR_CODES.BIO_NOT_FOUND,
		);

		const bobPage = await createBioPageForTest(bob.jar, { title: 'Bob page' });
		expect(bobPage.username).toBe('bob');
		expect(bobPage.id).not.toBe(alicePage.id);

		// Bob now has a page, but Alice's link still belongs to Alice.
		expectBioFailure(
			await bioFetch(`/api/bio/links/${aliceLink.id}`, {
				method: 'PATCH',
				jar: bob.jar,
				body: { title: 'Still hijacked' },
			}),
			404,
			API_ERROR_CODES.BIO_LINK_NOT_FOUND,
		);

		const aliceLinks = expectBioSuccess<BioLinkListData>(
			await bioFetch('/api/bio/links', { jar: alice.jar }),
		);
		expect(aliceLinks.links).toHaveLength(1);
		expect(aliceLinks.links[0]?.title).toBe('Alice link');
		const aliceAfter = expectBioSuccess<BioPageData>(
			await bioFetch('/api/bio/me', { jar: alice.jar }),
		);
		expect(aliceAfter.title).toBe('Alice page');
		expect(aliceAfter.isPublished).toBe(true);
	});
});

describe('bio page CRUD and validation', () => {
	it('creates one page with defaults, rejects duplicates, and returns safe management data', async () => {
		const { jar, userId } = await createMemberSession('page_owner');

		const missing = await bioFetch('/api/bio/me', { jar });
		expectBioFailure(missing, 404, API_ERROR_CODES.BIO_NOT_FOUND);

		const createdResult = await bioFetch('/api/bio', {
			method: 'POST',
			jar,
			body: { title: '  My studio  ', description: '  Notes and links  ' },
		});
		expect(createdResult.response.status).toBe(201);
		const created = expectBioSuccess<BioPageData>(createdResult);
		expect(created).toMatchObject({
			username: 'page_owner',
			profileUrl: 'http://example.com/u/page_owner',
			title: 'My studio',
			description: 'Notes and links',
			avatarUrl: null,
			theme: 'minimal',
			background: '#fbf6ea',
			textColor: '#13241d',
			accentColor: '#b3265a',
			isPublished: false,
			avatarMode: 'custom',
			passwordProtected: false,
		});
		expect(created.id).toBeTruthy();
		expect(JSON.stringify(created)).not.toContain(userId);

		const second = await bioFetch('/api/bio', {
			method: 'POST',
			jar,
			body: { title: 'Second page', username: 'page_owner_two' },
		});
		expect(second.response.status).toBe(201);

		const duplicateUsername = await bioFetch('/api/bio', {
			method: 'POST',
			jar,
			body: { title: 'Duplicate username', username: 'page_owner_two' },
		});
		expectBioFailure(duplicateUsername, 409, API_ERROR_CODES.USERNAME_TAKEN);

		const pages = expectBioSuccess<{ pages: BioPageData[]; used: number; limit: number }>(
			await bioFetch('/api/bio/pages', { jar }),
		);
		expect(pages.used).toBe(2);
		expect(pages.limit).toBe(5);
		expect(pages.pages.map((entry) => entry.id)).toContain(created.id);

		const fetched = expectBioSuccess<BioPageData>(
			await bioFetch('/api/bio/me', { jar }),
		);
		expect(fetched.id).toBe(created.id);
	});

	it('updates title, description, themes, curated colours, and publish state', async () => {
		const { jar } = await createMemberSession('theme_owner');
		await createBioPageForTest(jar);

		const themed = expectBioSuccess<BioPageData>(
			await bioFetch('/api/bio', {
				method: 'PATCH',
				jar,
				body: {
					title: 'Updated title',
					description: 'Updated description',
					theme: 'dark',
				},
			}),
		);
		expect(themed).toMatchObject({
			title: 'Updated title',
			description: 'Updated description',
			theme: 'dark',
			background: '#0e1814',
			textColor: '#fff8f5',
			accentColor: '#e9b949',
			isPublished: false,
		});

		const custom = expectBioSuccess<BioPageData>(
			await bioFetch('/api/bio', {
				method: 'PATCH',
				jar,
				body: {
					theme: 'gradient',
					background: BIO_PALETTES.background[5].value,
					textColor: BIO_PALETTES.text[2].value,
					accentColor: BIO_PALETTES.accent[4].value,
				},
			}),
		);
		expect(custom).toMatchObject({
			theme: 'gradient',
			background: BIO_PALETTES.background[5].value,
			textColor: BIO_PALETTES.text[2].value,
			accentColor: BIO_PALETTES.accent[4].value,
		});

		const published = await publishBioPage(jar);
		expect(published.isPublished).toBe(true);
		const unpublished = expectBioSuccess<BioPageData>(
			await bioFetch('/api/bio', {
				method: 'PATCH',
				jar,
				body: { isPublished: false },
			}),
		);
		expect(unpublished.isPublished).toBe(false);

		const deleted = await bioFetch('/api/bio', { method: 'DELETE', jar });
		expect(expectBioSuccess<{ deleted: boolean }>(deleted)).toEqual({ deleted: true });
		expectBioFailure(
			await bioFetch('/api/bio/me', { jar }),
			404,
			API_ERROR_CODES.BIO_NOT_FOUND,
		);
	});

	it('validates page payloads on the Worker', async () => {
		const { jar } = await createMemberSession('validation_owner');
		await createBioPageForTest(jar);

		const invalidTheme = await bioFetch('/api/bio', {
			method: 'PATCH',
			jar,
			body: { theme: 'neon' },
		});
		const themeError = expectBioFailure(
			invalidTheme,
			422,
			API_ERROR_CODES.VALIDATION_FAILED,
		);
		expect(themeError.issues).toContainEqual({
			path: 'theme',
			code: VALIDATION_CODES.UNSUPPORTED_THEME,
		});

		for (const field of ['background', 'textColor', 'accentColor']) {
			const result = await bioFetch('/api/bio', {
				method: 'PATCH',
				jar,
				body: { [field]: '#000000' },
			});
			const error = expectBioFailure(
				result,
				422,
				API_ERROR_CODES.VALIDATION_FAILED,
			);
			expect(error.issues).toContainEqual({
				path: field,
				code: VALIDATION_CODES.UNSUPPORTED_COLOR,
			});
		}

		const cssInjection = await bioFetch('/api/bio', {
			method: 'PATCH',
			jar,
			body: { background: 'red;background-image:url(javascript:alert(1))' },
		});
		const cssError = expectBioFailure(
			cssInjection,
			422,
			API_ERROR_CODES.VALIDATION_FAILED,
		);
		expect(cssError.issues).toContainEqual({
			path: 'background',
			code: VALIDATION_CODES.UNSUPPORTED_COLOR,
		});

		expectBioFailure(
			await bioFetch('/api/bio', {
				method: 'PATCH',
				jar,
				body: { title: '   ' },
			}),
			422,
			API_ERROR_CODES.VALIDATION_FAILED,
		);
		expectBioFailure(
			await bioFetch('/api/bio', {
				method: 'PATCH',
				jar,
				body: { title: 'x'.repeat(81) },
			}),
			422,
			API_ERROR_CODES.VALIDATION_FAILED,
		);
		expectBioFailure(
			await bioFetch('/api/bio', {
				method: 'PATCH',
				jar,
				body: { description: 'x'.repeat(281) },
			}),
			422,
			API_ERROR_CODES.VALIDATION_FAILED,
		);
		expectBioFailure(
			await bioFetch('/api/bio', {
				method: 'PATCH',
				jar,
				body: { isPublished: 'yes' },
			}),
			422,
			API_ERROR_CODES.VALIDATION_FAILED,
		);
		expectBioFailure(
			await bioFetch('/api/bio', { method: 'PATCH', jar, body: {} }),
			422,
			API_ERROR_CODES.VALIDATION_FAILED,
		);

		const oversized = await bioFetch('/api/bio', {
			method: 'PATCH',
			jar,
			body: { title: 'Valid', description: 'x'.repeat(20 * 1024) },
		});
		expectBioFailure(oversized, 413, API_ERROR_CODES.PAYLOAD_TOO_LARGE);

		const wrongMethod = await bioFetch('/api/bio', { method: 'GET', jar });
		expectBioFailure(wrongMethod, 405, API_ERROR_CODES.METHOD_NOT_ALLOWED);
	});
});

describe('bio link management', () => {
	it('adds, edits, disables, reorders, normalizes, and deletes links', async () => {
		const { jar } = await createMemberSession('link_owner');
		await createBioPageForTest(jar);

		const first = await createBioLinkForTest(jar, {
			title: 'Website',
			destinationUrl: 'https://example.com',
			icon: 'globe',
		});
		const second = await createBioLinkForTest(jar, {
			title: 'Newsletter',
			destinationUrl: 'https://example.com/newsletter',
			icon: 'mail',
			isActive: false,
		});
		const third = await createBioLinkForTest(jar, {
			title: 'Shop',
			destinationUrl: 'https://example.com/shop',
			icon: 'shop',
		});
		expect([first.sortOrder, second.sortOrder, third.sortOrder]).toEqual([0, 1, 2]);

		const edited = expectBioSuccess<BioLinkData>(
			await bioFetch(`/api/bio/links/${first.id}`, {
				method: 'PATCH',
				jar,
				body: {
					title: 'Homepage',
					destinationUrl: 'https://example.org/home',
					icon: 'star',
					isActive: true,
				},
			}),
		);
		expect(edited).toMatchObject({
			title: 'Homepage',
			destinationUrl: 'https://example.org/home',
			icon: 'star',
			isActive: true,
		});

		const toggled = expectBioSuccess<BioLinkData>(
			await bioFetch(`/api/bio/links/${second.id}`, {
				method: 'PATCH',
				jar,
				body: { isActive: true },
			}),
		);
		expect(toggled.isActive).toBe(true);

		const reordered = expectBioSuccess<BioLinkData>(
			await bioFetch(`/api/bio/links/${third.id}`, {
				method: 'PATCH',
				jar,
				body: { sortOrder: 0 },
			}),
		);
		expect(reordered.sortOrder).toBe(0);

		const afterReorder = expectBioSuccess<BioLinkListData>(
			await bioFetch('/api/bio/links', { jar }),
		);
		expect(afterReorder.links.map((link) => link.id)).toEqual([
			third.id,
			first.id,
			second.id,
		]);
		expect(afterReorder.links.map((link) => link.sortOrder)).toEqual([0, 1, 2]);

		const outOfRange = await bioFetch(`/api/bio/links/${first.id}`, {
			method: 'PATCH',
			jar,
			body: { sortOrder: 9 },
		});
		const rangeError = expectBioFailure(
			outOfRange,
			422,
			API_ERROR_CODES.VALIDATION_FAILED,
		);
		expect(rangeError.issues).toContainEqual({
			path: 'sortOrder',
			code: VALIDATION_CODES.OUT_OF_RANGE,
		});

		const deleted = await bioFetch(`/api/bio/links/${first.id}`, {
			method: 'DELETE',
			jar,
		});
		expect(expectBioSuccess<{ deleted: boolean; id: string }>(deleted)).toEqual({
			deleted: true,
			id: first.id,
		});

		const afterDelete = expectBioSuccess<BioLinkListData>(
			await bioFetch('/api/bio/links', { jar }),
		);
		expect(afterDelete.links.map((link) => link.id)).toEqual([third.id, second.id]);
		expect(afterDelete.links.map((link) => link.sortOrder)).toEqual([0, 1]);

		expectBioFailure(
			await bioFetch(`/api/bio/links/${first.id}`, { method: 'DELETE', jar }),
			404,
			API_ERROR_CODES.BIO_LINK_NOT_FOUND,
		);
	});

	it('rejects unsafe and malformed destinations and unsupported icons', async () => {
		const { jar } = await createMemberSession('url_owner');
		await createBioPageForTest(jar);

		const unsafeUrls = [
			'javascript:alert(1)',
			'JaVaScRiPt:alert(1)',
			'data:text/html,<script>alert(1)</script>',
			'file:///etc/passwd',
			'ftp://example.com/file',
		];
		for (const url of unsafeUrls) {
			const result = await bioFetch('/api/bio/links', {
				method: 'POST',
				jar,
				body: { title: 'Unsafe', destinationUrl: url },
			});
			const error = expectBioFailure(
				result,
				422,
				API_ERROR_CODES.VALIDATION_FAILED,
			);
			const issue = error.issues?.find((entry) => entry.path === 'destinationUrl');
			expect(issue?.code).toBe(VALIDATION_CODES.UNSAFE_URL);
		}

		for (const destinationUrl of ['not a url', '//example.com/protocol-relative']) {
			const malformed = await bioFetch('/api/bio/links', {
				method: 'POST',
				jar,
				body: { title: 'Malformed', destinationUrl },
			});
			const malformedError = expectBioFailure(
				malformed,
				422,
				API_ERROR_CODES.VALIDATION_FAILED,
			);
			expect(malformedError.issues).toContainEqual({
				path: 'destinationUrl',
				code: VALIDATION_CODES.INVALID_URL,
			});
		}

		const badIcon = await bioFetch('/api/bio/links', {
			method: 'POST',
			jar,
			body: {
				title: 'Bad icon',
				destinationUrl: 'https://example.com',
				icon: 'script',
			},
		});
		const iconError = expectBioFailure(
			badIcon,
			422,
			API_ERROR_CODES.VALIDATION_FAILED,
		);
		expect(iconError.issues).toContainEqual({
			path: 'icon',
			code: VALIDATION_CODES.UNSUPPORTED_ICON,
		});

		const links = expectBioSuccess<BioLinkListData>(
			await bioFetch('/api/bio/links', { jar }),
		);
		expect(links.links).toHaveLength(0);
	});

	it('enforces the maximum link count', async () => {
		const { jar } = await createMemberSession('limit_owner');
		const page = await createBioPageForTest(jar);
		const now = new Date().toISOString();
		const statements = [];
		for (let index = 0; index < BIO_LINKS_MAX; index += 1) {
			statements.push(
				env.DB.prepare(
					`INSERT INTO member_bio_links
						(id, bio_page_id, title, destination_url, icon, sort_order, is_active, created_at, updated_at)
					 VALUES (?, ?, ?, 'https://example.com', 'link', ?, 1, ?, ?)`,
				).bind(crypto.randomUUID(), page.id, `Link ${index}`, index, now, now),
			);
		}
		await env.DB.batch(statements);

		const result = await bioFetch('/api/bio/links', {
			method: 'POST',
			jar,
			body: { title: 'Overflow', destinationUrl: 'https://example.com/overflow' },
		});
		const error = expectBioFailure(result, 422, API_ERROR_CODES.VALIDATION_FAILED);
		expect(error.issues).toContainEqual({
			path: 'links',
			code: VALIDATION_CODES.LIMIT_REACHED,
			params: { max: BIO_LINKS_MAX },
		});
	});
});

describe('public bio API privacy and visibility', () => {
	it('returns only public fields for a published page and hides disabled links', async () => {
		const { jar } = await createMemberSession('public_owner');
		await createBioPageForTest(jar, {
			title: 'Public Studio',
			description: 'Public description',
		});
		await bioFetch('/api/bio', {
			method: 'PATCH',
			jar,
			body: { theme: 'editorial' },
		});
		const visible = await createBioLinkForTest(jar, {
			title: 'Visible',
			destinationUrl: 'https://example.com/visible',
			icon: 'globe',
		});
		const hidden = await createBioLinkForTest(jar, {
			title: 'Hidden',
			destinationUrl: 'https://example.com/hidden',
			icon: 'mail',
			isActive: false,
		});
		const secondVisible = await createBioLinkForTest(jar, {
			title: 'Second',
			destinationUrl: 'https://example.com/second',
			icon: 'star',
		});

		expectBioFailure(
			await fetchPublicBioForTest('public_owner'),
			404,
			API_ERROR_CODES.BIO_NOT_FOUND,
		);

		await publishBioPage(jar);

		const result = await fetchPublicBioForTest('public_owner');
		const page = expectBioSuccess<PublicBioPageData>(result);
		expect(page).toEqual({
			username: 'public_owner',
			title: 'Public Studio',
			description: 'Public description',
			avatarUrl: null,
			theme: {
				theme: 'editorial',
				background: '#eef2ea',
				textColor: '#13241d',
				accentColor: '#b3265a',
			},
			links: [
				{
					title: 'Visible',
					destinationUrl: 'https://example.com/visible',
					icon: 'globe',
					clickUrl: expect.stringMatching(/^\/api\/bio\/click\/public_owner\//),
				},
				{
					title: 'Second',
					destinationUrl: 'https://example.com/second',
					icon: 'star',
					clickUrl: expect.stringMatching(/^\/api\/bio\/click\/public_owner\//),
				},
			],
		});
		expect(Object.keys(page).sort()).toEqual(
			['avatarUrl', 'description', 'links', 'theme', 'title', 'username'].sort(),
		);
		expect(page.links[0] && Object.keys(page.links[0]).sort()).toEqual(
			['clickUrl', 'destinationUrl', 'icon', 'title'].sort(),
		);
		expect(page.links.some((link) => link.title === 'Hidden')).toBe(false);

		for (const privateFragment of [
			'public_owner@example.com',
			'password',
			'password_hash',
			'user_id',
			'bio_page_id',
			'createdAt',
			'updatedAt',
			'sortOrder',
			'isActive',
			'"id"',
			'session',
			visible.id,
			hidden.id,
			secondVisible.id,
		]) {
			expect(result.text).not.toContain(privateFragment);
		}

		await bioFetch('/api/bio', {
			method: 'PATCH',
			jar,
			body: { isPublished: false },
		});
		expectBioFailure(
			await fetchPublicBioForTest('public_owner'),
			404,
			API_ERROR_CODES.BIO_NOT_FOUND,
		);
	});

	it('returns 404 for unknown, malformed, unpublished, and disabled-account usernames', async () => {
		expectBioFailure(
			await fetchPublicBioForTest('nobody_here'),
			404,
			API_ERROR_CODES.BIO_NOT_FOUND,
		);
		expectBioFailure(
			await fetchPublicBioForTest('bad user!'),
			404,
			API_ERROR_CODES.BIO_NOT_FOUND,
		);
		expectBioFailure(
			await bioFetch('/api/bio/does-not-exist', { csrf: null }),
			404,
			API_ERROR_CODES.BIO_NOT_FOUND,
		);

		const { jar, userId } = await createMemberSession('disabled_owner');
		await createBioPageForTest(jar);
		await publishBioPage(jar);
		expectBioSuccess<PublicBioPageData>(
			await fetchPublicBioForTest('disabled_owner'),
		);

		await env.DB.prepare("UPDATE users SET status = 'disabled' WHERE id = ?")
			.bind(userId)
			.run();
		expectBioFailure(
			await fetchPublicBioForTest('disabled_owner'),
			404,
			API_ERROR_CODES.BIO_NOT_FOUND,
		);
	});

	it('skips unsafe destinations stored outside normal validation and keeps display order', async () => {
		const { jar } = await createMemberSession('unsafe_row_owner');
		const created = await createBioPageForTest(jar);
		await publishBioPage(jar);

		const now = new Date().toISOString();
		await env.DB.batch([
			env.DB.prepare(
				`INSERT INTO member_bio_links
					(id, bio_page_id, title, destination_url, icon, sort_order, is_active, created_at, updated_at)
				 VALUES (?, ?, ?, ?, 'link', ?, 1, ?, ?)`,
			).bind(crypto.randomUUID(), created.id, 'Unsafe', 'javascript:alert(1)', 0, now, now),
			env.DB.prepare(
				`INSERT INTO member_bio_links
					(id, bio_page_id, title, destination_url, icon, sort_order, is_active, created_at, updated_at)
				 VALUES (?, ?, ?, ?, 'star', ?, 1, ?, ?)`,
			).bind(crypto.randomUUID(), created.id, 'Data', 'data:text/html,<b>x</b>', 1, now, now),
			env.DB.prepare(
				`INSERT INTO member_bio_links
					(id, bio_page_id, title, destination_url, icon, sort_order, is_active, created_at, updated_at)
				 VALUES (?, ?, ?, ?, 'globe', ?, 1, ?, ?)`,
			).bind(crypto.randomUUID(), created.id, 'Safe', 'https://example.com/safe', 2, now, now),
		]);

		const page = expectBioSuccess<PublicBioPageData>(
			await fetchPublicBioForTest('unsafe_row_owner'),
		);
		expect(page.links).toEqual([
			{
				title: 'Safe',
				destinationUrl: 'https://example.com/safe',
				icon: 'globe',
				clickUrl: expect.stringMatching(/^\/api\/bio\/click\/unsafe_row_owner\//),
			},
		]);
	});

	it('supports usernames that collide with management route segments', async () => {
		for (const username of ['links', 'avatar', 'profile'] as const) {
			const { jar } = await createMemberSession(username);
			await createBioPageForTest(jar, { title: `${username} page` });
			await createBioLinkForTest(jar, {
				title: 'Site',
				destinationUrl: 'https://example.com',
			});
			await publishBioPage(jar);
		}

		expect(getPublicBioApiPath('links')).toBe('/api/bio/profile/links');
		expect(getPublicBioApiPath('avatar')).toBe('/api/bio/profile/avatar');
		expect(getPublicBioApiPath('profile')).toBe('/api/bio/profile/profile');
		expect(getPublicBioApiPath('alice')).toBe('/api/bio/alice');

		for (const username of ['links', 'avatar', 'profile'] as const) {
			const page = expectBioSuccess<PublicBioPageData>(
				await fetchPublicBioForTest(username, getPublicBioApiPath(username)),
			);
			expect(page.username).toBe(username);
			expect(page.title).toBe(`${username} page`);
		}

		// Management paths still resolve to management behavior.
		expectBioFailure(
			await bioFetch('/api/bio/links', { csrf: null }),
			404,
			API_ERROR_CODES.BIO_NOT_FOUND,
		);
		expectBioFailure(
			await bioFetch('/api/bio/avatar', { method: 'GET', csrf: null }),
			405,
			API_ERROR_CODES.METHOD_NOT_ALLOWED,
		);
		expect(getPublicBioApiPath('claim')).toBe('/api/bio/profile/claim');
	});
});

describe('bio avatar uploads with R2', () => {
	it('stores validated raster avatars under random owned keys and serves them safely', async () => {
		const { jar, userId } = await createMemberSession('avatar_owner');
		await createBioPageForTest(jar);

		const upload = await uploadBioAvatarForTest(jar, PNG_BYTES, 'image/png');
		expect(upload.response.status).toBe(200);
		const page = expectBioSuccess<BioPageData>(upload);
		expect(page.avatarUrl).toMatch(/^\/api\/bio\/pages\/[^/]+\/avatar\?v=/);

		const row = await env.DB.prepare(
			'SELECT avatar_key FROM member_bio_pages WHERE user_id = ?',
		)
			.bind(userId)
			.first<{ avatar_key: string }>();
		expect(row?.avatar_key).toMatch(
			new RegExp(`^bio-avatars/member/[0-9a-f-]+/[0-9a-f-]+\\.png$`),
		);
		expect(row?.avatar_key).not.toContain('..');

		const stored = await env.BUCKET.get(row!.avatar_key);
		expect(stored).not.toBeNull();
		expect(stored?.httpMetadata?.contentType).toBe('image/png');
		expect(new Uint8Array(await stored!.arrayBuffer())).toEqual(PNG_BYTES);

		const own = await SELF.fetch('http://example.com/api/bio/me/avatar', {
			headers: {
				Cookie: [...jar.entries()].map(([name, value]) => `${name}=${value}`).join('; '),
			},
		});
		expect(own.status).toBe(200);
		expect(own.headers.get('Content-Type')).toBe('image/png');
		expect(own.headers.get('Cache-Control')).toBe('no-store');
		expect(own.headers.get('X-Content-Type-Options')).toBe('nosniff');
		expect(own.headers.get('Content-Security-Policy')).toContain(
			"default-src 'none'",
		);
		expect(own.headers.get('X-Request-Id')).toBeTruthy();
		expect(new Uint8Array(await own.arrayBuffer())).toEqual(PNG_BYTES);

		// Public avatar is unavailable until the page is published.
		const beforePublish = await authFetch('/api/bio/avatar/avatar_owner', {
			csrf: null,
		});
		expect(beforePublish.response.status).toBe(404);

		await publishBioPage(jar);
		const publicResult = await fetchPublicBioForTest('avatar_owner');
		const publicPage = expectBioSuccess<PublicBioPageData>(publicResult);
		expect(publicPage.avatarUrl).toBe(
			'http://example.com/api/bio/avatar/avatar_owner',
		);

		const publicAvatar = await SELF.fetch(publicPage.avatarUrl!);
		expect(publicAvatar.status).toBe(200);
		expect(publicAvatar.headers.get('Content-Type')).toBe('image/png');
		expect(publicAvatar.headers.get('Cache-Control')).toBe('no-store');
		expect(new Uint8Array(await publicAvatar.arrayBuffer())).toEqual(PNG_BYTES);
	});

	it('accepts JPEG and WebP, replaces old objects, and removes objects on delete', async () => {
		const { jar, userId } = await createMemberSession('replace_owner');
		await createBioPageForTest(jar);

		const jpeg = await uploadBioAvatarForTest(jar, JPEG_BYTES, 'image/jpeg');
		expect(jpeg.response.status).toBe(200);
		const firstKey = (
			await env.DB.prepare('SELECT avatar_key FROM member_bio_pages WHERE user_id = ?')
				.bind(userId)
				.first<{ avatar_key: string }>()
		)?.avatar_key;
		expect(firstKey).toMatch(/\.jpg$/);
		expect(await env.BUCKET.get(firstKey!)).not.toBeNull();

		// Simulate the next Asia/Bangkok calendar day for the per-page quota.
		await env.DB.prepare('DELETE FROM bio_avatar_daily_updates').run();
		const webp = await uploadBioAvatarForTest(jar, WEBP_BYTES, 'image/webp');
		expect(webp.response.status).toBe(200);
		const secondKey = (
			await env.DB.prepare('SELECT avatar_key FROM member_bio_pages WHERE user_id = ?')
				.bind(userId)
				.first<{ avatar_key: string }>()
		)?.avatar_key;
		expect(secondKey).toMatch(/\.webp$/);
		expect(secondKey).not.toBe(firstKey);
		expect(await env.BUCKET.get(firstKey!)).toBeNull();
		expect(await env.BUCKET.get(secondKey!)).not.toBeNull();

		const removed = await bioFetch('/api/bio/avatar', { method: 'DELETE', jar });
		const removedPage = expectBioSuccess<BioPageData>(removed);
		expect(removedPage.avatarUrl).toBeNull();
		expect(await env.BUCKET.get(secondKey!)).toBeNull();
		expectBioFailure(
			await bioFetch('/api/bio/me/avatar', { jar }),
			404,
			API_ERROR_CODES.BIO_NOT_FOUND,
		);

		// Deleting the page removes a remaining avatar object.
		await env.DB.prepare('DELETE FROM bio_avatar_daily_updates').run();
		const third = await uploadBioAvatarForTest(jar, PNG_BYTES, 'image/png');
		expect(third.response.status).toBe(200);
		const thirdKey = (
			await env.DB.prepare('SELECT avatar_key FROM member_bio_pages WHERE user_id = ?')
				.bind(userId)
				.first<{ avatar_key: string }>()
		)?.avatar_key;
		expect(await env.BUCKET.get(thirdKey!)).not.toBeNull();

		await bioFetch('/api/bio', { method: 'DELETE', jar });
		expect(await env.BUCKET.get(thirdKey!)).toBeNull();
	});

	it('rejects wrong media types, content mismatches, SVG/script uploads, and oversized bodies', async () => {
		const { jar, userId } = await createMemberSession('upload_guard');
		const page = await createBioPageForTest(jar);

		const svg = new TextEncoder().encode(
			'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
		);
		const svgResult = await uploadBioAvatarForTest(jar, svg, 'image/svg+xml');
		expect(svgResult.response.status).toBe(415);
		expect(issueError(svgResult).code).toBe(API_ERROR_CODES.UNSUPPORTED_MEDIA_TYPE);

		const mismatched = await uploadBioAvatarForTest(
			jar,
			new TextEncoder().encode('<script>alert(1)</script>'),
			'image/png',
		);
		expect(mismatched.response.status).toBe(422);
		expect(issueError(mismatched).code).toBe(API_ERROR_CODES.VALIDATION_FAILED);
		expect(issueError(mismatched).issues).toContainEqual({
			path: 'avatar',
			code: VALIDATION_CODES.INVALID_IMAGE,
		});

		const wrongDeclaration = await uploadBioAvatarForTest(jar, JPEG_BYTES, 'image/png');
		expect(wrongDeclaration.response.status).toBe(422);
		expect(issueError(wrongDeclaration).issues).toContainEqual({
			path: 'avatar',
			code: VALIDATION_CODES.INVALID_IMAGE,
		});

		const empty = await uploadBioAvatarForTest(jar, new Uint8Array(), 'image/png');
		expect(empty.response.status).toBe(422);
		expect(issueError(empty).issues).toContainEqual({
			path: 'avatar',
			code: VALIDATION_CODES.INVALID_IMAGE,
		});

		await clearBioRateLimits();
		const oversizedBytes = new Uint8Array(BIO_AVATAR_MAX_BYTES + 1);
		oversizedBytes.set(PNG_BYTES);
		const oversized = await uploadBioAvatarForTest(jar, oversizedBytes, 'image/png');
		expect(oversized.response.status).toBe(413);
		expect(issueError(oversized).code).toBe(API_ERROR_CODES.PAYLOAD_TOO_LARGE);

		const row = await env.DB.prepare(
			'SELECT avatar_key FROM member_bio_pages WHERE user_id = ?',
		)
			.bind(userId)
			.first<{ avatar_key: string | null }>();
		expect(row?.avatar_key).toBeNull();
		const listed = await env.BUCKET.list({ prefix: `bio-avatars/member/${page.id}/` });
		expect(listed.objects).toHaveLength(0);
	});

	it('respects ownership for own-avatar reads and never lets one member overwrite another', async () => {
		const alice = await createMemberSession('alice_avatar', '203.0.113.20');
		const bob = await createMemberSession('bob_avatar', '203.0.113.21');
		await createBioPageForTest(alice.jar);
		await createBioPageForTest(bob.jar);

		const aliceUpload = await uploadBioAvatarForTest(alice.jar, PNG_BYTES, 'image/png');
		expect(aliceUpload.response.status).toBe(200);
		const aliceKey = (
			await env.DB.prepare('SELECT avatar_key FROM member_bio_pages WHERE user_id = ?')
				.bind(alice.userId)
				.first<{ avatar_key: string }>()
		)?.avatar_key;

		expectBioFailure(
			await bioFetch('/api/bio/me/avatar', { jar: bob.jar }),
			404,
			API_ERROR_CODES.BIO_NOT_FOUND,
		);

		const bobUpload = await uploadBioAvatarForTest(bob.jar, WEBP_BYTES, 'image/webp');
		expect(bobUpload.response.status).toBe(200);
		const bobKey = (
			await env.DB.prepare('SELECT avatar_key FROM member_bio_pages WHERE user_id = ?')
				.bind(bob.userId)
				.first<{ avatar_key: string }>()
		)?.avatar_key;

		expect(bobKey).toMatch(/^bio-avatars\/member\//);
		expect(bobKey).not.toBe(aliceKey);
		expect(await env.BUCKET.get(aliceKey!)).not.toBeNull();
		expect((await env.BUCKET.get(aliceKey!))?.httpMetadata?.contentType).toBe('image/png');
	});
});

describe('bio mutation rate limiting', () => {
	it('limits repeated avatar mutations with Retry-After', async () => {
		const { jar } = await createMemberSession('avatar_ratelimit');
		await createBioPageForTest(jar);

		for (let index = 0; index < 30; index += 1) {
			const result = await uploadBioAvatarForTest(
				jar,
				new TextEncoder().encode('bad'),
				'text/plain',
			);
			expect(result.response.status).toBe(415);
		}

		const limited = await uploadBioAvatarForTest(jar, PNG_BYTES, 'image/png');
		expect(limited.response.status).toBe(429);
		expect(issueError(limited).code).toBe(API_ERROR_CODES.RATE_LIMITED);
		expect(limited.response.headers.get('Retry-After')).toMatch(/^\d+$/);
	});

	it('limits page mutations and exposes retryAfter params', async () => {
		const { jar, userId } = await createMemberSession('page_ratelimit');
		await createBioPageForTest(jar);
		const nowSeconds = Math.floor(Date.now() / 1000);
		await env.DB.prepare(
			`INSERT INTO auth_rate_limits (key, action, attempt_count, window_started_at, updated_at)
			 VALUES (?, 'bio_page', 121, ?, ?)
			 ON CONFLICT(key) DO UPDATE SET attempt_count = 121, window_started_at = excluded.window_started_at`,
		)
			.bind(`bio_page:user:${userId}`, nowSeconds, new Date().toISOString())
			.run();

		const limited = await bioFetch('/api/bio', {
			method: 'PATCH',
			jar,
			body: { title: 'Rate limited' },
		});
		const error = expectBioFailure(limited, 429, API_ERROR_CODES.RATE_LIMITED);
		expect(error.params?.retryAfter).toBeGreaterThan(0);
		expect(limited.response.headers.get('Retry-After')).toMatch(/^\d+$/);
		expect(limited.response.headers.get('Cache-Control')).toBe('no-store');
		expect(limited.response.headers.get('X-Request-Id')).toBeTruthy();
	});
});

