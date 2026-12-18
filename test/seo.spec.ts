import { SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { DOCS_ARTICLES } from '../src/content/docs/manifest';
import { createI18nInstance } from '../src/i18n/config';
import { themePresetConfig } from '../src/lib/bio';
import {
	buildBioMetadata,
	buildHomeStructuredData,
	buildPasteMetadata,
	buildRouteMetadata,
	isPasteIndexable,
	serializeJsonLd,
} from '../src/lib/seo';
import type { PublicBioPageData } from '../src/shared/bio';
import type { PasteData } from '../src/shared/pastes';
import {
	alternateOpenGraphLocale,
	normalizeSeoPath,
	openGraphLocale,
	SITE_ORIGIN,
	toCanonicalUrl,
} from '../src/shared/seo';
import { buildSitemapEntries, renderSitemap, ROBOTS_TXT } from '../worker/routes/seo';

async function translator(language: 'en' | 'th') {
	const instance = createI18nInstance({ lng: language });
	await instance.changeLanguage(language);
	return instance.t;
}

const NOW = Date.parse('2026-12-18T00:00:00.000Z');

const PUBLIC_BIO: PublicBioPageData = {
	username: 'alice',
	title: 'Alice Studio',
	description: 'Notes, releases, and links.',
	avatarUrl: null,
	theme: themePresetConfig('minimal'),
	links: [{ title: 'Homepage', destinationUrl: 'https://example.com/', icon: 'globe' }],
};

const PUBLIC_PASTE: PasteData = {
	id: 'Abcd1234',
	title: 'Release notes',
	content: 'PRIVATE PASTE BODY MUST NEVER APPEAR IN METADATA',
	contentType: 'plain',
	syntaxLanguage: 'plaintext',
	visibility: 'public',
	createdAt: '2026-12-01T00:00:00.000Z',
	updatedAt: '2026-12-01T00:00:00.000Z',
	expiresAt: null,
	isOwner: false,
	passwordProtected: false,
};

describe('canonical URL rules', () => {
	it('normalizes query strings, fragments, duplicate and trailing slashes', () => {
		expect(normalizeSeoPath('//docs//getting-started/?lang=th#intro')).toBe(
			'/docs/getting-started',
		);
		expect(normalizeSeoPath('/')).toBe('/');
		expect(normalizeSeoPath('')).toBe('/');
		expect(toCanonicalUrl('/docs/')).toBe(`${SITE_ORIGIN}/docs`);
		expect(toCanonicalUrl('/')).toBe(`${SITE_ORIGIN}/`);
		expect(toCanonicalUrl('//u//alice//')).toBe(`${SITE_ORIGIN}/u/alice`);
	});

	it('keeps canonical hosts fixed to production HTTPS', () => {
		expect(toCanonicalUrl('/p/Abcd1234')).toBe(`${SITE_ORIGIN}/p/Abcd1234`);
		expect(toCanonicalUrl('/p/Abcd1234')).not.toContain('http://');
		expect(openGraphLocale('th')).toBe('th_TH');
		expect(openGraphLocale('en')).toBe('en_US');
		expect(alternateOpenGraphLocale('th')).toBe('en_US');
	});
});

describe('page metadata generation', () => {
	it('gives the homepage, docs index and docs articles unique Thai/English metadata', async () => {
		const tEn = await translator('en');
		const tTh = await translator('th');
		const homeEn = buildRouteMetadata('/', tEn, 'en');
		const homeTh = buildRouteMetadata('/', tTh, 'th');
		const docsEn = buildRouteMetadata('/docs', tEn, 'en');
		const docsTh = buildRouteMetadata('/docs', tTh, 'th');

		expect(homeEn).not.toBeNull();
		expect(homeTh).not.toBeNull();
		expect(docsEn).not.toBeNull();
		expect(docsTh).not.toBeNull();
		expect(homeEn?.title).not.toBe(docsEn?.title);
		expect(homeEn?.description).not.toBe(docsEn?.description);
		expect(homeTh?.title).not.toBe(homeEn?.title);
		expect(homeTh?.description).not.toBe(homeEn?.description);
		expect(homeEn?.canonical).toBe(`${SITE_ORIGIN}/`);
		expect(docsEn?.canonical).toBe(`${SITE_ORIGIN}/docs`);
		expect(homeEn?.robots).toBe('index, follow');
		expect(homeEn?.locale).toBe('en_US');
		expect(homeTh?.locale).toBe('th_TH');

		const article = DOCS_ARTICLES[0]!;
		const articleEn = buildRouteMetadata(article.path, tEn, 'en');
		const articleTh = buildRouteMetadata(article.path, tTh, 'th');
		expect(articleEn?.title).toContain(article.title.en);
		expect(articleEn?.description).toBe(article.description.en);
		expect(articleTh?.title).toContain(article.title.th);
		expect(articleTh?.description).toBe(article.description.th);
		expect(articleEn?.canonical).toBe(toCanonicalUrl(article.path));
		expect(articleEn?.openGraphType).toBe('article');
	});

	it('marks private, account, management and unknown pages noindex without a canonical', async () => {
		const t = await translator('en');
		for (const path of [
			'/login',
			'/register',
			'/dashboard',
			'/dashboard/links',
			'/links',
			'/pastes',
			'/bio/manage',
			'/feedback/mine',
			'/feedback/new',
			'/appeal/status',
			'/docs/missing-article',
			'/not-a-real-route',
		]) {
			const metadata = buildRouteMetadata(path, t, 'en');
			expect(metadata?.robots, path).toBe('noindex, nofollow');
			expect(metadata?.canonical, path).toBeNull();
		}
	});

	it('lets dynamic public pages own their metadata', async () => {
		const t = await translator('en');
		expect(buildRouteMetadata('/u/alice', t, 'en')).toBeNull();
		expect(buildRouteMetadata('/p/Abcd1234', t, 'en')).toBeNull();
	});
});

describe('public Bio metadata', () => {
	it('indexes a published public page with canonical and profile metadata', async () => {
		const t = await translator('en');
		const ready = buildBioMetadata(
			{ username: 'alice', status: 'ready', page: PUBLIC_BIO },
			t,
			'en',
		);
		expect(ready.title).toContain('Alice Studio');
		expect(ready.title).toContain('@alice');
		expect(ready.description).toBe('Notes, releases, and links.');
		expect(ready.canonical).toBe(`${SITE_ORIGIN}/u/alice`);
		expect(ready.robots).toBe('index, follow');
		expect(ready.openGraphType).toBe('profile');
		expect(ready.jsonLd).toEqual([]);
	});

	it('does not index password-gated or missing pages and never exposes their content', async () => {
		const t = await translator('en');
		const password = buildBioMetadata({ username: 'alice', status: 'password' }, t, 'en');
		const missing = buildBioMetadata({ username: 'alice', status: 'notFound' }, t, 'en');
		for (const metadata of [password, missing]) {
			expect(metadata.robots).toBe('noindex, nofollow');
			expect(metadata.canonical).toBeNull();
			expect(metadata.description).not.toContain('Notes, releases, and links.');
		}
	});

	it('localizes fallback copy but never translates user content', async () => {
		const tEn = await translator('en');
		const tTh = await translator('th');
		const emptyBio = { ...PUBLIC_BIO, title: '', description: '' };
		const en = buildBioMetadata({ username: 'alice', status: 'ready', page: emptyBio }, tEn, 'en');
		const th = buildBioMetadata({ username: 'alice', status: 'ready', page: emptyBio }, tTh, 'th');
		expect(en.title).toContain('@alice');
		expect(th.title).toContain('@alice');
		expect(en.description).not.toBe(th.description);

		const titled = buildBioMetadata({ username: 'alice', status: 'ready', page: PUBLIC_BIO }, tTh, 'th');
		expect(titled.title).toContain('Alice Studio');
		expect(titled.description).toBe('Notes, releases, and links.');
	});
});

describe('Text Sharing indexability', () => {
	it('indexes only eligible public, unprotected, unexpired content', async () => {
		const t = await translator('en');
		expect(isPasteIndexable(PUBLIC_PASTE, NOW)).toBe(true);
		const metadata = buildPasteMetadata(
			{ id: PUBLIC_PASTE.id, status: 'ready', paste: PUBLIC_PASTE },
			t,
			'en',
			NOW,
		);
		expect(metadata.robots).toBe('index, follow');
		expect(metadata.canonical).toBe(`${SITE_ORIGIN}/p/Abcd1234`);
		expect(metadata.description).not.toContain('PRIVATE PASTE BODY');
		expect(metadata.title).not.toContain('PRIVATE PASTE BODY');
	});

	it('excludes unlisted, private, password-protected and expired content', async () => {
		const t = await translator('en');
		const variants: PasteData[] = [
			{ ...PUBLIC_PASTE, visibility: 'unlisted' },
			{ ...PUBLIC_PASTE, visibility: 'private' },
			{ ...PUBLIC_PASTE, passwordProtected: true },
			{ ...PUBLIC_PASTE, expiresAt: '2026-12-17T23:59:59.000Z' },
		];
		for (const paste of variants) {
			expect(isPasteIndexable(paste, NOW), paste.visibility).toBe(false);
			const metadata = buildPasteMetadata(
				{ id: paste.id, status: 'ready', paste },
				t,
				'en',
				NOW,
			);
			expect(metadata.robots, paste.visibility).toBe('noindex, nofollow');
			expect(metadata.canonical, paste.visibility).toBeNull();
			expect(metadata.description).not.toContain('PRIVATE PASTE BODY');
		}
	});

	it('keeps future expiry indexable and excludes deleted/not-found and error states', async () => {
		const t = await translator('en');
		expect(isPasteIndexable({ ...PUBLIC_PASTE, expiresAt: '2027-01-01T00:00:00.000Z' }, NOW)).toBe(
			true,
		);
		for (const status of ['notFound', 'expired', 'password', 'error', 'loading'] as const) {
			const metadata = buildPasteMetadata({ id: PUBLIC_PASTE.id, status }, t, 'en', NOW);
			expect(metadata.robots, status).toBe('noindex, nofollow');
			expect(metadata.canonical, status).toBeNull();
		}
	});

	it('localizes descriptions while keeping the user title verbatim', async () => {
		const tEn = await translator('en');
		const tTh = await translator('th');
		const en = buildPasteMetadata({ id: PUBLIC_PASTE.id, status: 'ready', paste: PUBLIC_PASTE }, tEn, 'en', NOW);
		const th = buildPasteMetadata({ id: PUBLIC_PASTE.id, status: 'ready', paste: PUBLIC_PASTE }, tTh, 'th', NOW);
		expect(en.title).toContain('Release notes');
		expect(th.title).toContain('Release notes');
		expect(en.description).not.toBe(th.description);
	});
});

describe('structured data', () => {
	it('emits valid, accurate Organization/WebSite/SoftwareApplication JSON-LD', async () => {
		const tEn = await translator('en');
		const tTh = await translator('th');
		const graph = buildHomeStructuredData(tEn, 'en');
		expect(graph).toHaveLength(1);
		const nodes = (graph[0] as { '@graph': Array<Record<string, unknown>> })['@graph'];
		expect(nodes.map((node) => node['@type'])).toEqual([
			'Organization',
			'WebSite',
			'SoftwareApplication',
		]);
		for (const node of nodes) {
			expect(node['@id']).toMatch(/^https:\/\/thepaste\.link\/#/);
		}
		const serialized = JSON.stringify(graph);
		expect(serialized).not.toMatch(/aggregateRating|review|award|offers|price/i);
		expect(() => JSON.parse(serialized)).not.toThrow();

		const thai = buildHomeStructuredData(tTh, 'th');
		expect(JSON.stringify(thai)).not.toBe(serialized);
	});

	it('escapes script-breaking characters in serialized JSON-LD', () => {
		const serialized = serializeJsonLd({ value: '</script><script>alert(1)</script>' });
		expect(serialized).not.toContain('</script>');
		expect(JSON.parse(serialized)).toEqual({
			value: '</script><script>alert(1)</script>',
		});
	});
});

describe('sitemap generation', () => {
	it('contains only public static and documentation pages with absolute HTTPS URLs', () => {
		const entries = buildSitemapEntries();
		const allowed = new Set([
			'/',
			'/docs',
			'/feedback',
			'/appeal',
			...DOCS_ARTICLES.map((article) => article.path),
		]);
		for (const entry of entries) {
			expect(allowed.has(entry.path), entry.path).toBe(true);
		}
		expect(entries.map((entry) => entry.path)).toContain('/');
		expect(entries.map((entry) => entry.path)).toContain('/docs');
		for (const article of DOCS_ARTICLES) {
			const entry = entries.find((candidate) => candidate.path === article.path);
			expect(entry?.lastModified).toBe(article.updatedAt);
		}
	});

	it('excludes private, unlisted and redirect endpoints', () => {
		const paths = buildSitemapEntries().map((entry) => entry.path);
		for (const excluded of ['/api', '/login', '/dashboard', '/links', '/pastes', '/bio', '/p/Abcd1234', '/u/alice']) {
			expect(paths.some((path) => path === excluded || path.startsWith(`${excluded}/`))).toBe(
				false,
			);
		}
		const staticPaths = new Set(['/', '/docs', '/feedback', '/appeal']);
		expect(paths.every((path) => staticPaths.has(path) || path.startsWith('/docs/'))).toBe(true);
	});

	it('renders well-formed XML with escaped text and no fabricated lastmod', () => {
		const xml = renderSitemap();
		expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
		expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
		expect(xml.trimEnd().endsWith('</urlset>')).toBe(true);
		expect((xml.match(/<url>/g) ?? []).length).toBe((xml.match(/<\/url>/g) ?? []).length);
		expect((xml.match(/<loc>/g) ?? []).length).toBe(buildSitemapEntries().length);
		expect(xml).not.toMatch(/<loc>http:\/\//);
		expect(xml).not.toMatch(/&(?!amp;|lt;|gt;|quot;|apos;)/);
		expect((xml.match(/<lastmod>/g) ?? []).length).toBe(DOCS_ARTICLES.length);
	});
});

describe('robots.txt and SEO HTTP responses', () => {
	it('serves robots.txt with the sitemap and without blocking assets or public share pages', async () => {
		const response = await SELF.fetch(`${SITE_ORIGIN}/robots.txt`);
		expect(response.status).toBe(200);
		expect(response.headers.get('content-type')).toContain('text/plain');
		expect(response.headers.get('cache-control')).toContain('max-age');
		const text = await response.text();
		expect(text).toBe(ROBOTS_TXT);
		expect(text).toContain('User-agent: *');
		expect(text).toContain('Allow: /');
		expect(text).toContain(`Sitemap: ${SITE_ORIGIN}/sitemap.xml`);
		expect(text).toContain('Disallow: /dashboard');
		expect(text).not.toMatch(/Disallow: \/assets/);
		expect(text).not.toMatch(/Disallow: \/p\//);
		expect(text).not.toMatch(/Disallow: \/u\//);
	});

	it('serves sitemap.xml with the XML content type, caching, HEAD and 405 handling', async () => {
		const response = await SELF.fetch(`${SITE_ORIGIN}/sitemap.xml`);
		expect(response.status).toBe(200);
		expect(response.headers.get('content-type')).toContain('application/xml');
		expect(response.headers.get('cache-control')).toContain('max-age');
		expect(response.headers.get('x-content-type-options')).toBe('nosniff');
		const text = await response.text();
		expect(text).toContain(`${SITE_ORIGIN}/docs/faq`);

		const head = await SELF.fetch(`${SITE_ORIGIN}/sitemap.xml`, { method: 'HEAD' });
		expect(head.status).toBe(200);
		expect(await head.text()).toBe('');

		const post = await SELF.fetch(`${SITE_ORIGIN}/sitemap.xml`, { method: 'POST' });
		expect(post.status).toBe(405);
		expect(post.headers.get('allow')).toBe('GET, HEAD');
	});
});
