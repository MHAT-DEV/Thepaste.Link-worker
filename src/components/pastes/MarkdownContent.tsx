import MarkdownIt, { type Token } from 'markdown-it';
import { Fragment, useMemo, type ReactNode } from 'react';
import type { PasteLanguageId } from '../../shared/pastes';
import { isPasteLanguage } from '../../lib/paste';
import { CodeView } from './CodeView';

const markdown = new MarkdownIt({
	html: false,
	linkify: true,
	breaks: true,
	typographer: false,
});

const ALLOWED_LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

export function normalizeSafeMarkdownHref(raw: string): string | null {
	const value = raw.trim();
	if (value.length === 0) return null;
	if (/[\u0000-\u001f\u007f]/.test(value)) return null;
	let parsed: URL;
	try {
		parsed = new URL(value);
	} catch {
		return null;
	}
	if (!ALLOWED_LINK_PROTOCOLS.has(parsed.protocol)) return null;
	return parsed.toString();
}

function getAttr(token: Token, name: string): string | null {
	const value = token.attrGet(name);
	if (typeof value === 'string') return value;
	if (typeof value === 'number') return String(value);
	return null;
}

function headingClass(tag: string): string {
	switch (tag) {
		case 'h1':
			return 'paste-md-h1';
		case 'h2':
			return 'paste-md-h2';
		case 'h3':
			return 'paste-md-h3';
		case 'h4':
		case 'h5':
		case 'h6':
			return 'paste-md-h4';
		default:
			return 'paste-md-h4';
	}
}

function languageFromFence(token: Token): PasteLanguageId {
	const language = (token.info ?? '').trim().split(/\s+/)[0]?.toLowerCase() ?? '';
	return isPasteLanguage(language) ? language : 'plaintext';
}

function renderSelfClosing(token: Token, key: string): ReactNode {
	switch (token.type) {
		case 'text':
			return <Fragment key={key}>{token.content}</Fragment>;
		case 'code_inline':
			return (
				<code key={key} className="paste-md-inline-code">
					{token.content}
				</code>
			);
		case 'softbreak':
			return <Fragment key={key}>{' '}</Fragment>;
		case 'hardbreak':
			return <br key={key} />;
		case 'hr':
			return <hr key={key} className="paste-md-hr" />;
		case 'code_block':
			return (
				<CodeView
					key={key}
					content={token.content.replace(/\n$/, '')}
					language="plaintext"
					lineNumbers={false}
					className="paste-md-code"
				/>
			);
		case 'fence':
			return (
				<CodeView
					key={key}
					content={token.content.replace(/\n$/, '')}
					language={languageFromFence(token)}
					lineNumbers={false}
					className="paste-md-code"
				/>
			);
		case 'image':
			return (
				<span key={key} className="paste-md-image-fallback">
					{token.content}
				</span>
			);
		case 'html_block':
		case 'html_inline':
			return <Fragment key={key}>{token.content}</Fragment>;
		default:
			if (token.children && token.children.length > 0) {
				return <Fragment key={key}>{renderInlineTokens(token.children, key)}</Fragment>;
			}
			return token.content.length > 0 ? (
				<Fragment key={key}>{token.content}</Fragment>
			) : null;
	}
}

function renderContainer(token: Token, children: ReactNode, key: string): ReactNode {
	switch (token.type) {
		case 'paragraph_open':
			return (
				<p key={key} className="paste-md-p">
					{children}
				</p>
			);
		case 'heading_open': {
			const tag = token.tag.toLowerCase();
			if (tag === 'h1') return <h1 key={key} className={headingClass(tag)}>{children}</h1>;
			if (tag === 'h2') return <h2 key={key} className={headingClass(tag)}>{children}</h2>;
			if (tag === 'h3') return <h3 key={key} className={headingClass(tag)}>{children}</h3>;
			if (tag === 'h4') return <h4 key={key} className={headingClass(tag)}>{children}</h4>;
			if (tag === 'h5') return <h5 key={key} className={headingClass(tag)}>{children}</h5>;
			return <h6 key={key} className={headingClass(tag)}>{children}</h6>;
		}
		case 'blockquote_open':
			return (
				<blockquote key={key} className="paste-md-quote">
					{children}
				</blockquote>
			);
		case 'bullet_list_open':
			return (
				<ul key={key} className="paste-md-list">
					{children}
				</ul>
			);
		case 'ordered_list_open': {
			const start = getAttr(token, 'start');
			return (
				<ol key={key} className="paste-md-list" start={start ? Number(start) : undefined}>
					{children}
				</ol>
			);
		}
		case 'list_item_open':
			return <li key={key}>{children}</li>;
		case 'table_open':
			return (
				<table key={key} className="paste-md-table">
					{children}
				</table>
			);
		case 'thead_open':
			return <thead key={key}>{children}</thead>;
		case 'tbody_open':
			return <tbody key={key}>{children}</tbody>;
		case 'tr_open':
			return <tr key={key}>{children}</tr>;
		case 'th_open':
			return <th key={key}>{children}</th>;
		case 'td_open':
			return <td key={key}>{children}</td>;
		case 'strong_open':
			return <strong key={key}>{children}</strong>;
		case 'em_open':
			return <em key={key}>{children}</em>;
		case 's_open':
			return <del key={key}>{children}</del>;
		case 'link_open': {
			const href = normalizeSafeMarkdownHref(getAttr(token, 'href') ?? '');
			if (!href) {
				return (
					<span key={key} className="paste-md-blocked-link">
						{children}
					</span>
				);
			}
			return (
				<a
					key={key}
					href={href}
					target="_blank"
					rel="noopener noreferrer nofollow"
					className="paste-md-link"
				>
					{children}
				</a>
			);
		}
		default:
			return <Fragment key={key}>{children}</Fragment>;
	}
}

function renderInlineTokens(tokens: Token[], keyPrefix: string): ReactNode[] {
	const nodes: ReactNode[] = [];
	let index = 0;
	let counter = 0;
	while (index < tokens.length) {
		const token = tokens[index];
		if (!token) {
			index += 1;
			continue;
		}
		const key = `${keyPrefix}-${counter}`;
		counter += 1;
		if (token.nesting === 1) {
			const closeType = token.type.replace('_open', '_close');
			let depth = 1;
			let cursor = index + 1;
			while (cursor < tokens.length && depth > 0) {
				const current = tokens[cursor];
				if (current?.type === token.type) depth += 1;
				if (current?.type === closeType) depth -= 1;
				cursor += 1;
			}
			const inner = renderInlineTokens(tokens.slice(index + 1, cursor - 1), key);
			nodes.push(renderContainer(token, inner, key));
			index = cursor;
			continue;
		}
		nodes.push(renderSelfClosing(token, key));
		index += 1;
	}
	return nodes;
}

function renderBlockTokens(tokens: Token[], keyPrefix: string): ReactNode[] {
	const nodes: ReactNode[] = [];
	let index = 0;
	let counter = 0;
	while (index < tokens.length) {
		const token = tokens[index];
		if (!token) {
			index += 1;
			continue;
		}
		const key = `${keyPrefix}-${counter}`;
		counter += 1;
		if (token.nesting === 1) {
			const closeType = token.type.replace('_open', '_close');
			let depth = 1;
			let cursor = index + 1;
			while (cursor < tokens.length && depth > 0) {
				const current = tokens[cursor];
				if (current?.type === token.type) depth += 1;
				if (current?.type === closeType) depth -= 1;
				cursor += 1;
			}
			const innerTokens = tokens.slice(index + 1, cursor - 1);
			let inner: ReactNode;
			if (token.type === 'inline') {
				inner = renderInlineTokens(token.children ?? [], key);
			} else {
				inner = renderBlockTokens(innerTokens, key);
			}
			nodes.push(renderContainer(token, inner, key));
			index = cursor;
			continue;
		}
		if (token.type === 'inline') {
			nodes.push(
				<Fragment key={key}>{renderInlineTokens(token.children ?? [], key)}</Fragment>,
			);
		} else {
			nodes.push(renderSelfClosing(token, key));
		}
		index += 1;
	}
	return nodes;
}

export function renderMarkdownNodes(content: string): ReactNode[] {
	const tokens = markdown.parse(content, {});
	return renderBlockTokens(tokens, 'md');
}

export function MarkdownContent({ content }: { content: string }) {
	const nodes = useMemo(() => renderMarkdownNodes(content), [content]);
	return <div className="paste-markdown">{nodes}</div>;
}
