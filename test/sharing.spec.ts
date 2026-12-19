import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { SharePanel } from '../src/components/share/SharePanel';
import { createI18nInstance } from '../src/i18n/config';
import {
	SHARE_PLATFORMS,
	buildShareTargets,
	buildShareUrl,
	invokeNativeShare,
	supportsNativeShare,
} from '../src/lib/share';
import {
	applyDocumentMetadata,
	buildBioMetadata,
	buildPasteMetadata,
	type SeoDocument,
	type SeoElement,
} from '../src/lib/seo';
import type { PasteData } from '../src/shared/pastes';
import type { PublicBioPageData } from '../src/shared/bio';
import { SITE_ORIGIN } from '../src/shared/seo';
import linkManagerSource from '../src/components/links/LinkManager.tsx?raw';
import pasteManagerSource from '../src/components/pastes/PasteManager.tsx?raw';
import bioEditorSource from '../src/components/bio/BioEditor.tsx?raw';
import shortenResultSource from '../src/components/links/ShortenResult.tsx?raw';
import pasteResultSource from '../src/components/pastes/PasteResult.tsx?raw';

async function render(element: ReturnType<typeof createElement>, language: 'en' | 'th' = 'en') {
	const i18n = createI18nInstance({ lng: language });
	await i18n.changeLanguage(language);
	return renderToString(
		createElement(
			I18nextProvider,
			{ i18n },
			createElement(MemoryRouter, { initialEntries: ['/'] }, element),
		),
	);
}

async function translator(language: 'en' | 'th') {
	const i18n = createI18nInstance({ lng: language });
	await i18n.changeLanguage(language);
	return i18n.t.bind(i18n);
}

const PASTE: PasteData = {
	id: 'Abcd1234',
	title: 'Release notes',
	content: 'PRIVATE PASTE BODY',
	contentType: 'plain',
	syntaxLanguage: 'plaintext',
	visibility: 'public',
	createdAt: '2026-12-17T00:00:00.000Z',
	updatedAt: '2026-12-17T00:00:00.000Z',
	expiresAt: null,
	isOwner: false,
	passwordProtected: false,
};

const BIO: PublicBioPageData = {
	username: 'alice',
	title: 'Alice Studio',
	description: 'Notes, releases, and links.',
	avatarUrl: null,
	theme: { theme: 'minimal', background: '#fbf6ea', textColor: '#13241d', accentColor: '#b3265a' },
	links: [],
};

class FakeElement implements SeoElement {
	readonly attributes = new Map<string, string>();
	textContent: string | null = null;
	removed = false;

	constructor(readonly tagName: string) {}

	setAttribute(name: string, value: string): void {
		this.attributes.set(name, value);
	}

	remove(): void {
		this.removed = true;
	}
}

class FakeDocument implements SeoDocument {
	title = '';
	readonly created: FakeElement[] = [];
	readonly head = {
		querySelector: (selector: string): SeoElement | null => {
			const match = /^(\w+)\[([\w-]+)="([^"]+)"\]$/.exec(selector);
			if (!match) return null;
			const [, tag, attribute, value] = match;
			return (
				this.created.find(
					(element) =>
						!element.removed &&
						element.tagName === tag &&
						element.attributes.get(attribute) === value,
				) ?? null
			);
		},
		querySelectorAll: (selector: string): ArrayLike<SeoElement> => {
			const match = /^(\w+)\[([\w-]+)\]$/.exec(selector);
			if (!match) return [];
			const [, tag, attribute] = match;
			return this.created.filter(
				(element) => !element.removed && element.tagName === tag && element.attributes.has(attribute),
			);
		},
		appendChild: (node: SeoElement): unknown => node,
	};

	createElement(tagName: string): FakeElement {
		const element = new FakeElement(tagName);
		this.created.push(element);
		return element;
	}

	meta(attribute: 'name' | 'property', key: string): string | null {
		const element = this.head.querySelector(`meta[${attribute}="${key}"]`) as FakeElement | null;
		return element?.attributes.get('content') ?? null;
	}
}

describe('universal sharing', () => {
	it('offers the required fallback destinations with encoded parameters', () => {
		for (const platform of ['facebook', 'x', 'line', 'whatsapp', 'telegram', 'email'] as const) {
			expect(SHARE_PLATFORMS).toContain(platform);
		}
		const url = 'https://thepaste.link/u/alice?ref=share&x=1';
		const text = 'Thai text ข้อความ & symbols';
		for (const target of buildShareTargets({ url, text })) {
			expect(target.href).not.toContain(' ');
			expect(decodeURIComponent(target.href)).toContain(url);
		}
		expect(buildShareUrl('facebook', { url, text })).toBe(
			`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
		);
		expect(buildShareUrl('email', { url, text, title: 'Title & more' })).toContain(
			`subject=${encodeURIComponent('Title & more')}`,
		);
	});

	it('uses feature detection and treats cancellation as a normal outcome', async () => {
		expect(supportsNativeShare(undefined)).toBe(false);
		expect(supportsNativeShare({})).toBe(false);
		expect(supportsNativeShare({ share: async () => undefined })).toBe(true);
		expect(
			await invokeNativeShare(
				{
					share: async () => {
						const error = new Error('cancelled');
						error.name = 'AbortError';
						throw error;
					},
				},
				{ text: 'x', url: 'https://thepaste.link' },
			),
		).toBe('cancelled');
	});

	it('renders a share trigger for every resource type', async () => {
		for (const resourceType of ['link', 'paste', 'bio'] as const) {
			const html = await render(
				createElement(SharePanel, {
					url: 'https://thepaste.link/example',
					resourceType,
					requiresPassword: false,
				}),
			);
			expect(html).toContain('aria-expanded="false"');
			expect(html).toContain('aria-controls');
		}
		const thai = await render(
			createElement(SharePanel, {
				url: 'https://thepaste.link/example',
				resourceType: 'bio',
				requiresPassword: false,
			}),
			'th',
		);
		expect(thai).toContain('แชร์หน้าโปรไฟล์นี้');
	});
});

describe('social preview metadata safety', () => {
	it('keeps Open Graph and Twitter images on the first-party asset', async () => {
		const t = await translator('en');
		const doc = new FakeDocument();
		applyDocumentMetadata(
			doc,
			buildPasteMetadata({ id: PASTE.id, status: 'ready', paste: PASTE }, t, 'en'),
		);
		expect(doc.meta('property', 'og:image')).toBe(`${SITE_ORIGIN}/og-image.png`);
		expect(doc.meta('name', 'twitter:image')).toBe(`${SITE_ORIGIN}/og-image.png`);
		expect(doc.meta('property', 'og:url')).toBe(`${SITE_ORIGIN}/p/Abcd1234`);
		expect(doc.meta('name', 'twitter:card')).toBe('summary_large_image');
	});

	it('never puts restricted content into preview tags', async () => {
		const t = await translator('en');
		for (const paste of [
			{ ...PASTE, visibility: 'private' as const },
			{ ...PASTE, visibility: 'unlisted' as const },
			{ ...PASTE, passwordProtected: true },
		]) {
			const doc = new FakeDocument();
			applyDocumentMetadata(
				doc,
				buildPasteMetadata({ id: paste.id, status: 'ready', paste }, t, 'en'),
			);
			expect(doc.meta('property', 'og:url')).toBeNull();
			expect(doc.title).not.toContain('Release notes');
			expect(doc.meta('property', 'og:title')).not.toContain('Release notes');
			expect(doc.meta('property', 'og:description')).not.toContain('PRIVATE PASTE BODY');
		}

		const lockedBio = new FakeDocument();
		applyDocumentMetadata(lockedBio, buildBioMetadata({ username: 'alice', status: 'password' }, t, 'en'));
		expect(lockedBio.meta('property', 'og:url')).toBeNull();
		expect(lockedBio.meta('property', 'og:title')).not.toContain(BIO.title);
	});

	it('sets user text through attributes, never as parsed HTML', async () => {
		const t = await translator('en');
		const hostile = { ...PASTE, title: '<img src=x onerror=alert(1)>' };
		const doc = new FakeDocument();
		applyDocumentMetadata(
			doc,
			buildPasteMetadata({ id: hostile.id, status: 'ready', paste: hostile }, t, 'en'),
		);
		expect(doc.meta('property', 'og:title')).toContain('<img src=x onerror=alert(1)>');
		expect(doc.created.every((element) => element.textContent === null)).toBe(true);
	});

	it('reuses one share component across creation results and dashboard items', () => {
		for (const source of [shortenResultSource, pasteResultSource]) {
			expect(source).toContain('<SharePanel');
		}
		for (const source of [linkManagerSource, pasteManagerSource, bioEditorSource]) {
			expect(source).toContain('<SharePanel');
			expect(source).toContain('<ItemAnalyticsPanel');
		}
	});
});
