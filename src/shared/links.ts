/**
 * Shared short-link contract used by the Worker and the browser client.
 * Quota values, short-code rules, cookie names, and response shapes live here
 * so frontend and backend never drift apart.
 */

import { scaleMemberLimit, type MemberTier } from './membership';
import { isReservedRootSegment } from './routing';

export const GUEST_COOKIE_NAME = '__Host-thepaste_guest';
export const GUEST_COOKIE_TTL_SECONDS = 60 * 60 * 24 * 365;

/**
 * Central daily creation quotas. Changing these numbers changes both the
 * server enforcement and the quota API response.
 */
export const LINK_QUOTAS = {
	guest: { dailyLimit: 5 },
	member: { dailyLimit: 10 },
} as const;

export type LinkAccountType = keyof typeof LINK_QUOTAS;

/** Member daily short-link limits: Free 10, Moderator 20, Administrator unlimited. */
export function getMemberLinkDailyLimit(tier: MemberTier): number | null {
	return scaleMemberLimit(LINK_QUOTAS.member.dailyLimit, tier);
}

export const QUOTA_TIMEZONE = 'Asia/Bangkok';
export const QUOTA_UTC_OFFSET_MINUTES = 7 * 60;
export const QUOTA_DAY_MS = 24 * 60 * 60 * 1000;

export const SHORT_CODE_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
export const SHORT_CODE_LENGTH = 7;
export const SHORT_CODE_MAX_GENERATION_ATTEMPTS = 8;
export const SHORT_CODE_MAX_RETRY_ATTEMPTS = SHORT_CODE_MAX_GENERATION_ATTEMPTS;
export const SHORT_CODE_PATTERN = /^[a-z0-9_-]{1,64}$/;
export const SHORT_CODE_PATH_PATTERN = /^\/([a-z0-9_-]{1,64})$/;
export const SHORT_CODE_GO_PATH_PATTERN = /^\/([a-z0-9_-]{1,64})\/go$/;
export const SHORT_CODE_UNLOCK_PATH_PATTERN = /^\/([a-z0-9_-]{1,64})\/unlock$/;

/**
 * Server-side countdown duration for the `GET /:code` interstitial. Guests get
 * a longer safety countdown than signed-in members. The value is embedded in
 * the countdown page only; the destination URL is never embedded.
 */
export const LINK_COUNTDOWN_SECONDS = {
	guest: 5,
	member: 3,
} as const;

export const LINK_ALIAS_MIN_LENGTH = 3;
export const LINK_ALIAS_MAX_LENGTH = 32;
export const LINK_ALIAS_PATTERN = /^[a-z0-9][a-z0-9_-]{1,30}[a-z0-9]$/;
export const ORIGINAL_URL_MAX_LENGTH = 2048;
export const LINK_SEARCH_MAX_LENGTH = 100;
export const LINK_LIST_MAX_LIMIT = 200;
export const LINK_LIST_DEFAULT_LIMIT = 100;

export const LINK_STATUSES = ['active', 'disabled'] as const;
export type LinkStatus = (typeof LINK_STATUSES)[number];

export const LINK_RATE_LIMITS = {
	create: { limit: 120, windowSeconds: 15 * 60 },
	mutate: { limit: 300, windowSeconds: 15 * 60 },
} as const;

export const LINK_LIST_SEARCH_MIN_LENGTH = 1;

export const LINK_VALIDATION_CODES = {
	INVALID_URL: 'INVALID_URL',
	UNSAFE_URL: 'UNSAFE_URL',
	RESERVED: 'RESERVED',
	MUST_BE_FUTURE: 'MUST_BE_FUTURE',
} as const;

export interface ShortLinkData {
	id: string;
	code: string;
	shortUrl: string;
	originalUrl: string;
	status: LinkStatus;
	createdAt: string;
	updatedAt: string;
	expiresAt: string | null;
	clickCount: number;
	passwordProtected: boolean;
}

export interface LinkQuotaData {
	accountType: LinkAccountType;
	/** Member tier; null for guests. */
	membership: MemberTier | null;
	/** Null means unlimited (Administrator). */
	dailyLimit: number | null;
	used: number;
	/** Null means unlimited (Administrator). */
	remaining: number | null;
	unlimited: boolean;
	quotaDate: string;
	resetAt: string;
}

export interface LinkListData {
	links: ShortLinkData[];
}

export interface DeleteLinkData {
	deleted: true;
	id: string;
}

export interface CreateLinkInput {
	url: string;
	alias?: string;
	expiresAt?: string;
	password?: string;
}

export interface UpdateLinkInput {
	url?: string;
	status?: LinkStatus;
	expiresAt?: string | null;
	password?: string;
	clearPassword?: boolean;
}

export function normalizeAlias(value: string): string {
	return value.trim().toLowerCase();
}

export function isGuestToken(value: string | null | undefined): value is string {
	return typeof value === 'string' && /^[A-Za-z0-9_-]{32,128}$/.test(value);
}

export function isLinkStatus(value: unknown): value is LinkStatus {
	return typeof value === 'string' && (LINK_STATUSES as readonly string[]).includes(value);
}

export function isShortCodeCandidatePath(pathname: string): boolean {
	const match = SHORT_CODE_PATH_PATTERN.exec(pathname);
	if (!match) return false;
	const code = match[1] ?? '';
	return !isReservedRootSegment(code);
}

export type ShortLinkRootMatch =
	| { action: 'countdown'; code: string }
	| { action: 'go'; code: string; path: string }
	| { action: 'unlock'; code: string; path: string };

/**
 * Parses root-level short-link paths: `/:code` (countdown page) and
 * `/:code/go` (explicit continue redirect). Reserved root segments and any
 * other nested paths never match.
 */
export function matchShortLinkRootPath(pathname: string): ShortLinkRootMatch | null {
	const countdown = SHORT_CODE_PATH_PATTERN.exec(pathname);
	if (countdown) {
		const code = countdown[1] ?? '';
		if (!isReservedRootSegment(code)) return { action: 'countdown', code };
		return null;
	}
	const go = SHORT_CODE_GO_PATH_PATTERN.exec(pathname);
	if (go) {
		const code = go[1] ?? '';
		if (!isReservedRootSegment(code)) {
			return { action: 'go', code, path: `/${code}/go` };
		}
	}
	const unlock = SHORT_CODE_UNLOCK_PATH_PATTERN.exec(pathname);
	if (unlock) {
		const code = unlock[1] ?? '';
		if (!isReservedRootSegment(code)) {
			return { action: 'unlock', code, path: `/${code}/unlock` };
		}
	}
	return null;
}

export type DestinationUrlResult =
	| { ok: true; url: string }
	| { ok: false; code: typeof LINK_VALIDATION_CODES.INVALID_URL | typeof LINK_VALIDATION_CODES.UNSAFE_URL };

/**
 * Validates a destination URL and returns its normalized absolute form. Only
 * http and https destinations are accepted.
 */
export function normalizeDestinationUrl(value: string): DestinationUrlResult {
	const trimmed = value.trim();
	let parsed: URL;
	try {
		parsed = new URL(trimmed);
	} catch {
		return { ok: false, code: LINK_VALIDATION_CODES.INVALID_URL };
	}
	if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
		return { ok: false, code: LINK_VALIDATION_CODES.UNSAFE_URL };
	}
	if (parsed.hostname.length === 0) {
		return { ok: false, code: LINK_VALIDATION_CODES.INVALID_URL };
	}
	return { ok: true, url: parsed.toString() };
}

export interface QuotaWindow {
	quotaDate: string;
	resetAt: string;
}

function padTwo(value: number): string {
	return String(value).padStart(2, '0');
}

/**
 * Returns the Asia/Bangkok (UTC+7) calendar date and the next reset instant
 * (midnight Bangkok time) for a given UTC instant.
 */
export function getQuotaWindow(nowMs: number): QuotaWindow {
	const offsetMs = QUOTA_UTC_OFFSET_MINUTES * 60 * 1000;
	const bangkok = new Date(nowMs + offsetMs);
	const year = bangkok.getUTCFullYear();
	const month = bangkok.getUTCMonth();
	const day = bangkok.getUTCDate();
	const quotaDate = `${year}-${padTwo(month + 1)}-${padTwo(day)}`;
	const nextResetMs = Date.UTC(year, month, day + 1) - offsetMs;
	return { quotaDate, resetAt: new Date(nextResetMs).toISOString() };
}

export function isShortLinkData(value: unknown): value is ShortLinkData {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const record = value as Record<string, unknown>;
	return (
		typeof record.id === 'string' &&
		typeof record.code === 'string' &&
		typeof record.shortUrl === 'string' &&
		typeof record.originalUrl === 'string' &&
		isLinkStatus(record.status) &&
		typeof record.createdAt === 'string' &&
		typeof record.updatedAt === 'string' &&
		(record.expiresAt === null || typeof record.expiresAt === 'string') &&
		typeof record.clickCount === 'number' &&
		Number.isFinite(record.clickCount) &&
		typeof record.passwordProtected === 'boolean'
	);
}

export function isLinkQuotaData(value: unknown): value is LinkQuotaData {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const record = value as Record<string, unknown>;
	const validAccountType = record.accountType === 'guest' || record.accountType === 'member';
	const unlimited = record.unlimited === true;
	const validLimit = unlimited
		? record.dailyLimit === null && record.remaining === null
		: typeof record.dailyLimit === 'number' &&
			Number.isFinite(record.dailyLimit) &&
			typeof record.remaining === 'number' &&
			Number.isFinite(record.remaining);
	return (
		validAccountType &&
		(record.membership === null ||
			record.membership === 'free' ||
			record.membership === 'mod' ||
			record.membership === 'admin') &&
		typeof record.unlimited === 'boolean' &&
		validLimit &&
		typeof record.used === 'number' &&
		Number.isFinite(record.used) &&
		typeof record.quotaDate === 'string' &&
		typeof record.resetAt === 'string' &&
		!Number.isNaN(Date.parse(record.resetAt))
	);
}

export function isLinkListData(value: unknown): value is LinkListData {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const links = (value as Record<string, unknown>).links;
	return Array.isArray(links) && links.every(isShortLinkData);
}

export function isDeleteLinkData(value: unknown): value is DeleteLinkData {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const record = value as Record<string, unknown>;
	return record.deleted === true && typeof record.id === 'string';
}
