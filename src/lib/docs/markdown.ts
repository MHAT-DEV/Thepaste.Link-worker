import MarkdownIt, { type Token } from 'markdown-it';

export const docsMarkdown = new MarkdownIt({
	html: false,
	linkify: false,
	typographer: false,
	breaks: false,
});

// Validation is enforced by the React renderer (normalizeDocsLink and
// normalizeDocsImageSrc) so unsafe links render as inert text instead of
// relying on markdown-it's built-in rejection heuristics alone.
docsMarkdown.validateLink = () => true;

export type DocsCalloutKind = 'note' | 'tip' | 'important' | 'warning' | 'caution';

export interface DocsHeading {
	id: string;
	text: string;
	level: 2 | 3 | 4 | 5 | 6;
}

export interface ParsedDocsMarkdown {
	tokens: Token[];
	headings: readonly DocsHeading[];
}

export type SafeDocsLinkKind = 'internal' | 'external' | 'email';

export interface SafeDocsLink {
	kind: SafeDocsLinkKind;
	href: string;
}

const CALLOUT_MARKER = /^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/i;

export function slugifyDocsHeading(text: string): string {
	const slug = text
		.normalize('NFKC')
		.trim()
		.toLowerCase()
		.replace(/[^\p{L}\p{M}\p{N}\s-]/gu, '')
		.replace(/[\s_]+/g, '-')
		.replace(/-+/g, '-')
		.replace(/^-|-$/g, '');
	return slug || 'section';
}

export function normalizeDocsLink(raw: string): SafeDocsLink | null {
	const value = raw.trim();
	if (!value || /[\u0000-\u001f\u007f\s"'<>`]/.test(value)) return null;
	if (value.startsWith('#')) {
		return value.length > 1 ? { kind: 'internal', href: value } : null;
	}
	if (value.startsWith('/')) {
		if (value.startsWith('//') || value.includes('\\') || value.includes('..')) return null;
		const path = value.split('#')[0];
		if (path === '/' || path === '/docs' || path.startsWith('/docs/')) {
			return { kind: 'internal', href: value };
		}
		return null;
	}
	try {
		const parsed = new URL(value);
		if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
			return { kind: 'external', href: parsed.toString() };
		}
		if (parsed.protocol === 'mailto:') {
			return { kind: 'email', href: value };
		}
	} catch {
		return null;
	}
	return null;
}

export function normalizeDocsImageSrc(raw: string): string | null {
	const value = raw.trim();
	if (!value || /[\u0000-\u001f\u007f\s"'<>`]/.test(value)) return null;
	if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\') || value.includes('..')) {
		return null;
	}
	return value;
}

function tokenAttr(token: Token, name: string): string {
	return String(token.attrGet(name) ?? '');
}

export function inlineTokenText(token: Token): string {
	if (token.type !== 'inline') return token.content;
	const children = token.children ?? [];
	let text = '';
	for (const child of children) {
		switch (child.type) {
			case 'text':
			case 'code_inline':
				text += child.content;
				break;
			case 'image':
				text += child.content;
				break;
			case 'softbreak':
				text += ' ';
				break;
			case 'hardbreak':
				text += ' ';
				break;
			default:
				break;
		}
	}
	return text.trim();
}

function rewriteCallouts(tokens: Token[]): void {
	for (let index = 0; index < tokens.length; index += 1) {
		const token = tokens[index];
		if (token.type !== 'blockquote_open') continue;
		let depth = 0;
		let closeIndex = -1;
		for (let scan = index; scan < tokens.length; scan += 1) {
			depth += tokens[scan].nesting;
			if (depth === 0) {
				closeIndex = scan;
				break;
			}
		}
		if (closeIndex < 0) continue;
		const firstInline = tokens[index + 2];
		if (
			tokens[index + 1]?.type !== 'paragraph_open' ||
			!firstInline ||
			firstInline.type !== 'inline'
		) {
			continue;
		}
		const match = CALLOUT_MARKER.exec(firstInline.content);
		if (!match) continue;
		const kind = match[1].toLowerCase() as DocsCalloutKind;
		const rest = firstInline.content.replace(CALLOUT_MARKER, '').replace(/^[ \t]+/, '');
		const parsedInline = docsMarkdown.parseInline(rest, {});
		if (parsedInline[0]) {
			firstInline.content = parsedInline[0].content;
			firstInline.children = parsedInline[0].children;
		} else {
			firstInline.content = '';
			firstInline.children = [];
		}
		token.type = 'docs_callout_open';
		token.meta = { kind };
		tokens[closeIndex].type = 'docs_callout_close';
	}
}

export function parseDocsMarkdown(content: string): ParsedDocsMarkdown {
	const tokens = docsMarkdown.parse(content, {});
	rewriteCallouts(tokens);

	const headings: DocsHeading[] = [];
	const seen = new Map<string, number>();
	for (let index = 0; index < tokens.length; index += 1) {
		const token = tokens[index];
		if (token.type !== 'heading_open') continue;
		const inline = tokens[index + 1];
		if (!inline || inline.type !== 'inline') continue;
		const text = inlineTokenText(inline);
		const base = slugifyDocsHeading(text);
		const count = (seen.get(base) ?? 0) + 1;
		seen.set(base, count);
		const id = count === 1 ? base : `${base}-${count}`;
		token.attrSet('id', id);
		const level = Number(token.tag.slice(1));
		if (level >= 2 && level <= 6) {
			headings.push({ id, text, level: level as DocsHeading['level'] });
		}
	}
	return { tokens, headings };
}

export function extractDocsHeadings(content: string): readonly DocsHeading[] {
	return parseDocsMarkdown(content).headings.filter((heading) => heading.level <= 3);
}

function appendTokenText(tokens: Token[]): string {
	let text = '';
	for (const token of tokens) {
		switch (token.type) {
			case 'inline':
				text += `${inlineTokenText(token)} `;
				break;
			case 'fence':
			case 'code_block':
				text += `${token.content} `;
				break;
			case 'heading_open':
			case 'paragraph_open':
			case 'list_item_open':
			case 'blockquote_open':
			case 'docs_callout_open':
			case 'table_open':
			case 'tr_open':
				text += ' ';
				break;
			default:
				break;
		}
	}
	return text;
}

export function extractDocsPlainText(content: string): string {
	const { tokens } = parseDocsMarkdown(content);
	return appendTokenText(tokens).replace(/\s+/g, ' ').trim();
}

export function docsTokenAttr(token: Token, name: string): string {
	return tokenAttr(token, name);
}
