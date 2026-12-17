import type { ValidationIssue } from '../shared/api';
import {
	PASTE_EXPIRATION_DURATIONS_MS,
	PASTE_LANGUAGE_IDS,
	PASTE_LIMITS,
	getPasteLimitBytes,
	type PasteAccountType,
	type PasteContentType,
	type PasteExpirationOption,
	type PasteLanguageId,
	type PasteVisibility,
} from '../shared/pastes';

export const PASTE_FORM_CODES = {
	REQUIRED: 'REQUIRED',
	TOO_LONG: 'TOO_LONG',
	TOO_SHORT: 'TOO_SHORT',
	UNSUPPORTED_CONTENT_TYPE: 'UNSUPPORTED_CONTENT_TYPE',
	UNSUPPORTED_VISIBILITY: 'UNSUPPORTED_VISIBILITY',
	UNSUPPORTED_LANGUAGE: 'UNSUPPORTED_LANGUAGE',
	INVALID_EXPIRATION: 'INVALID_EXPIRATION',
	MUST_BE_FUTURE: 'MUST_BE_FUTURE',
	TOO_LARGE: 'TOO_LARGE',
} as const;

export interface PasteDraft {
	title: string;
	content: string;
	contentType: PasteContentType;
	syntaxLanguage: PasteLanguageId;
	visibility: PasteVisibility;
	expiration: PasteExpirationOption;
	customExpiresAt: string;
	passwordProtected?: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function getUtf8ByteLength(value: string): number {
	return new TextEncoder().encode(value).byteLength;
}

export function resolvePasteExpiresAt(
	option: PasteExpirationOption,
	customExpiresAt: string,
	nowMs = Date.now(),
): string | null | undefined {
	if (option === 'never') return null;
	if (option === 'custom') {
		const trimmed = customExpiresAt.trim();
		if (trimmed.length === 0) return undefined;
		const parsed = Date.parse(trimmed);
		if (Number.isNaN(parsed)) return undefined;
		if (parsed <= nowMs) return undefined;
		if (parsed > nowMs + PASTE_LIMITS.customExpirationMaxDays * DAY_MS) return undefined;
		return new Date(parsed).toISOString();
	}
	const duration = PASTE_EXPIRATION_DURATIONS_MS[option];
	return new Date(nowMs + duration).toISOString();
}

export function toDateTimeLocalValue(iso: string | null): string {
	if (!iso) return '';
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return '';
	const pad = (value: number): string => String(value).padStart(2, '0');
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function inferExpirationOption(expiresAt: string | null, nowMs = Date.now()): PasteExpirationOption {
	if (expiresAt === null) return 'never';
	const expiresMs = Date.parse(expiresAt);
	if (Number.isNaN(expiresMs)) return 'never';
	const remaining = expiresMs - nowMs;
	const preset = (Object.entries(PASTE_EXPIRATION_DURATIONS_MS) as Array<[Exclude<PasteExpirationOption, 'never' | 'custom'>, number]>)
		.find(([, duration]) => Math.abs(duration - remaining) <= 60 * 1000);
	return preset ? preset[0] : 'custom';
}

export function validatePasteDraft(
	draft: PasteDraft,
	accountType: PasteAccountType,
	nowMs = Date.now(),
): ValidationIssue[] {
	const issues: ValidationIssue[] = [];
	const title = draft.title.trim();
	if (title.length > PASTE_LIMITS.titleMaxLength) {
		issues.push({
			path: 'title',
			code: PASTE_FORM_CODES.TOO_LONG,
			params: { max: PASTE_LIMITS.titleMaxLength },
		});
	}
	if (draft.content.length < PASTE_LIMITS.contentMinLength) {
		issues.push({ path: 'content', code: PASTE_FORM_CODES.REQUIRED });
	}
	const byteLength = getUtf8ByteLength(draft.content);
	const limitBytes = getPasteLimitBytes(accountType);
	if (byteLength > limitBytes) {
		issues.push({
			path: 'content',
			code: PASTE_FORM_CODES.TOO_LARGE,
			params: { limitBytes, maxBytes: limitBytes, accountType },
		});
	}
	if (draft.visibility !== 'unlisted' && accountType === 'guest') {
		issues.push({ path: 'visibility', code: PASTE_FORM_CODES.UNSUPPORTED_VISIBILITY });
	}
	const expiresAt = resolvePasteExpiresAt(draft.expiration, draft.customExpiresAt, nowMs);
	if (expiresAt === undefined) {
		issues.push({ path: 'expiresAt', code: PASTE_FORM_CODES.INVALID_EXPIRATION });
	}
	return issues;
}

export function isPasteLanguage(value: unknown): value is PasteLanguageId {
	return (
		typeof value === 'string' && (PASTE_LANGUAGE_IDS as readonly string[]).includes(value)
	);
}

const KEYWORDS: Record<PasteLanguageId, ReadonlySet<string>> = {
	plaintext: new Set(),
	markdown: new Set(),
	config: new Set(),
	log: new Set(),
	terminal: new Set(),
	other: new Set(),
	javascript: new Set([
		'as', 'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue',
		'debugger', 'default', 'delete', 'do', 'else', 'export', 'extends', 'finally',
		'for', 'from', 'function', 'if', 'import', 'in', 'instanceof', 'let', 'new',
		'of', 'return', 'static', 'super', 'switch', 'this', 'throw', 'try', 'typeof',
		'var', 'void', 'while', 'with', 'yield', 'true', 'false', 'null', 'undefined',
	]),
	typescript: new Set([
		'abstract', 'as', 'async', 'await', 'break', 'case', 'catch', 'class', 'const',
		'continue', 'declare', 'default', 'delete', 'do', 'else', 'enum', 'export',
		'extends', 'false', 'finally', 'for', 'from', 'function', 'if', 'implements',
		'import', 'in', 'infer', 'instanceof', 'interface', 'is', 'keyof', 'let',
		'namespace', 'new', 'null', 'of', 'private', 'protected', 'public', 'readonly',
		'return', 'satisfies', 'static', 'super', 'switch', 'this', 'throw', 'true',
		'try', 'type', 'typeof', 'undefined', 'unknown', 'var', 'void', 'while', 'yield',
	]),
	python: new Set([
		'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue', 'def',
		'del', 'elif', 'else', 'except', 'False', 'finally', 'for', 'from', 'global',
		'if', 'import', 'in', 'is', 'lambda', 'None', 'nonlocal', 'not', 'or', 'pass',
		'raise', 'return', 'True', 'try', 'while', 'with', 'yield',
	]),
	html: new Set(),
	css: new Set(['important', 'media', 'keyframes', 'supports', 'import']),
	json: new Set(['true', 'false', 'null']),
	bash: new Set([
		'case', 'do', 'done', 'elif', 'else', 'esac', 'fi', 'for', 'function', 'if',
		'in', 'select', 'then', 'until', 'while', 'export', 'local', 'return',
	]),
	sql: new Set([
		'SELECT', 'FROM', 'WHERE', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET',
		'DELETE', 'CREATE', 'TABLE', 'ALTER', 'DROP', 'INDEX', 'JOIN', 'LEFT',
		'RIGHT', 'INNER', 'OUTER', 'ON', 'AND', 'OR', 'NOT', 'NULL', 'AS', 'ORDER',
		'BY', 'GROUP', 'HAVING', 'LIMIT', 'OFFSET', 'PRIMARY', 'KEY', 'FOREIGN',
		'REFERENCES', 'UNIQUE', 'DEFAULT', 'CHECK', 'CONSTRAINT', 'WITH', 'UNION',
		'select', 'from', 'where', 'insert', 'into', 'values', 'update', 'set',
		'delete', 'create', 'table', 'alter', 'drop', 'index', 'join', 'left',
		'right', 'inner', 'outer', 'on', 'and', 'or', 'not', 'null', 'as', 'order',
		'by', 'group', 'having', 'limit', 'offset', 'primary', 'key', 'foreign',
		'references', 'unique', 'default', 'check', 'constraint', 'with', 'union',
	]),
	go: new Set([
		'break', 'case', 'chan', 'const', 'continue', 'default', 'defer', 'else',
		'fallthrough', 'for', 'func', 'go', 'goto', 'if', 'import', 'interface',
		'map', 'package', 'range', 'return', 'select', 'struct', 'switch', 'type',
		'var', 'true', 'false', 'nil',
	]),
	rust: new Set([
		'as', 'async', 'await', 'break', 'const', 'continue', 'crate', 'else', 'enum',
		'extern', 'false', 'fn', 'for', 'if', 'impl', 'in', 'let', 'loop', 'match',
		'mod', 'move', 'mut', 'pub', 'ref', 'return', 'self', 'Self', 'static',
		'struct', 'super', 'trait', 'true', 'type', 'unsafe', 'use', 'where', 'while',
	]),
	java: new Set([
		'abstract', 'assert', 'boolean', 'break', 'byte', 'case', 'catch', 'char',
		'class', 'const', 'continue', 'default', 'do', 'double', 'else', 'enum',
		'extends', 'final', 'finally', 'float', 'for', 'if', 'implements', 'import',
		'instanceof', 'int', 'interface', 'long', 'native', 'new', 'package',
		'private', 'protected', 'public', 'return', 'short', 'static', 'strictfp',
		'super', 'switch', 'synchronized', 'this', 'throw', 'throws', 'transient',
		'try', 'void', 'volatile', 'while', 'true', 'false', 'null',
	]),
	csharp: new Set([
		'abstract', 'as', 'async', 'await', 'base', 'bool', 'break', 'byte', 'case',
		'catch', 'char', 'class', 'const', 'continue', 'decimal', 'default',
		'delegate', 'do', 'double', 'else', 'enum', 'event', 'explicit', 'extern',
		'false', 'finally', 'fixed', 'float', 'for', 'foreach', 'get', 'if',
		'implicit', 'in', 'int', 'interface', 'internal', 'is', 'lock', 'long',
		'namespace', 'new', 'null', 'object', 'operator', 'out', 'override', 'params',
		'private', 'protected', 'public', 'readonly', 'ref', 'return', 'sealed', 'set',
		'short', 'sizeof', 'stackalloc', 'static', 'string', 'struct', 'switch', 'this',
		'throw', 'true', 'try', 'typeof', 'uint', 'ulong', 'unchecked', 'unsafe',
		'ushort', 'using', 'var', 'virtual', 'void', 'volatile', 'while',
	]),
	cpp: new Set([
		'alignas', 'auto', 'bool', 'break', 'case', 'catch', 'char', 'class', 'const',
		'constexpr', 'continue', 'default', 'delete', 'do', 'double', 'else', 'enum',
		'explicit', 'extern', 'false', 'float', 'for', 'friend', 'if', 'inline',
		'int', 'long', 'namespace', 'new', 'nullptr', 'operator', 'private',
		'protected', 'public', 'return', 'short', 'signed', 'sizeof', 'static',
		'struct', 'switch', 'template', 'this', 'throw', 'true', 'try', 'typedef',
		'typename', 'union', 'unsigned', 'using', 'virtual', 'void', 'volatile', 'while',
	]),
	ruby: new Set([
		'alias', 'and', 'begin', 'break', 'case', 'class', 'def', 'defined?', 'do',
		'else', 'elsif', 'end', 'ensure', 'false', 'for', 'if', 'in', 'module',
		'next', 'nil', 'not', 'or', 'redo', 'rescue', 'retry', 'return', 'self',
		'super', 'then', 'true', 'undef', 'unless', 'until', 'when', 'while', 'yield',
	]),
	php: new Set([
		'abstract', 'and', 'array', 'as', 'break', 'callable', 'case', 'catch',
		'class', 'clone', 'const', 'continue', 'declare', 'default', 'do', 'echo',
		'else', 'elseif', 'empty', 'enddeclare', 'endfor', 'endforeach', 'endif',
		'endswitch', 'endwhile', 'eval', 'exit', 'extends', 'final', 'finally', 'fn',
		'for', 'foreach', 'function', 'global', 'goto', 'if', 'implements', 'include',
		'include_once', 'instanceof', 'insteadof', 'interface', 'isset', 'list',
		'match', 'namespace', 'new', 'or', 'print', 'private', 'protected', 'public',
		'require', 'require_once', 'return', 'static', 'switch', 'throw', 'trait',
		'try', 'unset', 'use', 'var', 'while', 'xor', 'yield', 'true', 'false', 'null',
	]),
	yaml: new Set(['true', 'false', 'null', 'yes', 'no']),
	xml: new Set(),
};

const HASH_COMMENT_LANGUAGES = new Set<PasteLanguageId>(['python', 'bash', 'ruby', 'yaml']);
const SLASH_COMMENT_LANGUAGES = new Set<PasteLanguageId>([
	'javascript', 'typescript', 'java', 'csharp', 'cpp', 'go', 'rust', 'php',
]);
const BLOCK_COMMENT_LANGUAGES = new Set<PasteLanguageId>([
	'javascript', 'typescript', 'css', 'java', 'csharp', 'cpp', 'go', 'rust', 'php',
]);

export type HighlightTokenType =
	| 'plain'
	| 'comment'
	| 'string'
	| 'number'
	| 'keyword'
	| 'type'
	| 'function'
	| 'operator'
	| 'punctuation';

export interface HighlightToken {
	type: HighlightTokenType;
	text: string;
}

export interface HighlightLine {
	tokens: HighlightToken[];
}

function isIdentifierStart(char: string): boolean {
	return /[A-Za-z_$]/.test(char);
}

function isIdentifierPart(char: string): boolean {
	return /[A-Za-z0-9_$]/.test(char);
}

function pushToken(tokens: HighlightToken[], type: HighlightTokenType, text: string): void {
	if (text.length === 0) return;
	const last = tokens[tokens.length - 1];
	if (last && last.type === type && type === 'plain') {
		last.text += text;
		return;
	}
	tokens.push({ type, text });
}

export function highlightCode(content: string, language: PasteLanguageId): HighlightLine[] {
	if (language === 'plaintext' || language === 'markdown') {
		return content.split(/\r?\n/).map((line) => ({
			tokens: line.length > 0 ? [{ type: 'plain', text: line }] : [],
		}));
	}

	const keywords = KEYWORDS[language] ?? new Set<string>();
	const lines = content.split(/\r?\n/);
	const result: HighlightLine[] = [];
	let inBlockComment = language === 'html' || language === 'xml' ? false : false;
	let inHtmlComment = false;

	for (const line of lines) {
		const tokens: HighlightToken[] = [];
		let index = 0;
		while (index < line.length) {
			if (inHtmlComment) {
				const end = line.indexOf('-->', index);
				if (end < 0) {
					pushToken(tokens, 'comment', line.slice(index));
					index = line.length;
				} else {
					pushToken(tokens, 'comment', line.slice(index, end + 3));
					index = end + 3;
					inHtmlComment = false;
				}
				continue;
			}
			if (inBlockComment) {
				const end = line.indexOf('*/', index);
				if (end < 0) {
					pushToken(tokens, 'comment', line.slice(index));
					index = line.length;
				} else {
					pushToken(tokens, 'comment', line.slice(index, end + 2));
					index = end + 2;
					inBlockComment = false;
				}
				continue;
			}

			const char = line[index] ?? '';
			const next = line[index + 1] ?? '';

			if ((language === 'html' || language === 'xml') && line.startsWith('<!--', index)) {
				const end = line.indexOf('-->', index + 4);
				if (end < 0) {
					pushToken(tokens, 'comment', line.slice(index));
					inHtmlComment = true;
					index = line.length;
				} else {
					pushToken(tokens, 'comment', line.slice(index, end + 3));
					index = end + 3;
				}
				continue;
			}

			if (
				BLOCK_COMMENT_LANGUAGES.has(language) &&
				char === '/' &&
				next === '*'
			) {
				const end = line.indexOf('*/', index + 2);
				if (end < 0) {
					pushToken(tokens, 'comment', line.slice(index));
					inBlockComment = true;
					index = line.length;
				} else {
					pushToken(tokens, 'comment', line.slice(index, end + 2));
					index = end + 2;
				}
				continue;
			}

			if (
				SLASH_COMMENT_LANGUAGES.has(language) &&
				char === '/' &&
				next === '/'
			) {
				pushToken(tokens, 'comment', line.slice(index));
				index = line.length;
				continue;
			}

			if (language === 'sql' && char === '-' && next === '-') {
				pushToken(tokens, 'comment', line.slice(index));
				index = line.length;
				continue;
			}

			if (HASH_COMMENT_LANGUAGES.has(language) && char === '#') {
				pushToken(tokens, 'comment', line.slice(index));
				index = line.length;
				continue;
			}

			if (char === '"' || char === "'" || (char === '`' && (language === 'javascript' || language === 'typescript'))) {
				const quote = char;
				let cursor = index + 1;
				while (cursor < line.length) {
					const current = line[cursor];
					if (current === '\\') {
						cursor += 2;
						continue;
					}
					if (current === quote) {
						cursor += 1;
						break;
					}
					cursor += 1;
				}
				pushToken(tokens, 'string', line.slice(index, Math.min(cursor, line.length)));
				index = Math.min(cursor, line.length);
				continue;
			}

			if (/[0-9]/.test(char)) {
				const match = /^[0-9][0-9A-Fa-f_xob]*\.?[0-9A-Fa-f_]*/.exec(line.slice(index));
				const text = match?.[0] ?? char;
				pushToken(tokens, 'number', text);
				index += text.length;
				continue;
			}

			if (isIdentifierStart(char)) {
				let cursor = index + 1;
				while (cursor < line.length && isIdentifierPart(line[cursor] ?? '')) cursor += 1;
				const word = line.slice(index, cursor);
				const rest = line.slice(cursor).trimStart();
				if (keywords.has(word)) {
					pushToken(tokens, 'keyword', word);
				} else if (rest.startsWith('(')) {
					pushToken(tokens, 'function', word);
				} else {
					pushToken(tokens, 'plain', word);
				}
				index = cursor;
				continue;
			}

			if (/[{}[\]();,.:]/.test(char)) {
				pushToken(tokens, 'punctuation', char);
				index += 1;
				continue;
			}
			if (/[+\-*/%=<>!&|^~?]/.test(char)) {
				pushToken(tokens, 'operator', char);
				index += 1;
				continue;
			}

			pushToken(tokens, 'plain', char);
			index += 1;
		}
		result.push({ tokens });
	}
	return result;
}

/**
 * Conservative, deterministic language hints. It only returns a specific
 * language when a strong signature is present and falls back to plaintext.
 */
export function detectPasteLanguage(content: string): PasteLanguageId {
	const trimmed = content.trim();
	if (trimmed.length === 0) return 'plaintext';

	if (trimmed.startsWith('<?php')) return 'php';
	if (/^<!doctype html/i.test(trimmed) || /<(?:html|head|body|div|span|section|article|main|header|footer|template)\b/i.test(trimmed)) {
		return 'html';
	}
	if (trimmed.startsWith('<?xml') || /^<[A-Za-z_][\w:-]*(?:\s[^>]*)?>[\s\S]*<\/[A-Za-z_][\w:-]*>$/.test(trimmed)) {
		return 'xml';
	}
	if (/^[{[][\s\S]*[}\]]$/.test(trimmed)) {
		try {
			JSON.parse(trimmed);
			return 'json';
		} catch {
			// Not valid JSON; continue with other hints.
		}
	}
	if (/^#!.*\b(?:ba|z|k|da)?sh\b/m.test(trimmed)) return 'bash';
	if (/^\s*(?:def|class)\s+[A-Za-z_]\w*\s*(?:\([^)]*\))?\s*:/m.test(trimmed) || /if\s+__name__\s*==\s*['"]__main__['"]/.test(trimmed)) {
		return 'python';
	}
	if (/^\s*package\s+[A-Za-z_]\w*/m.test(trimmed) && /\bfunc\s+[A-Za-z_]\w*\s*\(/.test(trimmed)) return 'go';
	if (/\bfn\s+[A-Za-z_]\w*\s*\(/.test(trimmed) && /\b(?:let\s+mut|impl|use\s+std::)\b/.test(trimmed)) return 'rust';
	if (/\busing\s+System\s*;/.test(trimmed) || (/\bnamespace\s+[A-Za-z_][\w.]*/.test(trimmed) && /\bclass\s+[A-Za-z_]\w*/.test(trimmed))) {
		return 'csharp';
	}
	if (/^\s*(?:SELECT|INSERT\s+INTO|UPDATE|DELETE\s+FROM|CREATE\s+TABLE|ALTER\s+TABLE|WITH)\b[\s\S]*\b(?:FROM|INTO|SET|TABLE|WHERE|VALUES)\b/i.test(trimmed)) {
		return 'sql';
	}
	if (/\b(?:interface|type)\s+[A-Za-z_]\w*\s*(?:=|\{|extends)/.test(trimmed) || /:\s*(?:string|number|boolean|unknown|void)\b/.test(trimmed)) {
		return 'typescript';
	}
	if (/^\s*(?:public\s+)?class\s+[A-Za-z_]\w*/.test(trimmed) && /\b(?:public|private|protected)\s+(?:static\s+)?(?:void|int|String)\b/.test(trimmed)) {
		return 'java';
	}
	if (/#include\s*[<"]|\bstd::|\bint\s+main\s*\(/.test(trimmed)) return 'cpp';
	if (/^\s*def\s+[A-Za-z_]\w*[!?=]?(?:\s*\([^)]*\))?\s*$/m.test(trimmed) && /\bend\b/.test(trimmed)) return 'ruby';
	if (/(?:^|\n)\s*[.#]?[A-Za-z][\w-]*\s*\{[^}]*:[^}]*;?/.test(trimmed)) return 'css';
	if (/(?:^|\n)\s*[A-Za-z_][\w-]*:\s+\S/.test(trimmed) && !/[{};]/.test(trimmed)) return 'yaml';
	if (/\b(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*=|\bfunction\s+[A-Za-z_$][\w$]*\s*\(|=>|\bconsole\.\w+\s*\(/.test(trimmed)) {
		return 'javascript';
	}
	return 'plaintext';
}
