/// <reference types="vite/client" />

import enFeedback from './en/features/feedback.md?raw';
import enAnalytics from './en/features/analytics.md?raw';
import enSharing from './en/features/sharing.md?raw';
import thFeedback from './th/features/feedback.md?raw';
import enChangelog from './en/changelog.md?raw';
import enDashboard from './en/features/dashboard-management.md?raw';
import enBio from './en/features/bio-pages.md?raw';
import enPastebin from './en/features/text-sharing.md?raw';
import enShortUrl from './en/features/short-url.md?raw';
import enFaq from './en/faq.md?raw';
import enGettingStarted from './en/getting-started.md?raw';
import enBioGuide from './en/guides/creating-a-bio-page.md?raw';
import enPasteGuide from './en/guides/creating-a-text-share.md?raw';
import enLinkGuide from './en/guides/creating-a-short-link.md?raw';
import enSecurity from './en/security.md?raw';
import enTroubleshooting from './en/troubleshooting.md?raw';
import thChangelog from './th/changelog.md?raw';
import thAnalytics from './th/features/analytics.md?raw';
import thSharing from './th/features/sharing.md?raw';
import thDashboard from './th/features/dashboard-management.md?raw';
import thBio from './th/features/bio-pages.md?raw';
import thPastebin from './th/features/text-sharing.md?raw';
import thShortUrl from './th/features/short-url.md?raw';
import thFaq from './th/faq.md?raw';
import thGettingStarted from './th/getting-started.md?raw';
import thBioGuide from './th/guides/creating-a-bio-page.md?raw';
import thPasteGuide from './th/guides/creating-a-text-share.md?raw';
import thLinkGuide from './th/guides/creating-a-short-link.md?raw';
import thSecurity from './th/security.md?raw';
import thTroubleshooting from './th/troubleshooting.md?raw';
import {
	getDocsArticleMeta,
	getOrderedDocsArticles,
	isDocsLanguage,
	type DocsArticleMeta,
	type DocsLanguage,
} from './manifest';

export type DocsContentByLanguage = Record<DocsLanguage, Readonly<Record<string, string>>>;

export const DOCS_CONTENT: DocsContentByLanguage = {
	en: {
		'getting-started': enGettingStarted,
		'guides/creating-a-short-link': enLinkGuide,
		'guides/creating-a-text-share': enPasteGuide,
		'guides/creating-a-bio-page': enBioGuide,
		'features/short-url': enShortUrl,
		'features/text-sharing': enPastebin,
		'features/bio-pages': enBio,
		'features/dashboard-management': enDashboard,
		'features/feedback': enFeedback,
		'features/sharing': enSharing,
		'features/analytics': enAnalytics,
		security: enSecurity,
		faq: enFaq,
		troubleshooting: enTroubleshooting,
		changelog: enChangelog,
	},
	th: {
		'getting-started': thGettingStarted,
		'guides/creating-a-short-link': thLinkGuide,
		'guides/creating-a-text-share': thPasteGuide,
		'guides/creating-a-bio-page': thBioGuide,
		'features/short-url': thShortUrl,
		'features/text-sharing': thPastebin,
		'features/bio-pages': thBio,
		'features/dashboard-management': thDashboard,
		'features/feedback': thFeedback,
		'features/sharing': thSharing,
		'features/analytics': thAnalytics,
		security: thSecurity,
		faq: thFaq,
		troubleshooting: thTroubleshooting,
		changelog: thChangelog,
	},
};

export interface ResolvedDocsArticle {
	meta: DocsArticleMeta;
	language: DocsLanguage;
	content: string;
	/** True when the requested language had no Markdown and English was used. */
	usedFallback: boolean;
}

export function resolveDocsLanguage(language: string | undefined): DocsLanguage {
	const normalized = (language ?? '').toLowerCase().split('-')[0];
	return isDocsLanguage(normalized) ? normalized : 'en';
}

export function getDocsContent(slug: string, language: DocsLanguage): string | undefined {
	return DOCS_CONTENT[language][slug];
}

export function getDocsArticle(slug: string, language: DocsLanguage): ResolvedDocsArticle | undefined {
	const meta = getDocsArticleMeta(slug);
	if (!meta) return undefined;
	return resolveDocsArticleFromSources(meta, language, DOCS_CONTENT);
}

export function resolveDocsArticleFromSources(
	meta: DocsArticleMeta,
	language: DocsLanguage,
	sources: DocsContentByLanguage,
): ResolvedDocsArticle | undefined {
	const localized = sources[language][meta.slug];
	if (localized !== undefined) {
		return { meta, language, content: localized, usedFallback: false };
	}
	const fallback = sources.en[meta.slug];
	if (fallback === undefined) return undefined;
	return { meta, language: 'en', content: fallback, usedFallback: language !== 'en' };
}

export function getDocsNeighbors(slug: string): {
	previous?: DocsArticleMeta;
	next?: DocsArticleMeta;
} {
	const ordered = getOrderedDocsArticles();
	const index = ordered.findIndex((article) => article.slug === slug);
	if (index < 0) return {};
	return {
		previous: index > 0 ? ordered[index - 1] : undefined,
		next: index < ordered.length - 1 ? ordered[index + 1] : undefined,
	};
}

export function getRelatedDocsArticles(meta: DocsArticleMeta): readonly DocsArticleMeta[] {
	return meta.related
		.map((id) => getDocsArticleMeta(id))
		.filter((entry): entry is DocsArticleMeta => entry !== undefined);
}
