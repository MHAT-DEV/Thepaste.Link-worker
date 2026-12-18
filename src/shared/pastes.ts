/**
 * Shared Text Sharing contract used by the Worker and the browser client.
 * Limits, content types, languages, visibilities, expiration presets, and
 * response shapes live here so validation, storage, and UI cannot drift apart.
 */

import { APP_ORIGIN } from './app';
import { scaleMemberLimit, type MemberTier } from './membership';

export const PASTE_CONTENT_TYPES = ['plain', 'code', 'markdown'] as const;
export type PasteContentType = (typeof PASTE_CONTENT_TYPES)[number];

export const PASTE_VISIBILITIES = ['public', 'unlisted', 'private'] as const;
export type PasteVisibility = (typeof PASTE_VISIBILITIES)[number];

export const PASTE_EXPIRATION_OPTIONS = [
	'never',
	'10m',
	'1h',
	'1d',
	'7d',
	'30d',
	'custom',
] as const;
export type PasteExpirationOption = (typeof PASTE_EXPIRATION_OPTIONS)[number];

export const PASTE_EXPIRATION_DURATIONS_MS = {
	'10m': 10 * 60 * 1000,
	'1h': 60 * 60 * 1000,
	'1d': 24 * 60 * 60 * 1000,
	'7d': 7 * 24 * 60 * 60 * 1000,
	'30d': 30 * 24 * 60 * 60 * 1000,
} as const;

export const PASTE_LANGUAGE_IDS = [
	'plaintext',
	'javascript',
	'typescript',
	'python',
	'html',
	'css',
	'json',
	'bash',
	'sql',
	'markdown',
	'go',
	'rust',
	'java',
	'csharp',
	'cpp',
	'ruby',
	'php',
	'yaml',
	'xml',
	'config',
	'log',
	'terminal',
	'other',
] as const;
export type PasteLanguageId = (typeof PASTE_LANGUAGE_IDS)[number];

export const TEXT_SHARING_FORMATS = [
	'plain',
	'formatted',
	'code',
	'config',
	'json',
	'xml',
	'yaml',
	'markdown',
	'log',
	'terminal',
	'sql',
	'other',
] as const;
export type TextSharingFormat = (typeof TEXT_SHARING_FORMATS)[number];

export function isTextSharingFormat(value: unknown): value is TextSharingFormat {
	return typeof value === 'string' && (TEXT_SHARING_FORMATS as readonly string[]).includes(value);
}

/**
 * Maps the unified Text Sharing format selector onto the existing stored
 * contentType/syntaxLanguage pair, preserving compatibility with existing
 * records and APIs.
 */
export function resolveTextSharingFormat(
	contentType: PasteContentType,
	syntaxLanguage: PasteLanguageId,
): TextSharingFormat {
	if (contentType === 'plain') return 'plain';
	if (contentType === 'markdown') return 'markdown';
	if (syntaxLanguage === 'config') return 'config';
	if (syntaxLanguage === 'json') return 'json';
	if (syntaxLanguage === 'xml') return 'xml';
	if (syntaxLanguage === 'yaml') return 'yaml';
	if (syntaxLanguage === 'sql') return 'sql';
	if (syntaxLanguage === 'log') return 'log';
	if (syntaxLanguage === 'terminal') return 'terminal';
	if (syntaxLanguage === 'other') return 'other';
	return 'code';
}

export function applyTextSharingFormat(
	format: TextSharingFormat,
	codeLanguage: PasteLanguageId,
): { contentType: PasteContentType; syntaxLanguage: PasteLanguageId } {
	switch (format) {
		case 'plain':
			return { contentType: 'plain', syntaxLanguage: 'plaintext' };
		case 'formatted':
		case 'markdown':
			return { contentType: 'markdown', syntaxLanguage: 'markdown' };
		case 'config':
			return { contentType: 'code', syntaxLanguage: 'config' };
		case 'json':
			return { contentType: 'code', syntaxLanguage: 'json' };
		case 'xml':
			return { contentType: 'code', syntaxLanguage: 'xml' };
		case 'yaml':
			return { contentType: 'code', syntaxLanguage: 'yaml' };
		case 'log':
			return { contentType: 'code', syntaxLanguage: 'log' };
		case 'terminal':
			return { contentType: 'code', syntaxLanguage: 'terminal' };
		case 'sql':
			return { contentType: 'code', syntaxLanguage: 'sql' };
		case 'other':
			return { contentType: 'code', syntaxLanguage: 'other' };
		case 'code':
			return {
				contentType: 'code',
				syntaxLanguage: codeLanguage === 'plaintext' ? 'javascript' : codeLanguage,
			};
	}
}

export const PASTE_LIMITS = {
	guestBytes: 32 * 1024,
	memberBytes: 256 * 1024,
	titleMaxLength: 120,
	contentMinLength: 1,
	customExpirationMaxDays: 365,
	listLimit: 200,
	searchMaxLength: 100,
	idLength: 10,
	idMinLength: 8,
	idMaxLength: 64,
} as const;

/** Upper bound for JSON request bodies before content-specific byte checks. */
export const PASTE_MAX_JSON_BYTES = 1024 * 1024;

export const PASTE_ID_ALPHABET =
	'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
export const PASTE_ID_PATTERN = /^[A-Za-z0-9]{8,64}$/;
export const PASTE_ID_MAX_GENERATION_ATTEMPTS = 8;

export const PASTE_RATE_LIMITS = {
	create: { limit: 60, windowSeconds: 15 * 60 },
	mutate: { limit: 180, windowSeconds: 15 * 60 },
} as const;

export const PASTE_ACCOUNT_TYPES = ['guest', 'member'] as const;
export type PasteAccountType = (typeof PASTE_ACCOUNT_TYPES)[number];

export interface PasteData {
	id: string;
	title: string;
	content: string;
	contentType: PasteContentType;
	syntaxLanguage: PasteLanguageId;
	visibility: PasteVisibility;
	createdAt: string;
	updatedAt: string;
	expiresAt: string | null;
	isOwner: boolean;
	passwordProtected: boolean;
}

export interface PasteSummary {
	id: string;
	title: string;
	contentType: PasteContentType;
	syntaxLanguage: PasteLanguageId;
	visibility: PasteVisibility;
	createdAt: string;
	updatedAt: string;
	expiresAt: string | null;
	isExpired: boolean;
	passwordProtected: boolean;
}

export interface PasteListData {
	accountType: PasteAccountType;
	pastes: PasteSummary[];
}

export interface DeletePasteData {
	deleted: true;
	id: string;
}

export interface CreatePasteInput {
	title?: string;
	content: string;
	contentType?: PasteContentType;
	syntaxLanguage?: PasteLanguageId;
	visibility?: PasteVisibility;
	expiration?: PasteExpirationOption;
	expiresAt?: string | null;
	password?: string;
}

export interface UpdatePasteInput {
	title?: string;
	content?: string;
	contentType?: PasteContentType;
	syntaxLanguage?: PasteLanguageId;
	visibility?: PasteVisibility;
	expiration?: PasteExpirationOption;
	expiresAt?: string | null;
	password?: string;
	clearPassword?: boolean;
}

/**
 * Maximum Text Sharing content size. Guests keep 32 KiB and Free Members keep
 * 256 KiB. Moderators receive exactly 2x. Administrators are unlimited in
 * quota terms but remain bounded by the JSON request-size safety limit.
 */
export function getPasteLimitBytes(
	accountType: PasteAccountType,
	membership: MemberTier = 'free',
): number {
	if (accountType === 'guest') return PASTE_LIMITS.guestBytes;
	return scaleMemberLimit(PASTE_LIMITS.memberBytes, membership) ?? PASTE_MAX_JSON_BYTES;
}

export function getPastePublicPath(id: string): string {
	return `/p/${encodeURIComponent(id)}`;
}

/** Canonical public origin for share URLs. */
export const PASTE_PUBLIC_ORIGIN = APP_ORIGIN;

export function getPastePublicUrl(id: string): string {
	return `${PASTE_PUBLIC_ORIGIN}${getPastePublicPath(id)}`;
}

export function isPasteContentType(value: unknown): value is PasteContentType {
	return (
		typeof value === 'string' && (PASTE_CONTENT_TYPES as readonly string[]).includes(value)
	);
}

export function isPasteVisibility(value: unknown): value is PasteVisibility {
	return (
		typeof value === 'string' && (PASTE_VISIBILITIES as readonly string[]).includes(value)
	);
}

export function isPasteExpirationOption(value: unknown): value is PasteExpirationOption {
	return (
		typeof value === 'string' &&
		(PASTE_EXPIRATION_OPTIONS as readonly string[]).includes(value)
	);
}

export function isPasteLanguageId(value: unknown): value is PasteLanguageId {
	return typeof value === 'string' && (PASTE_LANGUAGE_IDS as readonly string[]).includes(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
	return typeof value === 'string';
}

function isExpiresAt(value: unknown): value is string | null {
	return value === null || (typeof value === 'string' && !Number.isNaN(Date.parse(value)));
}

export function isPasteData(value: unknown): value is PasteData {
	if (!isRecord(value)) return false;
	return (
		isString(value.id) &&
		PASTE_ID_PATTERN.test(value.id) &&
		isString(value.title) &&
		isString(value.content) &&
		isPasteContentType(value.contentType) &&
		isPasteLanguageId(value.syntaxLanguage) &&
		isPasteVisibility(value.visibility) &&
		isString(value.createdAt) &&
		isString(value.updatedAt) &&
		isExpiresAt(value.expiresAt) &&
		typeof value.isOwner === 'boolean' &&
		typeof value.passwordProtected === 'boolean'
	);
}

export function isPasteSummary(value: unknown): value is PasteSummary {
	if (!isRecord(value)) return false;
	return (
		isString(value.id) &&
		PASTE_ID_PATTERN.test(value.id) &&
		isString(value.title) &&
		isPasteContentType(value.contentType) &&
		isPasteLanguageId(value.syntaxLanguage) &&
		isPasteVisibility(value.visibility) &&
		isString(value.createdAt) &&
		isString(value.updatedAt) &&
		isExpiresAt(value.expiresAt) &&
		typeof value.isExpired === 'boolean' &&
		typeof value.passwordProtected === 'boolean'
	);
}

export function isPasteListData(value: unknown): value is PasteListData {
	if (!isRecord(value)) return false;
	const validAccountType = value.accountType === 'guest' || value.accountType === 'member';
	return validAccountType && Array.isArray(value.pastes) && value.pastes.every(isPasteSummary);
}

export function isDeletePasteData(value: unknown): value is DeletePasteData {
	return isRecord(value) && value.deleted === true && isString(value.id);
}
