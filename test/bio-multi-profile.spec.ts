import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { API_ERROR_CODES } from '../src/shared/api';
import {
	BIO_PAGE_LIMITS,
	type BioLinkData,
	type BioPageData,
	type PublicBioPageData,
} from '../src/shared/bio';
import {
	applySetCookies,
	createJar,
	DEFAULT_TEST_IP,
	getSetCookies,
} from './helpers/auth';
import {
	bioFetch,
	createBioPageForTest,
	expectBioFailure,
	expectBioSuccess,
	resetBioData,
} from './helpers/bio';
import { createMember, initGuest } from './helpers/links';

async function createMemberJar(
	username: string,
	ip = DEFAULT_TEST_IP,
): Promise<{ jar: Map<string, string>; userId: string }> {
	const jar = createJar();
	const { userId } = await createMember(jar, username, ip);
	return { jar, userId };
}

async function createGuestPage(
	username: string,
	ip = DEFAULT_TEST_IP,
): Promise<{ jar: Map<string, string>; page: BioPageData }> {
	const jar = createJar();
	await initGuest(jar, ip);
	const page = await createBioPageForTest(jar, { title: 'Guest page', username });
	return { jar, page };
}

async function createLinkOnPage(
	jar: Map<string, string>,
	pageId: string,
	body: Record<string, unknown>,
): Promise<BioLinkData> {
	return expectBioSuccess<BioLinkData>(
		await bioFetch(`/api/bio/pages/${pageId}/links`, { method: 'POST', jar, body }),
	);
}

describe('multi-profile Bio pages', () => {
	beforeEach(async () => {
		await resetBioData();
	});

	it('keeps the guest cap at one page', async () => {
		const { jar } = await createGuestPage('guest_cap');
		const second = await bioFetch('/api/bio', {
			method: 'POST',
			jar,
			body: { title: 'Second guest page' },
		});
		expectBioFailure(second, 409, API_ERROR_CODES.BIO_PAGE_EXISTS);
		const count = await env.DB.prepare(
			'SELECT COUNT(*) AS count FROM guest_bio_pages',
		).first<{ count: number }>();
		expect(count?.count).toBe(1);
	});

	it('allows five member pages and rejects the sixth', async () => {
		const { jar } = await createMemberJar('five_pages');
		const created: BioPageData[] = [];
		for (let index = 0; index < BIO_PAGE_LIMITS.member; index += 1) {
			created.push(
				await createBioPageForTest(jar, {
					title: `Page ${index}`,
					username: `five_pages_${index}`,
				}),
			);
		}
		const sixth = await bioFetch('/api/bio', {
			method: 'POST',
			jar,
			body: { title: 'Sixth', username: 'five_pages_6' },
		});
		expectBioFailure(sixth, 409, API_ERROR_CODES.BIO_PAGE_LIMIT_REACHED);

		const list = expectBioSuccess<{
			pages: BioPageData[];
			used: number;
			limit: number;
		}>(await bioFetch('/api/bio/pages', { jar }));
		expect(list.used).toBe(5);
		expect(list.limit).toBe(5);
		expect(new Set(list.pages.map((page) => page.id)).size).toBe(5);
	});

	it('cannot bypass the member cap with concurrent requests', async () => {
		const { jar, userId } = await createMemberJar('race_pages');
		const results = await Promise.all(
			Array.from({ length: 8 }, (_, index) =>
				bioFetch('/api/bio', {
					method: 'POST',
					jar,
					body: { title: `Race ${index}`, username: `race_pages_${index}` },
				}),
			),
		);
		const created = results.filter((result) => result.response.status === 201).length;
		expect(created).toBe(5);
		expect(
			results.every((result) => [201, 409].includes(result.response.status)),
		).toBe(true);
		const count = await env.DB.prepare(
			'SELECT COUNT(*) AS count FROM member_bio_pages WHERE user_id = ?',
		)
			.bind(userId)
			.first<{ count: number }>();
		expect(count?.count).toBe(5);
	});

	it('keeps usernames unique and releases them only for the deleted page', async () => {
		const { jar } = await createMemberJar('delete_owner');
		const first = await createBioPageForTest(jar, {
			title: 'First',
			username: 'delete_first',
		});
		const second = await createBioPageForTest(jar, {
			title: 'Second',
			username: 'delete_second',
		});
		const secondLink = await createLinkOnPage(jar, second.id, {
			title: 'Second link',
			destinationUrl: 'https://example.com/second',
		});

		const duplicate = await bioFetch('/api/bio', {
			method: 'POST',
			jar,
			body: { title: 'Duplicate', username: 'delete_first' },
		});
		expectBioFailure(duplicate, 409, API_ERROR_CODES.USERNAME_TAKEN);

		expectBioSuccess(
			await bioFetch(`/api/bio/pages/${first.id}`, { method: 'DELETE', jar }),
		);

		const pages = expectBioSuccess<{ pages: BioPageData[] }>(
			await bioFetch('/api/bio/pages', { jar }),
		);
		expect(pages.pages.map((page) => page.id)).toEqual([second.id]);
		const secondLinks = expectBioSuccess<{ links: BioLinkData[] }>(
			await bioFetch(`/api/bio/pages/${second.id}/links`, { jar }),
		);
		expect(secondLinks.links.map((link) => link.id)).toEqual([secondLink.id]);

		const reused = await createBioPageForTest(jar, {
			title: 'Reused',
			username: 'delete_first',
		});
		expect(reused.username).toBe('delete_first');
	});

	it('protects a Bio page and scopes the 30-minute grant to that page', async () => {
		const { jar } = await createMemberJar('protected_bio');
		const first = await createBioPageForTest(jar, {
			title: 'Secret profile',
			username: 'secret_bio',
			password: 'correct-horse',
		});
		const second = await createBioPageForTest(jar, {
			title: 'Other profile',
			username: 'other_bio',
		});
		expect(first.passwordProtected).toBe(true);
		const protectedFirst = expectBioSuccess<BioPageData>(
			await bioFetch(`/api/bio/pages/${first.id}`, {
				method: 'PATCH',
				jar,
				body: { isPublished: true },
			}),
		);
		expect(protectedFirst.passwordProtected).toBe(true);
		expect(JSON.stringify(protectedFirst)).not.toContain('correct-horse');
		expect(JSON.stringify(protectedFirst)).not.toContain('pbkdf2');

		expectBioSuccess(
			await bioFetch(`/api/bio/pages/${second.id}`, {
				method: 'PATCH',
				jar,
				body: { password: 'other-password', isPublished: true },
			}),
		);

		const visitor = createJar();
		const locked = await bioFetch('/api/bio/profile/secret_bio', { jar: visitor });
		expectBioFailure(locked, 401, API_ERROR_CODES.PASSWORD_REQUIRED);
		expect(locked.text).not.toContain('Secret profile');
		expect(locked.text).not.toContain('avatar');

		const wrong = await bioFetch('/api/bio/profile/secret_bio/unlock', {
			method: 'POST',
			jar: visitor,
			body: { password: 'wrong-password' },
		});
		expectBioFailure(wrong, 401, API_ERROR_CODES.INVALID_PASSWORD);

		const unlocked = await bioFetch('/api/bio/profile/secret_bio/unlock', {
			method: 'POST',
			jar: visitor,
			body: { password: 'correct-horse' },
		});
		expect(unlocked.response.status).toBe(200);
		applySetCookies(visitor, getSetCookies(unlocked.response));

		const page = expectBioSuccess<PublicBioPageData>(
			await bioFetch('/api/bio/profile/secret_bio', { jar: visitor }),
		);
		expect(page.title).toBe('Secret profile');

		// The first page's grant cannot open the second protected page.
		const crossItem = await bioFetch('/api/bio/profile/other_bio', { jar: visitor });
		expectBioFailure(crossItem, 401, API_ERROR_CODES.PASSWORD_REQUIRED);

		// Expired grants stop working.
		await env.DB.prepare(
			"UPDATE access_grants SET expires_at = '2000-01-01T00:00:00.000Z' WHERE item_id = ?",
		)
			.bind(first.id)
			.run();
		expectBioFailure(
			await bioFetch('/api/bio/profile/secret_bio', { jar: visitor }),
			401,
			API_ERROR_CODES.PASSWORD_REQUIRED,
		);

		// Changing the password revokes every earlier grant.
		const unlockAgain = await bioFetch('/api/bio/profile/secret_bio/unlock', {
			method: 'POST',
			jar: visitor,
			body: { password: 'correct-horse' },
		});
		expect(unlockAgain.response.status).toBe(200);
		applySetCookies(visitor, getSetCookies(unlockAgain.response));
		expectBioSuccess(
			await bioFetch('/api/bio/profile/secret_bio', { jar: visitor }),
		);
		expectBioSuccess(
			await bioFetch(`/api/bio/pages/${first.id}`, {
				method: 'PATCH',
				jar,
				body: { password: 'brand-new-password' },
			}),
		);
		expectBioFailure(
			await bioFetch('/api/bio/profile/secret_bio', { jar: visitor }),
			401,
			API_ERROR_CODES.PASSWORD_REQUIRED,
		);

		// The owner is never blocked by their own public gate.
		const ownerView = await bioFetch('/api/bio/profile/secret_bio', { jar });
		expect(ownerView.response.status).toBe(200);
	});

	it('rate limits repeated wrong Bio passwords', async () => {
		const { jar } = await createMemberJar('rate_bio');
		const page = await createBioPageForTest(jar, {
			title: 'Rate limited',
			username: 'rate_bio_page',
		});
		expectBioSuccess(
			await bioFetch(`/api/bio/pages/${page.id}`, {
				method: 'PATCH',
				jar,
				body: { password: 'right-password', isPublished: true },
			}),
		);
		const visitor = createJar();
		let lastStatus = 0;
		let lastCode = '';
		for (let attempt = 0; attempt < 11; attempt += 1) {
			const result = await bioFetch('/api/bio/profile/rate_bio_page/unlock', {
				method: 'POST',
				jar: visitor,
				body: { password: `wrong-${attempt}` },
			});
			lastStatus = result.response.status;
			lastCode = result.payload?.ok === false ? result.payload.error.code : '';
		}
		expect(lastStatus).toBe(429);
		expect(lastCode).toBe(API_ERROR_CODES.RATE_LIMITED);
	});
});
