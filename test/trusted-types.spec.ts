import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { describe, expect, it, vi } from 'vitest';
import { DocsMarkdown } from '../src/components/docs/DocsMarkdown';
import { MarkdownContent } from '../src/components/pastes/MarkdownContent';
import { createI18nInstance } from '../src/i18n/config';
import { TRUSTED_TYPES_SOURCES } from './trusted-types-sources';

const UNSAFE_MARKDOWN = [
	'# Safe heading',
	'',
	'<img src=x onerror="alert(1)">',
	'',
	'<script>alert(2)</script>',
	'',
	'[bad](javascript:alert(1))',
	'',
	'[good](https://example.com/path)',
].join('\n');

function renderMarkdown(content: string): string {
	return renderToStaticMarkup(createElement(MarkdownContent, { content }));
}

describe('Trusted Types compatibility', () => {
	it('renders Markdown as escaped React text, never as injected HTML', () => {
		const html = renderMarkdown(UNSAFE_MARKDOWN);
		expect(html).toContain('Safe heading');
		expect(html).not.toContain('<img');
		expect(html).not.toContain('<script>');
		expect(html).not.toContain('href="javascript:');
		expect(html).toContain('href="https://example.com/path"');
		expect(html).toContain('&lt;img');
	});

	it('keeps docs Markdown on safe element rendering with blocked unsafe links and images', async () => {
		const i18n = createI18nInstance({ lng: 'en' });
		await i18n.changeLanguage('en');
		const html = renderToStaticMarkup(
			createElement(
				I18nextProvider,
				{ i18n },
				createElement(DocsMarkdown, {
					content: [
						'# Docs heading',
						'',
						'<script>alert(1)</script>',
						'',
						'[bad](javascript:alert(1))',
						'',
						'![bad](javascript:alert(1))',
						'',
						'[good](https://example.com/path)',
					].join('\n'),
				}),
			),
		);
		expect(html).toContain('Docs heading');
		expect(html).not.toContain('<script>');
		expect(html).not.toContain('href="javascript:');
		expect(html).not.toContain('src="javascript:');
		expect(html).toContain('docs-blocked-link');
		expect(html).toContain('docs-blocked-image');
		expect(html).toContain('href="https://example.com/path"');
	});

	it('creates only the allow-listed JSON-LD policy and rejects non-JSON-LD input', async () => {
		const createPolicy = vi.fn((_name: string, rules: { createScript?: (input: string) => string }) => ({
			createScript: rules.createScript as (input: string) => string,
		}));
		vi.stubGlobal('trustedTypes', { createPolicy });
		vi.resetModules();
		try {
			const module = await import('../src/lib/trustedTypes');
			const json = JSON.stringify({ '@context': 'https://schema.org', '@type': 'Thing' });
			expect(module.JSON_LD_POLICY_NAME).toBe('thepaste-jsonld');
			expect(module.createJsonLdScriptText(json)).toBe(json);
			expect(createPolicy).toHaveBeenCalledTimes(1);
			expect(createPolicy.mock.calls[0]?.[0]).toBe('thepaste-jsonld');
			expect(() => module.createJsonLdScriptText('"not-json-ld"')).toThrow(TypeError);
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it('uses no HTML injection sink in the renderers and editors', () => {
		for (const [name, source] of Object.entries(TRUSTED_TYPES_SOURCES)) {
			expect(source, name).not.toMatch(/\binnerHTML\b/);
			expect(source, name).not.toMatch(/dangerouslySetInnerHTML/);
			expect(source, name).not.toMatch(/insertAdjacentHTML/);
			expect(source, name).not.toMatch(/createPolicy/);
			expect(source, name).not.toMatch(/\bdocument\.write\b/);
		}
	});
});
