/**
 * Shared SEO contract used by the Worker (sitemap/robots) and the browser
 * metadata layer. Canonical URLs always use the production HTTPS origin,
 * never the request host, so previews and local development cannot leak into
 * indexed URLs.
 */

import { APP_NAME, APP_ORIGIN } from './app';

export const SITE_ORIGIN = APP_ORIGIN;
export const SITE_NAME = APP_NAME;
export const DEFAULT_SOCIAL_IMAGE_PATH = '/og-image.png';
export const SOCIAL_IMAGE_WIDTH = 1200;
export const SOCIAL_IMAGE_HEIGHT = 630;

export type SeoLanguage = 'en' | 'th';

export function seoLanguageFromTag(tag: string | null | undefined): SeoLanguage {
	return tag?.trim().toLowerCase().split(/[-_]/)[0] === 'th' ? 'th' : 'en';
}

/**
 * Canonical path rules: leading slash, no query or fragment, no duplicate
 * slashes, and no trailing slash except for the root. Paths stay
 * case-sensitive because routes and short identifiers are case-sensitive.
 */
export function normalizeSeoPath(pathname: string): string {
	const withoutQuery = pathname.split('#', 1)[0]?.split('?', 1)[0] ?? '';
	let path = withoutQuery.trim();
	if (!path.startsWith('/')) path = `/${path}`;
	path = path.replace(/\/{2,}/g, '/');
	if (path.length > 1) path = path.replace(/\/+$/, '');
	return path.length > 0 ? path : '/';
}

export function toCanonicalUrl(pathname: string): string {
	const path = normalizeSeoPath(pathname);
	return path === '/' ? `${SITE_ORIGIN}/` : `${SITE_ORIGIN}${path}`;
}

export function toSocialImageUrl(path = DEFAULT_SOCIAL_IMAGE_PATH): string {
	return `${SITE_ORIGIN}${normalizeSeoPath(path)}`;
}

export function openGraphLocale(language: SeoLanguage): string {
	return language === 'th' ? 'th_TH' : 'en_US';
}

export function alternateOpenGraphLocale(language: SeoLanguage): string {
	return language === 'th' ? 'en_US' : 'th_TH';
}
