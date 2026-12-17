import { getDocsContent, resolveDocsLanguage } from '../../content/docs/content';
import {
	DOCS_CATEGORIES,
	DOCS_ARTICLES,
	getDocsCategory,
	type DocsCategoryId,
	type DocsLanguage,
} from '../../content/docs/manifest';
import { parseFaqMarkdown } from './faq';
import { extractDocsPlainText, extractDocsHeadings } from './markdown';

export interface DocsSearchResult {
	id: string;
	kind: 'article' | 'faq';
	articleSlug: string;
	route: string;
	title: string;
	description: string;
	categoryId: DocsCategoryId;
	categoryTitle: string;
	excerpt: string;
	score: number;
}

interface SearchDocument {
	id: string;
	kind: 'article' | 'faq';
	articleSlug: string;
	route: string;
	title: string;
	description: string;
	categoryId: DocsCategoryId;
	headings: string[];
	body: string;
	tags: string[];
}

function normalizeForSearch(value: string): string {
	return value.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

function buildDocuments(language: DocsLanguage): SearchDocument[] {
	const documents: SearchDocument[] = [];
	for (const meta of DOCS_ARTICLES) {
		const content = getDocsContent(meta.slug, language) ?? getDocsContent(meta.slug, 'en') ?? '';
		const title = meta.title[language] ?? meta.title.en;
		const description = meta.description[language] ?? meta.description.en;
		const body = extractDocsPlainText(content);
		const headings = extractDocsHeadings(content).map((heading) => heading.text);
		documents.push({
			id: `${meta.id}:article`,
			kind: 'article',
			articleSlug: meta.slug,
			route: meta.path,
			title,
			description,
			categoryId: meta.categoryId,
			headings,
			body,
			tags: [...meta.tags],
		});
		if (meta.slug === 'faq') {
			const sections = parseFaqMarkdown(content);
			for (const section of sections) {
				for (const entry of section.entries) {
					documents.push({
						id: `${meta.id}:${entry.id}`,
						kind: 'faq',
						articleSlug: meta.slug,
						route: `${meta.path}#${entry.id}`,
						title: entry.question,
						description: section.title,
						categoryId: meta.categoryId,
						headings: [section.title],
						body: extractDocsPlainText(entry.answer),
						tags: [section.title, ...meta.tags],
					});
				}
			}
		}
	}
	return documents;
}

function countOccurrences(haystack: string, needle: string): number {
	if (!needle) return 0;
	let count = 0;
	let index = 0;
	while (index < haystack.length) {
		const found = haystack.indexOf(needle, index);
		if (found < 0) break;
		count += 1;
		index = found + needle.length;
	}
	return count;
}

function buildExcerpt(document: SearchDocument, tokens: string[]): string {
	const source = document.body || document.description || '';
	const normalized = normalizeForSearch(source);
	let matchIndex = -1;
	for (const token of tokens) {
		const index = normalized.indexOf(token);
		if (index >= 0 && (matchIndex < 0 || index < matchIndex)) matchIndex = index;
	}
	if (matchIndex < 0) {
		return source.length > 150 ? `${source.slice(0, 147).trimEnd()}…` : source;
	}
	const start = Math.max(0, matchIndex - 55);
	const end = Math.min(source.length, matchIndex + 115);
	return `${start > 0 ? '…' : ''}${source.slice(start, end).trim()}${end < source.length ? '…' : ''}`;
}

export function searchDocs(
	query: string,
	languageInput: string | undefined,
	options: { limit?: number } = {},
): readonly DocsSearchResult[] {
	const language = resolveDocsLanguage(languageInput);
	const tokens = normalizeForSearch(query).split(' ').filter((token) => token.length > 0);
	if (tokens.length === 0) return [];
	const limit = options.limit ?? 20;
	const categoryOrder = new Map(DOCS_CATEGORIES.map((category) => [category.id, category.order]));
	const results: DocsSearchResult[] = [];

	for (const document of buildDocuments(language)) {
		const title = normalizeForSearch(document.title);
		const headings = normalizeForSearch(document.headings.join(' '));
		const description = normalizeForSearch(document.description);
		const tags = normalizeForSearch(document.tags.join(' '));
		const body = normalizeForSearch(document.body);
		const combined = `${title} ${headings} ${description} ${tags} ${body}`;
		if (!tokens.every((token) => combined.includes(token))) continue;

		let score = 0;
		for (const token of tokens) {
			const titleCount = countOccurrences(title, token);
			if (titleCount > 0) score += 14 + Math.min(titleCount, 3) * 2 + (title.startsWith(token) ? 4 : 0);
			const headingCount = countOccurrences(headings, token);
			if (headingCount > 0) score += 8 + Math.min(headingCount, 3);
			const descriptionCount = countOccurrences(description, token);
			if (descriptionCount > 0) score += 5;
			const tagCount = countOccurrences(tags, token);
			if (tagCount > 0) score += 4;
			const bodyCount = countOccurrences(body, token);
			if (bodyCount > 0) score += 2 + Math.min(bodyCount, 4);
		}
		if (document.kind === 'faq' && tokens.some((token) => title.includes(token))) score += 4;

		const category = getDocsCategory(document.categoryId);
		results.push({
			id: document.id,
			kind: document.kind,
			articleSlug: document.articleSlug,
			route: document.route,
			title: document.title,
			description: document.description,
			categoryId: document.categoryId,
			categoryTitle: category.title[language] ?? category.title.en,
			excerpt: buildExcerpt(document, tokens),
			score,
		});
	}

	results.sort((a, b) => {
		if (b.score !== a.score) return b.score - a.score;
		const metaA = DOCS_ARTICLES.find((article) => article.slug === a.articleSlug);
		const metaB = DOCS_ARTICLES.find((article) => article.slug === b.articleSlug);
		const orderA = (categoryOrder.get(metaA?.categoryId ?? 'start') ?? 0) * 100 + (metaA?.order ?? 0);
		const orderB = (categoryOrder.get(metaB?.categoryId ?? 'start') ?? 0) * 100 + (metaB?.order ?? 0);
		if (orderA !== orderB) return orderA - orderB;
		return a.title.localeCompare(b.title);
	});
	return results.slice(0, limit);
}
