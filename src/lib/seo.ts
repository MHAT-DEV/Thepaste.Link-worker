import type { TFunction, TOptions } from 'i18next';
import { getDocsArticleByPath } from '../content/docs/manifest';
import { createJsonLdScriptText } from './trustedTypes';
import type { PublicBioPageData } from '../shared/bio';
import type { PasteData } from '../shared/pastes';
import {
	DEFAULT_SOCIAL_IMAGE_PATH,
	SITE_NAME,
	SITE_ORIGIN,
	SOCIAL_IMAGE_HEIGHT,
	SOCIAL_IMAGE_WIDTH,
	alternateOpenGraphLocale,
	normalizeSeoPath,
	openGraphLocale,
	toCanonicalUrl,
	toSocialImageUrl,
	type SeoLanguage,
} from '../shared/seo';

export type SeoRobots = 'index, follow' | 'noindex, nofollow';
export type SeoOpenGraphType = 'website' | 'profile' | 'article';
export type JsonLdNode = Record<string, unknown>;

export interface PageMetadata {
	title: string;
	description: string;
	canonical: string | null;
	robots: SeoRobots;
	openGraphType: SeoOpenGraphType;
	imagePath: string;
	locale: string;
	alternateLocale: string;
	jsonLd: readonly JsonLdNode[];
}

type Translate = TFunction;

function translate(t: Translate, key: string, options?: TOptions): string {
	return options ? String(t(key, options)) : String(t(key));
}

function withSiteName(title: string): string {
	return title.toLowerCase().includes(SITE_NAME.toLowerCase())
		? title
		: `${title} - ${SITE_NAME}`;
}

function metadataBase(language: SeoLanguage): Pick<PageMetadata, 'imagePath' | 'locale' | 'alternateLocale' | 'jsonLd'> {
	return {
		imagePath: DEFAULT_SOCIAL_IMAGE_PATH,
		locale: openGraphLocale(language),
		alternateLocale: alternateOpenGraphLocale(language),
		jsonLd: [],
	};
}

export function buildHomeStructuredData(t: Translate, language: SeoLanguage): readonly JsonLdNode[] {
	const organizationId = `${SITE_ORIGIN}/#organization`;
	const websiteId = `${SITE_ORIGIN}/#website`;
	const applicationId = `${SITE_ORIGIN}/#software`;
	const description = translate(t, 'seo.home.description');
	const inLanguage = language === 'th' ? 'th' : 'en';
	return [
		{
			'@context': 'https://schema.org',
			'@graph': [
				{
					'@type': 'Organization',
					'@id': organizationId,
					name: SITE_NAME,
					url: `${SITE_ORIGIN}/`,
					logo: `${SITE_ORIGIN}/favicon.svg`,
				},
				{
					'@type': 'WebSite',
					'@id': websiteId,
					name: SITE_NAME,
					url: `${SITE_ORIGIN}/`,
					description,
					inLanguage,
					publisher: { '@id': organizationId },
				},
				{
					'@type': 'SoftwareApplication',
					'@id': applicationId,
					name: SITE_NAME,
					applicationCategory: 'UtilitiesApplication',
					operatingSystem: 'Web',
					url: `${SITE_ORIGIN}/`,
					description,
					inLanguage,
					publisher: { '@id': organizationId },
				},
			],
		},
	];
}

function publicPageMetadata(
	t: Translate,
	language: SeoLanguage,
	path: string,
	titleKey: string,
	descriptionKey: string,
	options: { openGraphType?: SeoOpenGraphType; jsonLd?: readonly JsonLdNode[] } = {},
): PageMetadata {
	return {
		title: translate(t, titleKey),
		description: translate(t, descriptionKey),
		canonical: toCanonicalUrl(path),
		robots: 'index, follow',
		openGraphType: options.openGraphType ?? 'website',
		...metadataBase(language),
		jsonLd: options.jsonLd ?? [],
	};
}

export function buildNoIndexMetadata(
	t: Translate,
	language: SeoLanguage,
	titleKey = 'seo.private.title',
	descriptionKey = 'seo.private.description',
): PageMetadata {
	return {
		title: translate(t, titleKey),
		description: translate(t, descriptionKey),
		canonical: null,
		robots: 'noindex, nofollow',
		openGraphType: 'website',
		...metadataBase(language),
	};
}

/**
 * Resolves metadata for public static routes and documentation articles.
 * Dynamic public content (`/u/:username`, `/p/:pasteId`) owns its metadata
 * through the page components so protected content never leaks while loading.
 */
export function buildRouteMetadata(
	pathname: string,
	t: Translate,
	language: SeoLanguage,
): PageMetadata | null {
	const path = normalizeSeoPath(pathname);

	if (/^\/p\/[^/]+$/.test(path) || /^\/u\/[^/]+$/.test(path)) {
		return null;
	}

	if (path === '/') {
		return publicPageMetadata(t, language, '/', 'seo.home.title', 'seo.home.description', {
			jsonLd: buildHomeStructuredData(t, language),
		});
	}

	if (path === '/docs') {
		return publicPageMetadata(t, language, path, 'seo.docs.title', 'seo.docs.description');
	}

	if (path.startsWith('/docs/')) {
		const article = getDocsArticleByPath(path);
		if (article) {
			return {
				title: withSiteName(article.title[language]),
				description: article.description[language],
				canonical: toCanonicalUrl(article.path),
				robots: 'index, follow',
				openGraphType: 'article',
				...metadataBase(language),
			};
		}
	}

	if (path === '/feedback') {
		return publicPageMetadata(t, language, path, 'seo.feedback.title', 'seo.feedback.description');
	}

	if (path === '/appeal') {
		return publicPageMetadata(t, language, path, 'seo.appeal.title', 'seo.appeal.description');
	}

	return buildNoIndexMetadata(t, language);
}

export interface BioMetadataInput {
	username: string;
	status: 'loading' | 'ready' | 'notFound' | 'password' | 'error';
	page?: PublicBioPageData;
}

export function buildBioMetadata(
	input: BioMetadataInput,
	t: Translate,
	language: SeoLanguage,
): PageMetadata {
	const canonicalPath = `/u/${encodeURIComponent(input.username)}`;

	if (input.status === 'ready' && input.page) {
		const titleText = input.page.title.trim().length > 0 ? input.page.title.trim() : `@${input.page.username}`;
		const description =
			input.page.description.trim().length > 0
				? input.page.description.trim()
				: translate(t, 'bio.public.metaFallback', { username: input.page.username });
		return {
			title: `${titleText} (@${input.page.username}) - ${SITE_NAME}`,
			description,
			canonical: toCanonicalUrl(canonicalPath),
			robots: 'index, follow',
			openGraphType: 'profile',
			...metadataBase(language),
		};
	}

	const fallback =
		input.status === 'notFound'
			? buildNoIndexMetadata(t, language, 'bio.public.notFoundTitle', 'bio.public.notFoundBody')
			: input.status === 'password'
				? buildNoIndexMetadata(t, language, 'passwordGate.bioTitle', 'passwordGate.bioBody')
				: input.status === 'loading'
					? buildNoIndexMetadata(t, language, 'bio.public.loading', 'bio.public.loading')
					: buildNoIndexMetadata(t, language, 'bio.public.errorTitle', 'bio.public.errorTitle');
	return {
		...fallback,
		title: withSiteName(`@${input.username} - ${fallback.title}`),
	};
}

export function isPasteIndexable(paste: PasteData, nowMs = Date.now()): boolean {
	if (paste.visibility !== 'public' || paste.passwordProtected) return false;
	if (paste.expiresAt === null) return true;
	const expiresAtMs = Date.parse(paste.expiresAt);
	return !Number.isNaN(expiresAtMs) && expiresAtMs > nowMs;
}

export interface PasteMetadataInput {
	id: string;
	status: 'loading' | 'ready' | 'notFound' | 'expired' | 'password' | 'error';
	paste?: PasteData;
}

export function buildPasteMetadata(
	input: PasteMetadataInput,
	t: Translate,
	language: SeoLanguage,
	nowMs = Date.now(),
): PageMetadata {
	const canonicalPath = `/p/${encodeURIComponent(input.id)}`;

	if (input.status === 'ready' && input.paste && isPasteIndexable(input.paste, nowMs)) {
		const title = input.paste.title.trim().length > 0
			? input.paste.title.trim()
			: translate(t, 'pastes.viewer.untitled');
		return {
			title: withSiteName(title),
			description: translate(t, 'pastes.viewer.metaDescription', { title }),
			canonical: toCanonicalUrl(canonicalPath),
			robots: 'index, follow',
			openGraphType: 'article',
			...metadataBase(language),
		};
	}

	if (input.status === 'ready') {
		return buildNoIndexMetadata(t, language, 'seo.paste.restrictedTitle', 'seo.paste.restrictedDescription');
	}
	if (input.status === 'loading') {
		return buildNoIndexMetadata(t, language, 'pastes.viewer.loadingTitle', 'pastes.viewer.loading');
	}
	if (input.status === 'notFound') {
		return buildNoIndexMetadata(t, language, 'pastes.viewer.notFoundTitle', 'pastes.viewer.notFoundBody');
	}
	if (input.status === 'expired') {
		return buildNoIndexMetadata(t, language, 'pastes.viewer.expiredTitle', 'pastes.viewer.expiredBody');
	}
	if (input.status === 'password') {
		return buildNoIndexMetadata(t, language, 'passwordGate.pasteTitle', 'passwordGate.pasteBody');
	}
	return buildNoIndexMetadata(t, language, 'pastes.viewer.errorTitle', 'pastes.viewer.errorTitle');
}

/**
 * The metadata layer only needs a tiny slice of the DOM. Keeping the contract
 * minimal lets Worker-side tests import this module without a DOM library,
 * matching the existing browser-document pattern in the public pages.
 */
export interface SeoElement {
	setAttribute(name: string, value: string): void;
	remove(): void;
}

interface SeoCreatedElement extends SeoElement {
	textContent: string | null;
}

interface SeoHead {
	querySelector(selector: string): SeoElement | null;
	querySelectorAll(selector: string): ArrayLike<SeoElement>;
	appendChild(node: SeoElement): unknown;
}

export interface SeoDocument {
	title: string;
	head: SeoHead;
	createElement(tagName: string): SeoCreatedElement;
}

export function browserSeoDocument(): SeoDocument | null {
	return (globalThis as { document?: SeoDocument }).document ?? null;
}

function setMeta(doc: SeoDocument, attribute: 'name' | 'property', key: string, content: string): void {
	const selector = `meta[${attribute}="${key}"]`;
	let element = doc.head.querySelector(selector);
	if (!element) {
		element = doc.createElement('meta');
		element.setAttribute(attribute, key);
		element.setAttribute('data-seo-managed', 'true');
		doc.head.appendChild(element);
	}
	element.setAttribute('content', content);
}

function removeMeta(doc: SeoDocument, attribute: 'name' | 'property', key: string): void {
	doc.head.querySelector(`meta[${attribute}="${key}"]`)?.remove();
}

function setOptionalMeta(
	doc: SeoDocument,
	attribute: 'name' | 'property',
	key: string,
	content: string | null,
): void {
	if (content === null) {
		removeMeta(doc, attribute, key);
		return;
	}
	setMeta(doc, attribute, key, content);
}

export function serializeJsonLd(value: JsonLdNode): string {
	return JSON.stringify(value)
		.replace(/</g, '\\u003c')
		.replace(/\u2028/g, '\\u2028')
		.replace(/\u2029/g, '\\u2029');
}

/** Applies one metadata object to the live document, replacing prior SEO tags. */
export function applyDocumentMetadata(doc: SeoDocument, metadata: PageMetadata): void {
	doc.title = metadata.title;

	setMeta(doc, 'name', 'description', metadata.description);
	setMeta(doc, 'name', 'robots', metadata.robots);

	setMeta(doc, 'property', 'og:site_name', SITE_NAME);
	setMeta(doc, 'property', 'og:type', metadata.openGraphType);
	setMeta(doc, 'property', 'og:title', metadata.title);
	setMeta(doc, 'property', 'og:description', metadata.description);
	setMeta(doc, 'property', 'og:locale', metadata.locale);
	setMeta(doc, 'property', 'og:locale:alternate', metadata.alternateLocale);
	setOptionalMeta(doc, 'property', 'og:url', metadata.canonical);

	const imageUrl = toSocialImageUrl(metadata.imagePath);
	setMeta(doc, 'property', 'og:image', imageUrl);
	setMeta(doc, 'property', 'og:image:secure_url', imageUrl);
	setMeta(doc, 'property', 'og:image:type', 'image/png');
	setMeta(doc, 'property', 'og:image:width', String(SOCIAL_IMAGE_WIDTH));
	setMeta(doc, 'property', 'og:image:height', String(SOCIAL_IMAGE_HEIGHT));
	setMeta(doc, 'property', 'og:image:alt', metadata.title);

	setMeta(doc, 'name', 'twitter:card', 'summary_large_image');
	setMeta(doc, 'name', 'twitter:title', metadata.title);
	setMeta(doc, 'name', 'twitter:description', metadata.description);
	setMeta(doc, 'name', 'twitter:image', imageUrl);
	setMeta(doc, 'name', 'twitter:image:alt', metadata.title);

	let canonical = doc.head.querySelector('link[rel="canonical"]');
	if (metadata.canonical === null) {
		canonical?.remove();
	} else {
		if (!canonical) {
			canonical = doc.createElement('link');
			canonical.setAttribute('rel', 'canonical');
			canonical.setAttribute('data-seo-managed', 'true');
			doc.head.appendChild(canonical);
		}
		canonical.setAttribute('href', metadata.canonical);
	}

	for (const script of Array.from(doc.head.querySelectorAll('script[data-seo-jsonld]'))) {
		script.remove();
	}
	for (const node of metadata.jsonLd) {
		const script = doc.createElement('script');
		script.setAttribute('type', 'application/ld+json');
		script.setAttribute('data-seo-jsonld', 'true');
		script.textContent = createJsonLdScriptText(serializeJsonLd(node));
		doc.head.appendChild(script);
	}
}
