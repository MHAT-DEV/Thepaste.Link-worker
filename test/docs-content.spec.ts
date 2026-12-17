import { describe, expect, it } from 'vitest';
import {
	DOCS_CONTENT,
	getDocsArticle,
	getDocsNeighbors,
	getRelatedDocsArticles,
	resolveDocsArticleFromSources,
	resolveDocsLanguage,
} from '../src/content/docs/content';
import {
	DOCS_ARTICLES,
	DOCS_CATEGORIES,
	getDocsArticlesForCategory,
	getDocsArticleByPath,
	getDocsArticleMeta,
	getOrderedDocsArticles,
} from '../src/content/docs/manifest';
import { parseFaqMarkdown } from '../src/lib/docs/faq';
import {
	extractDocsHeadings,
	extractDocsPlainText,
	normalizeDocsImageSrc,
	normalizeDocsLink,
	parseDocsMarkdown,
	slugifyDocsHeading,
} from '../src/lib/docs/markdown';
import { searchDocs } from '../src/lib/docs/search';

describe('documentation content architecture', () => {
	it('keeps categories, routes, metadata, and both language files in sync', () => {
		expect(DOCS_CATEGORIES.map((category) => category.id)).toEqual([
			'start',
			'guides',
			'features',
			'trust',
			'help',
		]);
		expect(new Set(DOCS_ARTICLES.map((article) => article.id)).size).toBe(DOCS_ARTICLES.length);
		expect(new Set(DOCS_ARTICLES.map((article) => article.path)).size).toBe(DOCS_ARTICLES.length);
		for (const article of DOCS_ARTICLES) {
			expect(article.path.startsWith('/docs')).toBe(true);
			expect(getDocsContentForTest('en', article.slug).trim().length).toBeGreaterThan(100);
			expect(getDocsContentForTest('th', article.slug).trim().length).toBeGreaterThan(100);
			expect(article.title.en.length).toBeGreaterThan(0);
			expect(article.title.th.length).toBeGreaterThan(0);
			expect(article.description.en.length).toBeGreaterThan(0);
			expect(article.description.th.length).toBeGreaterThan(0);
			expect(article.tags.length).toBeGreaterThan(0);
			for (const relatedId of article.related) {
				expect(getDocsArticleMeta(relatedId)).toBeDefined();
			}
		}
	});

	it('provides every required route and ordered navigation', () => {
		expect(getDocsArticleByPath('/docs/getting-started')?.id).toBe('getting-started');
		expect(getDocsArticleByPath('/docs/guides/creating-a-short-link')?.id).toBe(
			'guides/creating-a-short-link',
		);
		expect(getDocsArticleByPath('/docs/features/short-url')?.id).toBe('features/short-url');
		expect(getDocsArticleByPath('/docs/security')?.id).toBe('security');
		expect(getDocsArticleByPath('/docs/faq')?.id).toBe('faq');
		expect(getDocsArticleByPath('/docs/troubleshooting')?.id).toBe('troubleshooting');
		expect(getDocsArticleByPath('/docs/changelog')?.id).toBe('changelog');
		expect(getDocsArticleByPath('/docs/guides/missing')).toBeUndefined();

		const ordered = getOrderedDocsArticles();
		expect(ordered[0]?.id).toBe('getting-started');
		const neighbors = getDocsNeighbors('getting-started');
		expect(neighbors.previous).toBeUndefined();
		expect(neighbors.next?.id).toBe('guides/creating-a-short-link');
		const last = getDocsNeighbors('changelog');
		expect(last.next).toBeUndefined();
		expect(last.previous?.id).toBe('troubleshooting');
		expect(getRelatedDocsArticles(getDocsArticleMeta('getting-started')!).length).toBeGreaterThan(0);
		expect(getDocsArticlesForCategory('help').map((entry) => entry.id)).toEqual([
			'faq',
			'troubleshooting',
			'changelog',
		]);
	});

	it('keeps Thai and English article structures synchronized', () => {
		for (const article of DOCS_ARTICLES) {
			const en = parseDocsMarkdown(DOCS_CONTENT.en[article.slug] ?? '');
			const th = parseDocsMarkdown(DOCS_CONTENT.th[article.slug] ?? '');
			const enHeadings = en.tokens
				.filter((token) => token.type === 'heading_open')
				.map((token) => token.tag);
			const thHeadings = th.tokens
				.filter((token) => token.type === 'heading_open')
				.map((token) => token.tag);
			expect(thHeadings, `${article.slug} heading levels`).toEqual(enHeadings);
		}
		const enFaq = parseFaqMarkdown(DOCS_CONTENT.en.faq ?? '');
		const thFaq = parseFaqMarkdown(DOCS_CONTENT.th.faq ?? '');
		expect(thFaq.map((section) => section.entries.length)).toEqual(
			enFaq.map((section) => section.entries.length),
		);
	});

	it('resolves Thai/English content and falls back safely for missing translations and articles', () => {
		const en = getDocsArticle('getting-started', 'en');
		const th = getDocsArticle('getting-started', 'th');
		expect(en?.usedFallback).toBe(false);
		expect(th?.usedFallback).toBe(false);
		expect(en?.content).not.toBe(th?.content);
		expect(getDocsArticle('missing-article', 'en')).toBeUndefined();
		expect(resolveDocsLanguage('th-TH')).toBe('th');
		expect(resolveDocsLanguage('en-US')).toBe('en');
		expect(resolveDocsLanguage('fr')).toBe('en');
		expect(resolveDocsLanguage(undefined)).toBe('en');

		const meta = getDocsArticleMeta('getting-started')!;
		const fallback = resolveDocsArticleFromSources(meta, 'th', {
			en: { 'getting-started': '# English only' },
			th: {},
		});
		expect(fallback?.content).toContain('English only');
		expect(fallback?.usedFallback).toBe(true);
		expect(
			resolveDocsArticleFromSources(meta, 'th', { en: {}, th: {} }),
		).toBeUndefined();
	});
});

function getDocsContentForTest(language: 'en' | 'th', slug: string): string {
	return DOCS_CONTENT[language][slug] ?? '';
}

describe('FAQ content', () => {
	it('includes the required questions by category in both languages', () => {
		const enSections = parseFaqMarkdown(DOCS_CONTENT.en.faq ?? '');
		const thSections = parseFaqMarkdown(DOCS_CONTENT.th.faq ?? '');
		expect(enSections.length).toBeGreaterThanOrEqual(3);
		expect(enSections.flatMap((section) => section.entries)).toHaveLength(14);
		expect(thSections.flatMap((section) => section.entries)).toHaveLength(14);
		const questions = enSections.flatMap((section) => section.entries.map((entry) => entry.question));
		expect(questions).toContain('Can I use thePaste.link without registering?');
		expect(questions).toContain('What is the difference between Guest and Member?');
		expect(questions).toContain("Why can't I access the Dashboard?");
		expect(questions).toContain('How many Short URLs can I create?');
		expect(questions).toContain('How many Bio Pages can I create?');
		expect(questions).toContain('Can I transfer a Guest Bio Page to my account?');
		expect(questions).toContain('What happens when a link displays a security warning?');
		expect(questions).toContain('Why is a website marked HIGH_RISK?');
		expect(questions).toContain('Can I appeal an incorrect security classification?');
		expect(questions).toContain('Are Private Text shares publicly accessible?');
		expect(questions).toContain('How do password-protected links work?');
		expect(questions).toContain('How can I change the language or theme?');
		expect(questions).toContain('What happens when a Bio Page is unpublished?');
		expect(questions).toContain('How do I delete my content?');
		for (const section of enSections) {
			expect(section.id.startsWith('faq-category-')).toBe(true);
			for (const entry of section.entries) {
				expect(entry.id.startsWith('faq-')).toBe(true);
				expect(entry.answer.length).toBeGreaterThan(10);
			}
		}
	});
});

describe('documentation Markdown rendering primitives', () => {
	it('generates stable unique heading ids and tables of contents for English and Thai', () => {
		expect(slugifyDocsHeading('Getting Started')).toBe('getting-started');
		expect(slugifyDocsHeading('เริ่มต้นใช้งาน')).toBe('เริ่มต้นใช้งาน');
		expect(slugifyDocsHeading('!!!')).toBe('section');
		const parsed = parseDocsMarkdown(
			'## Overview\n\nText\n\n### Detail\n\n### Detail\n\n#### Deep\n\n## Overview\n',
		);
		expect(parsed.headings).toEqual([
			{ id: 'overview', text: 'Overview', level: 2 },
			{ id: 'detail', text: 'Detail', level: 3 },
			{ id: 'detail-2', text: 'Detail', level: 3 },
			{ id: 'deep', text: 'Deep', level: 4 },
			{ id: 'overview-2', text: 'Overview', level: 2 },
		]);
		expect(extractDocsHeadings('## A\n\n### B\n\n#### C').map((heading) => heading.id)).toEqual([
			'a',
			'b',
		]);
	});

	it('supports callouts, tables, lists, code blocks, images, and safe links', () => {
		const content = [
			'> [!WARNING]',
			'> Be careful with **links**.',
			'',
			'| A | B |',
			'| --- | --- |',
			'| 1 | 2 |',
			'',
			'- one',
			'- two',
			'',
			'```json',
			'{"ok":true}',
			'```',
			'',
			'![Workflow](/docs/workflow.svg)',
			'',
			'[Guide](/docs/getting-started)',
		].join('\n');
		const parsed = parseDocsMarkdown(content);
		const callout = parsed.tokens.find((token) => token.type === 'docs_callout_open');
		expect(callout?.meta).toEqual({ kind: 'warning' });
		expect(parsed.tokens.some((token) => token.type === 'table_open')).toBe(true);
		expect(parsed.tokens.some((token) => token.type === 'bullet_list_open')).toBe(true);
		expect(parsed.tokens.some((token) => token.type === 'fence' && token.info === 'json')).toBe(true);
		const hasImage = parsed.tokens.some(
			(token) => token.type === 'inline' && (token.children ?? []).some((child) => child.type === 'image'),
		);
		expect(hasImage).toBe(true);
		expect(extractDocsPlainText(content)).toContain('Be careful with links.');
		expect(extractDocsPlainText(content)).not.toContain('[!WARNING]');
	});

	it('sanitizes links and images and disables raw HTML', () => {
		expect(normalizeDocsLink('/docs/faq')).toEqual({ kind: 'internal', href: '/docs/faq' });
		expect(normalizeDocsLink('#section')).toEqual({ kind: 'internal', href: '#section' });
		expect(normalizeDocsLink('https://example.com/a b')).toBeNull();
		expect(normalizeDocsLink('https://example.com/path')).toEqual({
			kind: 'external',
			href: 'https://example.com/path',
		});
		expect(normalizeDocsLink('mailto:support@example.com')).toEqual({
			kind: 'email',
			href: 'mailto:support@example.com',
		});
		expect(normalizeDocsLink('javascript:alert(1)')).toBeNull();
		expect(normalizeDocsLink('data:text/html,<script>alert(1)</script>')).toBeNull();
		expect(normalizeDocsLink('//evil.example/path')).toBeNull();
		expect(normalizeDocsLink('/admin')).toBeNull();
		expect(normalizeDocsLink('/docs/../admin')).toBeNull();

		expect(normalizeDocsImageSrc('/docs/workflow.svg')).toBe('/docs/workflow.svg');
		expect(normalizeDocsImageSrc('https://evil.example/image.png')).toBeNull();
		expect(normalizeDocsImageSrc('data:image/svg+xml,<svg/>')).toBeNull();
		expect(normalizeDocsImageSrc('//evil.example/image.png')).toBeNull();

		const rawHtml = parseDocsMarkdown('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>');
		expect(rawHtml.tokens.some((token) => token.type === 'html_block' || token.type === 'html_inline')).toBe(
			false,
		);
		const plain = extractDocsPlainText('<script>alert(1)</script>');
		expect(plain).toContain('<script>');
	});
});

describe('local documentation search', () => {
	it('searches titles, headings, descriptions, and FAQ content with contextual excerpts', () => {
		const titleResults = searchDocs('Getting Started', 'en');
		expect(titleResults[0]?.articleSlug).toBe('getting-started');
		expect(titleResults[0]?.categoryTitle).toBe('Getting started');
		expect(titleResults[0]?.excerpt.length).toBeGreaterThan(20);

		const faqResults = searchDocs('Can I use thePaste.link without registering?', 'en');
		const faqMatch = faqResults.find((result) => result.kind === 'faq');
		expect(faqMatch?.title).toBe('Can I use thePaste.link without registering?');
		expect(faqMatch?.route).toMatch(/^\/docs\/faq#faq-/);

		const headingResults = searchDocs('countdown interstitial', 'en');
		expect(headingResults.some((result) => result.articleSlug === 'features/short-url')).toBe(true);

		const passwordResults = searchDocs('password', 'en');
		expect(passwordResults.length).toBeGreaterThan(0);
		expect(passwordResults.every((result) => result.excerpt.length > 0)).toBe(true);
	});

	it('resolves Thai queries and filters results by selected language', () => {
		const thaiResults = searchDocs('รหัสผ่าน', 'th-TH');
		expect(thaiResults.length).toBeGreaterThan(0);
		expect(thaiResults.some((result) => result.categoryTitle === 'ความปลอดภัยและความเป็นส่วนตัว' ||
			result.categoryTitle === 'เอกสารอ้างอิงลิงก์สั้น' ||
			result.categoryTitle === 'คู่มือการใช้งาน' ||
			result.categoryTitle === 'เอกสารอ้างอิงฟีเจอร์' ||
			result.categoryTitle === 'เริ่มต้นใช้งาน' ||
			result.categoryTitle === 'ช่วยเหลือและอัปเดต')).toBe(true);
		expect(searchDocs('หน้าโปรไฟล์', 'en')).toEqual([]);
		const thaiFaq = searchDocs('ใช้ thePaste.link ได้โดยไม่สมัครหรือไม่', 'th');
		expect(thaiFaq.some((result) => result.kind === 'faq')).toBe(true);
		const enFaq = searchDocs('ใช้ thePaste.link ได้โดยไม่สมัครหรือไม่', 'en');
		expect(enFaq).toEqual([]);
	});

	it('returns useful empty and no-result states', () => {
		expect(searchDocs('', 'en')).toEqual([]);
		expect(searchDocs('   ', 'th')).toEqual([]);
		expect(searchDocs('zzzxq-not-in-docs-999', 'en')).toEqual([]);
		expect(searchDocs('Bio Page', 'en', { limit: 2 }).length).toBeLessThanOrEqual(2);
	});
});
