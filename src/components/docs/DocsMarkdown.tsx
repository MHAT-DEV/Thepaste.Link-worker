import { useMemo, createElement, Fragment, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { Token } from 'markdown-it';
import {
	docsTokenAttr,
	normalizeDocsImageSrc,
	normalizeDocsLink,
	parseDocsMarkdown,
	type DocsCalloutKind,
} from '../../lib/docs/markdown';
import { DocsCodeBlock } from './DocsCodeBlock';

interface MarkdownRenderContext {
	calloutLabels: Record<DocsCalloutKind, string>;
}

function findMatchingClose(tokens: Token[], startIndex: number): number {
	let depth = 1;
	for (let index = startIndex + 1; index < tokens.length; index += 1) {
		if (tokens[index].nesting === 1) depth += 1;
		if (tokens[index].nesting === -1) {
			depth -= 1;
			if (depth === 0) return index;
		}
	}
	return tokens.length - 1;
}

function renderLink(token: Token, children: ReactNode, key: string): ReactNode {
	const link = normalizeDocsLink(docsTokenAttr(token, 'href'));
	if (!link) {
		return createElement('span', { key, className: 'docs-blocked-link' }, children);
	}
	if (link.kind === 'internal') {
		return createElement(Link, { key, to: link.href, className: 'docs-link' }, children);
	}
	if (link.kind === 'email') {
		return createElement('a', { key, href: link.href, className: 'docs-link' }, children);
	}
	return createElement(
		'a',
		{
			key,
			href: link.href,
			className: 'docs-link',
			target: '_blank',
			rel: 'noopener noreferrer nofollow',
		},
		children,
	);
}

function renderContainer(token: Token, inner: ReactNode, key: string, ctx: MarkdownRenderContext): ReactNode {
	switch (token.type) {
		case 'paragraph_open':
			return createElement('p', { key, className: 'docs-p' }, inner);
		case 'heading_open': {
			const id = docsTokenAttr(token, 'id') || undefined;
			return createElement(token.tag, { key, id, className: `docs-heading docs-heading-${token.tag}` }, inner);
		}
		case 'bullet_list_open':
			return createElement('ul', { key, className: 'docs-list' }, inner);
		case 'ordered_list_open':
			return createElement('ol', { key, className: 'docs-list docs-list-ordered' }, inner);
		case 'list_item_open':
			return createElement('li', { key, className: 'docs-list-item' }, inner);
		case 'blockquote_open':
			return createElement('blockquote', { key, className: 'docs-quote' }, inner);
		case 'docs_callout_open': {
			const kind = (token.meta?.kind ?? 'note') as DocsCalloutKind;
			return createElement(
				'aside',
				{
					key,
					className: `docs-callout docs-callout-${kind}`,
					role: 'note',
					'data-callout': kind,
				},
				createElement('p', { className: 'docs-callout-title' }, ctx.calloutLabels[kind]),
				inner,
			);
		}
		case 'table_open':
			return createElement(
				'div',
				{ key, className: 'docs-table-wrap' },
				createElement('table', { className: 'docs-table' }, inner),
			);
		case 'thead_open':
			return createElement('thead', { key }, inner);
		case 'tbody_open':
			return createElement('tbody', { key }, inner);
		case 'tr_open':
			return createElement('tr', { key }, inner);
		case 'th_open':
			return createElement('th', { key, scope: 'col' }, inner);
		case 'td_open':
			return createElement('td', { key }, inner);
		case 'em_open':
			return createElement('em', { key }, inner);
		case 'strong_open':
			return createElement('strong', { key }, inner);
		case 's_open':
			return createElement('s', { key }, inner);
		case 'link_open':
			return renderLink(token, inner, key);
		default:
			return createElement(Fragment, { key }, inner);
	}
}

function renderSelfClosing(token: Token, key: string, ctx: MarkdownRenderContext): ReactNode {
	switch (token.type) {
		case 'inline':
			return createElement(
				Fragment,
				{ key },
				renderTokens(token.children ?? [], ctx, `${key}-inline`),
			);
		case 'text':
			return token.content;
		case 'code_inline':
			return createElement('code', { key, className: 'docs-inline-code' }, token.content);
		case 'softbreak':
			return ' ';
		case 'hardbreak':
			return createElement('br', { key });
		case 'hr':
			return createElement('hr', { key, className: 'docs-hr' });
		case 'fence':
		case 'code_block':
			return createElement(DocsCodeBlock, {
				key,
				code: token.content,
				languageInfo: token.info,
			});
		case 'image': {
			const src = normalizeDocsImageSrc(docsTokenAttr(token, 'src'));
			const alt = token.content || 'Documentation image';
			if (!src) {
				return createElement('span', { key, className: 'docs-blocked-image' }, alt);
			}
			return createElement(
				'figure',
				{ key, className: 'docs-figure' },
				createElement('img', {
					src,
					alt,
					loading: 'lazy',
					className: 'docs-image',
				}),
				alt ? createElement('figcaption', { className: 'docs-figcaption' }, alt) : null,
			);
		}
		case 'html_block':
		case 'html_inline':
			return createElement(Fragment, { key }, token.content);
		default:
			if (token.content) return createElement(Fragment, { key }, token.content);
			return null;
	}
}

function renderTokens(tokens: Token[], ctx: MarkdownRenderContext, prefix: string): ReactNode[] {
	const nodes: ReactNode[] = [];
	let index = 0;
	while (index < tokens.length) {
		const token = tokens[index];
		const key = `${prefix}-${index}`;
		if (token.nesting === 1) {
			const closeIndex = findMatchingClose(tokens, index);
			const innerTokens = tokens.slice(index + 1, closeIndex);
			// A markdown image on its own line still arrives inside a paragraph.
			// Rendering the figure inside a <p> is invalid HTML, so paragraphs
			// that contain images become neutral blocks instead.
			if (token.type === 'paragraph_open') {
				const hasImage = innerTokens.some(
					(inner) =>
						inner.type === 'inline' &&
						(inner.children ?? []).some((child) => child.type === 'image'),
				);
				const inner = renderTokens(innerTokens, ctx, `${key}-in`);
				nodes.push(
					createElement(hasImage ? 'div' : 'p', { key, className: 'docs-p' }, inner),
				);
				index = closeIndex + 1;
				continue;
			}
			const inner = renderTokens(innerTokens, ctx, `${key}-in`);
			nodes.push(renderContainer(token, inner, key, ctx));
			index = closeIndex + 1;
			continue;
		}
		if (token.nesting === -1) {
			index += 1;
			continue;
		}
		nodes.push(renderSelfClosing(token, key, ctx));
		index += 1;
	}
	return nodes;
}

export function DocsMarkdown({ content, className }: { content: string; className?: string }) {
	const { t } = useTranslation();
	const parsed = useMemo(() => parseDocsMarkdown(content), [content]);
	const calloutLabels: Record<DocsCalloutKind, string> = {
		note: t('docs.callouts.note'),
		tip: t('docs.callouts.tip'),
		important: t('docs.callouts.important'),
		warning: t('docs.callouts.warning'),
		caution: t('docs.callouts.caution'),
	};
	const nodes = useMemo(
		() => renderTokens(parsed.tokens, { calloutLabels }, 'docs'),
		// calloutLabels values follow the active i18n language; content tokens are memoized separately.
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[parsed.tokens, calloutLabels.note, calloutLabels.tip, calloutLabels.important, calloutLabels.warning, calloutLabels.caution],
	);
	return <div className={`docs-prose ${className ?? ''}`}>{nodes}</div>;
}
