import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import indexHtml from '../index.html?raw';
import { handlePageMetadataRoute } from '../worker/routes/pageMeta';
import { BASE_URL, createJar } from './helpers/auth';
import { createMember, resetLinkData } from './helpers/links';
import { createPasteForTest, pasteDataFrom } from './helpers/pastes';
import { createBioPageForTest, publishBioPage } from './helpers/bio';

/**
 * The real index.html head plus the real D1 binding. Only Static Assets are
 * stubbed: the Workers test pool does not expose the ASSETS binding.
 */
const testEnv = {
	DB: env.DB,
	ASSETS: {
		fetch: async () =>
			new Response(indexHtml, {
				headers: {
					'content-type': 'text/html; charset=utf-8',
					etag: '"test"',
					'content-length': String(indexHtml.length),
				},
			}),
	},
} as unknown as Env;

async function getHtml(path: string, init: RequestInit = {}) {
	const request = new Request(`${BASE_URL}${path}`, {
		headers: { Accept: 'text/html' },
		...init,
	});
	const response = await handlePageMetadataRoute(request, testEnv, 'test-request');
	if (!response) throw new Error(`No metadata response for ${path}`);
	return { response, html: await response.text() };
}

function expectIndexable(html: string, canonicalPath: string): void {
	expect(html).toContain('<meta name="robots" content="index, follow">');
	expect(html).toContain(
		`<link rel="canonical" href="https://thepaste.link${canonicalPath}">`,
	);
	expect(html).toContain(
		`<meta property="og:url" content="https://thepaste.link${canonicalPath}">`,
	);
	expect(html).toContain('<meta name="twitter:card" content="summary_large_image">');
	expect(html).toContain('https://thepaste.link/og-image.png');
	// The static shell tags are replaced, not duplicated.
	expect(html.match(/<title>/g)).toHaveLength(1);
	expect(html.match(/property="og:title"/g)).toHaveLength(1);
}

function expectRestricted(html: string): void {
	expect(html).toContain('<meta name="robots" content="noindex, nofollow">');
	expect(html).not.toContain('rel="canonical"');
	expect(html).not.toContain('og:url');
}

describe('server-rendered social metadata', () => {
	beforeEach(async () => {
		await resetLinkData();
	});

	it('serves Open Graph and X metadata for a public paste without executing JavaScript', async () => {
		const jar = createJar();
		await createMember(jar, 'meta_member');
		const paste = pasteDataFrom(
			await createPasteForTest(jar, {
				title: 'Release notes',
				content: 'SECRET-PASTE-BODY',
				visibility: 'public',
			}),
		);

		const { response, html } = await getHtml(`/p/${paste.id}`);
		expect(response.status).toBe(200);
		expect(response.headers.get('content-type')).toContain('text/html');
		expect(response.headers.get('content-security-policy')).toContain("default-src 'self'");
		expect(response.headers.get('x-content-type-options')).toBe('nosniff');
		expect(response.headers.get('cache-control')).toBe('no-store');

		expect(html).toContain('<title>Release notes - thePaste.link</title>');
		expect(html).toContain('<meta property="og:title" content="Release notes - thePaste.link">');
		expect(html).toContain('<meta name="twitter:title" content="Release notes - thePaste.link">');
		expect(html).toContain('<meta property="og:type" content="article">');
		expectIndexable(html, `/p/${paste.id}`);

		// The shell survives and the paste body never enters the HTML.
		expect(html).toContain('<div id="root"></div>');
		expect(html).not.toContain('SECRET-PASTE-BODY');
	});

	it('never exposes private, unlisted, password-protected, or expired paste titles', async () => {
		const jar = createJar();
		await createMember(jar, 'meta_private_member');
		const variants = [
			pasteDataFrom(
				await createPasteForTest(jar, {
					title: 'PRIVATE-TITLE',
					content: 'private body',
					visibility: 'private',
				}),
			),
			pasteDataFrom(
				await createPasteForTest(jar, {
					title: 'UNLISTED-TITLE',
					content: 'unlisted body',
					visibility: 'unlisted',
				}),
			),
			pasteDataFrom(
				await createPasteForTest(jar, {
					title: 'PASSWORD-TITLE',
					content: 'password body',
					visibility: 'public',
					password: 'correct horse battery',
				}),
			),
			pasteDataFrom(
				await createPasteForTest(jar, {
					title: 'EXPIRED-TITLE',
					content: 'expired body',
					visibility: 'public',
				}),
			),
		];
		await env.DB.prepare('UPDATE pastes SET expires_at = ? WHERE id = ?')
			.bind('2020-01-01T00:00:00.000Z', variants[3]?.id)
			.run();

		for (const paste of variants) {
			const { response, html } = await getHtml(`/p/${paste.id}`);
			expect(response.status).toBe(200);
			expectRestricted(html);
			for (const secret of ['PRIVATE-TITLE', 'UNLISTED-TITLE', 'PASSWORD-TITLE', 'EXPIRED-TITLE']) {
				expect(html).not.toContain(secret);
			}
		}
	});

	it('serves public Bio metadata and hides unpublished or password-protected pages', async () => {
		const jar = createJar();
		await createMember(jar, 'meta_bio_member');
		await createBioPageForTest(jar, {
			title: 'Meta Studio',
			description: 'Public bio description',
			username: 'meta_public',
		});
		await publishBioPage(jar);

		const publicPage = await getHtml('/u/meta_public');
		expect(publicPage.response.status).toBe(200);
		expect(publicPage.html).toContain('Meta Studio (@meta_public) - thePaste.link');
		expect(publicPage.html).toContain('Public bio description');
		expect(publicPage.html).toContain('<meta property="og:type" content="profile">');
		expectIndexable(publicPage.html, '/u/meta_public');

		await createBioPageForTest(jar, {
			title: 'Draft Studio',
			username: 'meta_draft',
		});
		const draft = await getHtml('/u/meta_draft');
		expectRestricted(draft.html);
		expect(draft.html).not.toContain('Draft Studio');

		const missing = await getHtml('/u/meta_missing');
		expectRestricted(missing.html);
	});

	it('escapes hostile titles instead of injecting markup', async () => {
		const jar = createJar();
		await createMember(jar, 'meta_escape_member');
		const hostile = '</title><script>alert("meta-xss")</script>';
		const paste = pasteDataFrom(
			await createPasteForTest(jar, {
				title: hostile,
				content: 'body',
				visibility: 'public',
			}),
		);
		const { html } = await getHtml(`/p/${paste.id}`);
		expect(html).not.toContain('<script>alert("meta-xss")</script>');
		expect(html).toContain('&lt;/title&gt;&lt;script&gt;');
	});

	it('answers HEAD with headers only and leaves other SPA routes alone', async () => {
		const head = await getHtml('/p/Abcd1234', { method: 'HEAD' });
		expect(head.response.status).toBe(200);
		expect(head.html).toBe('');

		const request = new Request(`${BASE_URL}/login`, { headers: { Accept: 'text/html' } });
		expect(await handlePageMetadataRoute(request, testEnv, 'test-request')).toBeNull();
		const deeper = new Request(`${BASE_URL}/p/one/two`, { headers: { Accept: 'text/html' } });
		expect(await handlePageMetadataRoute(deeper, testEnv, 'test-request')).toBeNull();
	});
});
