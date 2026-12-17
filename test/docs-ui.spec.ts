import { createElement, type ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { DocsMarkdown } from '../src/components/docs/DocsMarkdown';
import { SiteFooter } from '../src/components/SiteFooter';
import { SiteHeader } from '../src/components/SiteHeader';
import { createI18nInstance } from '../src/i18n/config';
import { AuthContext, type AuthContextValue } from '../src/lib/auth';
import { DocsArticleRoute, DocsNotFoundPage } from '../src/pages/docs/DocsArticlePage';
import { DocsHomePage } from '../src/pages/docs/DocsHomePage';

async function renderAt(
	element: ReactNode,
	options: { language?: 'en' | 'th'; path?: string; withRoutes?: boolean } = {},
): Promise<string> {
	const language = options.language ?? 'en';
	const instance = createI18nInstance({ lng: language });
	await instance.changeLanguage(language);
	let tree: ReactNode = element;
	if (options.withRoutes) {
		tree = createElement(
			Routes,
			null,
			createElement(Route, { path: '/docs/guides/:slug', element }),
			createElement(Route, { path: '/docs/features/:slug', element }),
			createElement(Route, { path: '/docs/security', element }),
			createElement(Route, { path: '/docs/faq', element }),
			createElement(Route, { path: '/docs/getting-started', element }),
			createElement(Route, { path: '/docs/troubleshooting', element }),
			createElement(Route, { path: '/docs/changelog', element }),
		);
	}
	return renderToString(
		createElement(
			I18nextProvider,
			{ i18n: instance },
			createElement(MemoryRouter, { initialEntries: [options.path ?? '/docs'] }, tree),
		),
	);
}

function guestAuth(): AuthContextValue {
	return {
		status: 'guest',
		user: null,
		expiresAt: null,
		errorCode: null,
		retry: () => undefined,
		signIn: async () => {
			throw new Error('not used');
		},
		signUp: async () => {
			throw new Error('not used');
		},
		signOut: async () => undefined,
		changePassword: async () => {
			throw new Error('not used');
		},
	};
}

describe('documentation centre UI', () => {
	it('renders the documentation home in English and Thai with navigation and search', async () => {
		const english = await renderAt(createElement(DocsHomePage), { language: 'en' });
		expect(english).toContain('Documentation Centre');
		expect(english).toContain('Search documentation');
		expect(english).toContain('role="combobox"');
		expect(english).toContain('aria-controls');
		expect(english).toContain('href="/docs/getting-started"');
		expect(english).toContain('href="/docs/features/short-url"');
		expect(english).toContain('href="/docs/faq"');
		expect(english).toContain('Documentation navigation');
		expect(english).toContain('aria-expanded="true"');
		expect(english).toContain('Browse by category');

		const thai = await renderAt(createElement(DocsHomePage), { language: 'th' });
		expect(thai).toContain('ศูนย์เอกสาร');
		expect(thai).toContain('ค้นหาเอกสาร');
		expect(thai).toContain('เริ่มต้นใช้งาน');
		expect(thai).toContain('aria-label="การนำทางเอกสาร"');
		expect(thai).not.toContain('Documentation Centre');
	});

	it('renders article layout, TOC, breadcrumbs, callouts, code copy, feedback, and article navigation', async () => {
		const html = await renderAt(
			createElement(DocsArticleRoute, { fixedSlug: 'security' }),
			{ language: 'en', path: '/docs/security', withRoutes: true },
		);
		expect(html).toContain('<h1 class="docs-article-title">Security &amp; Privacy</h1>');
		expect(html).toContain('aria-label="Breadcrumb"');
		expect(html).toContain('href="/docs"');
		expect(html).toContain('aria-label="On this page"');
		expect(html).toContain('href="#threat-classifications"');
		expect(html).toContain('data-callout="warning"');
		expect(html).toContain('role="note"');
		expect(html).toContain('Copy code');
		expect(html).toContain('thepaste-verify=');
		expect(html).toContain('Was this article helpful?');
		expect(html).toContain('aria-pressed="false"');
		expect(html).toContain('aria-label="Previous and next article"');
		expect(html).toContain('href="/docs/features/dashboard-management"');
		expect(html).toContain('Related articles');
		expect(html).toContain('Updated Dec 17, 2026');
	});

	it('renders Thai article content with Thai heading anchors and linked elements', async () => {
		const html = await renderAt(
			createElement(DocsArticleRoute, { fixedSlug: 'getting-started' }),
			{ language: 'th', path: '/docs/getting-started', withRoutes: true },
		);
		expect(html).toContain('เริ่มต้นใช้งาน');
		expect(html).toContain('href="#ภาพรวม"');
		expect(html).toContain('id="ภาพรวม"');
		expect(html).toContain('src="/docs/workflow.svg"');
		expect(html).toContain('<table class="docs-table">');
		expect(html).toContain('มีประโยชน์หรือไม่');
		expect(html).toContain('aria-label="เส้นทางนำทาง"');
	});

	it('renders the searchable FAQ centre with all 14 question entries', async () => {
		const english = await renderAt(
			createElement(DocsArticleRoute, { fixedSlug: 'faq' }),
			{ language: 'en', path: '/docs/faq', withRoutes: true },
		);
		expect(english).toContain('Frequently Asked Questions');
		expect((english.match(/class="docs-faq-item/g) ?? []).length).toBe(14);
		expect(english).toContain('id="faq-can-i-use-thepastelink-without-registering"');
		expect(english).toContain('Search documentation');
		expect(english).toContain('Getting started');
		const thai = await renderAt(
			createElement(DocsArticleRoute, { fixedSlug: 'faq' }),
			{ language: 'th', path: '/docs/faq', withRoutes: true },
		);
		expect(thai).toContain('คำถามที่พบบ่อย');
		expect((thai.match(/class="docs-faq-item/g) ?? []).length).toBe(14);
		expect(thai).toContain('ใช้ thePaste.link ได้โดยไม่สมัครหรือไม่?');
	});

	it('renders missing article and catch-all not-found states with a route back', async () => {
		const missingRoute = await renderAt(
			createElement(DocsArticleRoute, { section: 'guides' }),
			{ language: 'en', path: '/docs/guides/does-not-exist', withRoutes: true },
		);
		expect(missingRoute).toContain('We could not find that article');
		expect(missingRoute).toContain('href="/docs"');
		const missingCatchAll = await renderAt(createElement(DocsNotFoundPage), {
			language: 'en',
			path: '/docs/unknown/nested/path',
		});
		expect(missingCatchAll).toContain('We could not find that article');
		const translated = await renderAt(
			createElement(DocsArticleRoute, { section: 'features' }),
			{ language: 'th', path: '/docs/features/unknown', withRoutes: true },
		);
		expect(translated).toContain('ไม่พบบทความที่คุณต้องการ');
	});

	it('exposes accessible mobile navigation and collapsible sidebar categories', async () => {
		const html = await renderAt(
			createElement(DocsArticleRoute, { fixedSlug: 'security' }),
			{ language: 'en', path: '/docs/security', withRoutes: true },
		);
		expect(html).toContain('aria-controls="docs-mobile-navigation"');
		expect(html).toContain('aria-expanded="false"');
		expect(html).toContain('id="docs-mobile-navigation"');
		expect(html).toContain('class="hidden min-w-0 lg:block"');
		expect(html).toContain('aria-current="page"');
		expect(html).toContain('docs-mobile-toc');
	});

	it('adds documentation links to the main navigation and footer', async () => {
		const instance = createI18nInstance({ lng: 'en' });
		await instance.changeLanguage('en');
		const header = renderToString(
			createElement(
				I18nextProvider,
				{ i18n: instance },
				createElement(
					MemoryRouter,
					{ initialEntries: ['/'] },
					createElement(AuthContext.Provider, { value: guestAuth() }, createElement(SiteHeader)),
				),
			),
		);
		expect(header).toContain('href="/docs"');
		expect(header).toContain('Documentation');
		const footer = await renderAt(createElement(SiteFooter), { language: 'en', path: '/' });
		expect(footer).toContain('href="/docs"');
		expect(footer).toContain('href="/docs/faq"');
		expect(footer).toContain('Documentation');
	});
});

describe('documentation Markdown rendering safety', () => {
	it('escapes raw HTML, blocks unsafe URLs, and attributes safe internal/external links', async () => {
		const content = [
			'<script>alert(1)</script>',
			'[unsafe](javascript:alert(1))',
			'[safe](https://example.com/path)',
			'[internal](/docs/faq)',
			'![safe image](/docs/workflow.svg)',
			'![bad image](javascript:alert(1))',
			'',
			'> [!TIP]',
			'> Keep this tip.',
			'',
			'```js',
			'const answer = 42;',
			'```',
		].join('\n');
		const html = await renderAt(createElement(DocsMarkdown, { content }), {
			language: 'en',
			path: '/docs',
		});
		expect(html).not.toContain('<script');
		expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
		expect(html).not.toMatch(/href="javascript:/i);
		expect(html).not.toContain('src="javascript:');
		expect(html).toContain('href="https://example.com/path"');
		expect(html).toContain('target="_blank"');
		expect(html).toContain('rel="noopener noreferrer nofollow"');
		expect(html).toContain('href="/docs/faq"');
		expect(html).toContain('src="/docs/workflow.svg"');
		expect(html).toContain('docs-callout-tip');
		expect(html).toContain('data-callout="tip"');
		expect(html).toContain('Tip');
		expect(html).toContain('Copy code');
		expect(html).toContain('data-language="javascript"');
		expect(html).toContain('answer');
		expect(html).toContain('42');
		expect(html).toContain('docs-blocked-link');
		expect(html).not.toContain('<img src="javascript:');
		expect(html).not.toContain('<img src=x');
	});
});
