/**
 * Shared password-protection contract for Short URLs, Pastes and Bio pages.
 *
 * Security rules enforced by the Worker:
 * - only PBKDF2 password hashes are stored in D1;
 * - a successful verification issues an opaque, item-scoped access grant;
 * - grants live 30 minutes, are stored hashed, and die when the item's
 *   password version changes (set, change or remove);
 * - plaintext passwords never appear in URLs, query strings or responses.
 */

export const ACCESS_ITEM_TYPES = [
	'short_link',
	'paste',
	'member_bio_page',
	'guest_bio_page',
] as const;

export type AccessItemType = (typeof ACCESS_ITEM_TYPES)[number];

export const ACCESS_GRANT_TTL_SECONDS = 30 * 60;

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

export const PASSWORD_RATE_LIMITS = {
	/** Per client IP and item: slows a single attacker down. */
	perIp: { limit: 10, windowSeconds: 15 * 60 },
	/** Per item across all IPs: stops distributed guessing. */
	perItem: { limit: 100, windowSeconds: 60 * 60 },
} as const;

export const PASSWORD_COOKIE_PREFIX = 'tp_grant_';

export function isAccessItemType(value: unknown): value is AccessItemType {
	return typeof value === 'string' && (ACCESS_ITEM_TYPES as readonly string[]).includes(value);
}

export interface UnlockInput {
	password: string;
}

export function isUnlockInput(value: unknown): value is UnlockInput {
	return (
		typeof value === 'object' &&
		value !== null &&
		!Array.isArray(value) &&
		typeof (value as { password?: unknown }).password === 'string'
	);
}

/** Owner-facing state. Never carries the hash or the plaintext password. */
export interface PasswordStatusData {
	passwordProtected: boolean;
}
