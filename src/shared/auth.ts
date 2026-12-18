/**
 * Shared authentication contract used by the Worker and the browser client.
 * Keep cookie names, input rules, and response shapes in one place.
 */

import { isMemberTier, type MemberTier } from './membership';

export const AUTH_COOKIE_NAMES = {
	session: '__Host-thepaste_session',
	csrf: '__Host-thepaste_csrf',
} as const;

export const AUTH_CSRF_HEADER = 'X-CSRF-Token';

export const AUTH_SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

export const AUTH_RATE_LIMITS = {
	register: { limit: 5, windowSeconds: 15 * 60 },
	login: { limit: 10, windowSeconds: 15 * 60 },
} as const;

export const AUTH_USERNAME_MIN_LENGTH = 3;
export const AUTH_USERNAME_MAX_LENGTH = 24;
export const AUTH_USERNAME_PATTERN = /^[a-z0-9_]+$/i;

export const AUTH_EMAIL_MAX_LENGTH = 254;
export const AUTH_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const AUTH_PASSWORD_MIN_LENGTH = 8;
export const AUTH_PASSWORD_MAX_LENGTH = 128;
export const AUTH_PASSWORD_NON_WHITESPACE_PATTERN = /\S/;

export const AUTH_VALIDATION_CODES = {
	SAME_PASSWORD: 'SAME_PASSWORD',
	PASSWORD_MISMATCH: 'PASSWORD_MISMATCH',
} as const;

export const USER_STATUSES = ['active', 'disabled', 'pending'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export interface AuthUser {
	id: string;
	username: string;
	email: string;
	status: UserStatus;
	emailVerifiedAt: string | null;
	passwordChangedAt: string | null;
	/** True while an administrator must replace an initial password. */
	mustChangePassword: boolean;
	/** Current membership tier, always derived server-side from user_roles. */
	membership: MemberTier;
	createdAt: string;
}

export interface AuthSessionData {
	user: AuthUser;
	expiresAt: string;
}

/** Explicit anonymous state for `GET /api/auth/me`; not an authentication error. */
export interface AuthAnonymousData {
	authenticated: false;
	user: null;
}

export interface AuthMeSessionData extends AuthSessionData {
	authenticated: true;
}

export type AuthMeData = AuthMeSessionData | AuthAnonymousData;

export interface AuthLogoutData {
	loggedOut: true;
}

export interface AuthPasswordChangeData {
	passwordChanged: true;
	revokedOtherSessions: number;
}

export interface AccountAvatarData {
	avatarUrl: string | null;
	updatedAt: string;
}

export function isAccountAvatarData(value: unknown): value is AccountAvatarData {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const record = value as Record<string, unknown>;
	return (
		(record.avatarUrl === null || typeof record.avatarUrl === 'string') &&
		typeof record.updatedAt === 'string'
	);
}

export interface AuthRegisterInput {
	username: string;
	email: string;
	password: string;
}

export interface AuthLoginInput {
	identifier: string;
	password: string;
}

export interface AuthPasswordChangeInput {
	currentPassword: string;
	newPassword: string;
}

export function normalizeUsername(value: string): string {
	return value.trim().toLowerCase();
}

export function normalizeEmail(value: string): string {
	return value.trim().toLowerCase();
}

export function normalizeIdentifier(value: string): string {
	return value.trim().toLowerCase();
}

export function isAuthUser(value: unknown): value is AuthUser {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const record = value as Record<string, unknown>;
	return (
		typeof record.id === 'string' &&
		typeof record.username === 'string' &&
		typeof record.email === 'string' &&
		typeof record.status === 'string' &&
		(USER_STATUSES as readonly string[]).includes(record.status) &&
		(record.emailVerifiedAt === null || typeof record.emailVerifiedAt === 'string') &&
		(record.passwordChangedAt === null || typeof record.passwordChangedAt === 'string') &&
		typeof record.mustChangePassword === 'boolean' &&
		isMemberTier(record.membership) &&
		typeof record.createdAt === 'string'
	);
}

export function isAuthSessionData(value: unknown): value is AuthSessionData {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const record = value as Record<string, unknown>;
	return isAuthUser(record.user) && typeof record.expiresAt === 'string';
}

export function isAuthAnonymousData(value: unknown): value is AuthAnonymousData {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const record = value as Record<string, unknown>;
	return record.authenticated === false && record.user === null;
}

export function isAuthMeData(value: unknown): value is AuthMeData {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const record = value as Record<string, unknown>;
	if (record.authenticated === false) return isAuthAnonymousData(value);
	return record.authenticated === true && isAuthSessionData(value);
}
