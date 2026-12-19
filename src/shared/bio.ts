/**
 * Shared Link-in-Bio contract used by the Worker and the browser client.
 * Theme presets, safe colour palettes, link icon allow-lists, limits, and
 * response shapes live here so API validation and UI never drift apart.
 */

import { AUTH_USERNAME_MAX_LENGTH, AUTH_USERNAME_MIN_LENGTH } from './auth';
import { normalizeDestinationUrl } from './links';
import { scaleMemberLimit, type MemberTier } from './membership';

export const BIO_PAGE_TITLE_MAX_LENGTH = 80;

/** Member and guest Bio page caps. Enforced by the Worker and by D1. */
export const BIO_PAGE_LIMITS = { guest: 1, member: 5 } as const;

/** Member Bio page caps: Free 5, Moderator 10, Administrator unlimited. */
export function getBioPageLimit(
	accountType: 'guest' | 'member',
	membership: MemberTier = 'free',
): number | null {
	if (accountType === 'guest') return BIO_PAGE_LIMITS.guest;
	return scaleMemberLimit(BIO_PAGE_LIMITS.member, membership);
}
export const BIO_PAGE_DESCRIPTION_MAX_LENGTH = 280;
export const BIO_LINK_TITLE_MAX_LENGTH = 80;
export const BIO_LINK_URL_MAX_LENGTH = 2048;
export const BIO_LINKS_MAX = 10;
export const BIO_LINKS_VISIBLE_BEFORE_MORE = 5;

export const BIO_AVATAR_MAX_BYTES = 2 * 1024 * 1024;
export const BIO_AVATAR_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export type BioAvatarType = (typeof BIO_AVATAR_TYPES)[number];

export const BIO_RATE_LIMITS = {
	page: { limit: 120, windowSeconds: 15 * 60 },
	link: { limit: 300, windowSeconds: 15 * 60 },
	avatar: { limit: 30, windowSeconds: 15 * 60 },
} as const;

export const BIO_USERNAME_PATTERN = /^[a-z0-9_]{3,24}$/;

export const BIO_THEME_IDS = ['minimal', 'light', 'dark', 'gradient', 'editorial'] as const;
export type BioThemeId = (typeof BIO_THEME_IDS)[number];

export const BIO_LINK_ICON_IDS = [
	'link',
	'globe',
	'mail',
	'instagram',
	'youtube',
	'x',
	'github',
	'music',
	'video',
	'shop',
	'calendar',
	'heart',
	'star',
	'book',
] as const;
export type BioLinkIconId = (typeof BIO_LINK_ICON_IDS)[number];

export interface BioPaletteOption {
	id: string;
	value: string;
}

/**
 * Curated palettes keep the stored hex values finite and safe. The server
 * rejects any colour outside these allow-lists, and the UI maps each value to
 * a precompiled CSS class instead of injecting inline styles (the strict CSP
 * forbids inline style attributes).
 */
export const BIO_PALETTES = {
	background: [
		{ id: 'paper', value: '#eef2ea' },
		{ id: 'cream', value: '#fbf6ea' },
		{ id: 'white', value: '#ffffff' },
		{ id: 'night', value: '#0e1814' },
		{ id: 'ink', value: '#13241d' },
		{ id: 'plum', value: '#2a1930' },
	],
	text: [
		{ id: 'ink', value: '#13241d' },
		{ id: 'soft', value: '#3b4d43' },
		{ id: 'cream', value: '#fff8f5' },
		{ id: 'white', value: '#ffffff' },
	],
	accent: [
		{ id: 'berry', value: '#b3265a' },
		{ id: 'gold', value: '#e9b949' },
		{ id: 'mint', value: '#4f9d78' },
		{ id: 'sky', value: '#3b82c4' },
		{ id: 'coral', value: '#d9603b' },
		{ id: 'violet', value: '#7c5cbf' },
	],
} as const satisfies Record<'background' | 'text' | 'accent', readonly BioPaletteOption[]>;

export interface BioThemePreset {
	id: BioThemeId;
	background: string;
	textColor: string;
	accentColor: string;
}

export const BIO_THEMES: Record<BioThemeId, BioThemePreset> = {
	minimal: { id: 'minimal', background: '#fbf6ea', textColor: '#13241d', accentColor: '#b3265a' },
	light: { id: 'light', background: '#ffffff', textColor: '#13241d', accentColor: '#3b82c4' },
	dark: { id: 'dark', background: '#0e1814', textColor: '#fff8f5', accentColor: '#e9b949' },
	gradient: { id: 'gradient', background: '#2a1930', textColor: '#fff8f5', accentColor: '#d9603b' },
	editorial: { id: 'editorial', background: '#eef2ea', textColor: '#13241d', accentColor: '#b3265a' },
};

export function isBioThemeId(value: unknown): value is BioThemeId {
	return typeof value === 'string' && (BIO_THEME_IDS as readonly string[]).includes(value);
}

export function isBioLinkIconId(value: unknown): value is BioLinkIconId {
	return typeof value === 'string' && (BIO_LINK_ICON_IDS as readonly string[]).includes(value);
}

export function isBioBackgroundColor(value: unknown): value is string {
	return (
		typeof value === 'string' &&
		BIO_PALETTES.background.some((option) => option.value === value)
	);
}

export function isBioTextColor(value: unknown): value is string {
	return typeof value === 'string' && BIO_PALETTES.text.some((option) => option.value === value);
}

export function isBioAccentColor(value: unknown): value is string {
	return (
		typeof value === 'string' &&
		BIO_PALETTES.accent.some((option) => option.value === value)
	);
}

export type BioAvatarMode = 'account' | 'custom';

export function isBioAvatarMode(value: unknown): value is BioAvatarMode {
	return value === 'account' || value === 'custom';
}

export function isBioAvatarType(value: string): value is BioAvatarType {
	return (BIO_AVATAR_TYPES as readonly string[]).includes(value);
}

export function normalizeBioUsername(value: string): string {
	return value.trim().toLowerCase();
}

export function isBioUsername(value: string): boolean {
	return (
		value.length >= AUTH_USERNAME_MIN_LENGTH &&
		value.length <= AUTH_USERNAME_MAX_LENGTH &&
		BIO_USERNAME_PATTERN.test(value)
	);
}

export interface BioThemeConfig {
	theme: BioThemeId;
	background: string;
	textColor: string;
	accentColor: string;
}

export interface BioLinkData {
	id: string;
	title: string;
	destinationUrl: string;
	icon: BioLinkIconId;
	sortOrder: number;
	isActive: boolean;
	createdAt: string;
	updatedAt: string;
}

export interface BioPageData {
	id: string;
	username: string;
	profileUrl: string;
	title: string;
	description: string;
	avatarUrl: string | null;
	avatarMode: BioAvatarMode;
	theme: BioThemeId;
	background: string;
	textColor: string;
	accentColor: string;
	isPublished: boolean;
	passwordProtected: boolean;
	createdAt: string;
	updatedAt: string;
}

export interface BioPageListData {
	accountType: 'guest' | 'member';
	pages: BioPageData[];
	/** Null means unlimited (Administrator). */
	limit: number | null;
	used: number;
}

export interface BioLinkListData {
	links: BioLinkData[];
}

export interface DeleteBioPageData {
	deleted: true;
}

export interface DeleteBioLinkData {
	deleted: true;
	id: string;
}

export interface PublicBioLink {
	title: string;
	destinationUrl: string;
	icon: BioLinkIconId;
	/**
	 * First-party click-tracking path for published public pages. Absent in
	 * dashboard previews, which link straight to the destination.
	 */
	clickUrl?: string | null;
}

export interface PublicBioPageData {
	username: string;
	title: string;
	description: string;
	avatarUrl: string | null;
	theme: BioThemeConfig;
	links: PublicBioLink[];
}

export interface CreateBioPageInput {
	title: string;
	username?: string;
	description?: string;
	theme?: BioThemeId;
	background?: string;
	textColor?: string;
	accentColor?: string;
	avatarMode?: BioAvatarMode;
	password?: string;
}

export interface UpdateBioPageInput {
	title?: string;
	description?: string;
	theme?: BioThemeId;
	background?: string;
	textColor?: string;
	accentColor?: string;
	isPublished?: boolean;
	avatarMode?: BioAvatarMode;
	password?: string;
	clearPassword?: boolean;
}

export interface CreateBioLinkInput {
	title: string;
	destinationUrl: string;
	icon?: BioLinkIconId;
	isActive?: boolean;
}

export interface UpdateBioLinkInput {
	title?: string;
	destinationUrl?: string;
	icon?: BioLinkIconId;
	isActive?: boolean;
	sortOrder?: number;
}

const RESERVED_PUBLIC_BIO_SEGMENTS = new Set([
	'links',
	'avatar',
	'profile',
	'me',
	'claim',
	'pages',
	'unlock',
]);

/**
 * Public profile API path for a username. A few usernames collide with
 * management or avatar route segments, so those use the conflict-free
 * `/api/bio/profile/:username` form. The server supports both paths.
 */
export function getPublicBioApiPath(username: string): string {
	const encoded = encodeURIComponent(username);
	if (RESERVED_PUBLIC_BIO_SEGMENTS.has(username)) {
		return `/api/bio/profile/${encoded}`;
	}
	return `/api/bio/${encoded}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
	return typeof value === 'string';
}

export function isBioLinkData(value: unknown): value is BioLinkData {
	if (!isRecord(value)) return false;
	return (
		isString(value.id) &&
		isString(value.title) &&
		isString(value.destinationUrl) &&
		isBioLinkIconId(value.icon) &&
		typeof value.sortOrder === 'number' &&
		Number.isFinite(value.sortOrder) &&
		typeof value.isActive === 'boolean' &&
		isString(value.createdAt) &&
		isString(value.updatedAt)
	);
}

export function isBioPageData(value: unknown): value is BioPageData {
	if (!isRecord(value)) return false;
	return (
		isString(value.id) &&
		isString(value.username) &&
		isString(value.profileUrl) &&
		isString(value.title) &&
		isString(value.description) &&
		(value.avatarUrl === null || isString(value.avatarUrl)) &&
		isBioAvatarMode(value.avatarMode) &&
		isBioThemeId(value.theme) &&
		isBioBackgroundColor(value.background) &&
		isBioTextColor(value.textColor) &&
		isBioAccentColor(value.accentColor) &&
		typeof value.isPublished === 'boolean' &&
		typeof value.passwordProtected === 'boolean' &&
		isString(value.createdAt) &&
		isString(value.updatedAt)
	);
}

export function isBioPageListData(value: unknown): value is BioPageListData {
	if (!isRecord(value)) return false;
	return (
		(value.accountType === 'guest' || value.accountType === 'member') &&
		Array.isArray(value.pages) &&
		value.pages.every(isBioPageData) &&
		(value.limit === null || typeof value.limit === 'number') &&
		typeof value.used === 'number'
	);
}

export function isBioLinkListData(value: unknown): value is BioLinkListData {
	if (!isRecord(value)) return false;
	return Array.isArray(value.links) && value.links.every(isBioLinkData);
}

export function isDeleteBioPageData(value: unknown): value is DeleteBioPageData {
	return isRecord(value) && value.deleted === true;
}

export function isDeleteBioLinkData(value: unknown): value is DeleteBioLinkData {
	return isRecord(value) && value.deleted === true && isString(value.id);
}

export function isPublicBioLink(value: unknown): value is PublicBioLink {
	if (!isRecord(value)) return false;
	return (
		isString(value.title) &&
		isString(value.destinationUrl) &&
		isBioLinkIconId(value.icon) &&
		(value.clickUrl === undefined || value.clickUrl === null || isString(value.clickUrl))
	);
}

export function isBioThemeConfig(value: unknown): value is BioThemeConfig {
	if (!isRecord(value)) return false;
	return (
		isBioThemeId(value.theme) &&
		isBioBackgroundColor(value.background) &&
		isBioTextColor(value.textColor) &&
		isBioAccentColor(value.accentColor)
	);
}

export function isPublicBioPageData(value: unknown): value is PublicBioPageData {
	if (!isRecord(value)) return false;
	return (
		isString(value.username) &&
		isString(value.title) &&
		isString(value.description) &&
		(value.avatarUrl === null || isString(value.avatarUrl)) &&
		isBioThemeConfig(value.theme) &&
		Array.isArray(value.links) &&
		value.links.every(isPublicBioLink)
	);
}

/**
 * Re-validates a public link destination on the client before rendering an
 * anchor. The server already validates writes; this is defence in depth.
 */
export function normalizePublicBioDestination(value: string): string | null {
	const result = normalizeDestinationUrl(value);
	return result.ok ? result.url : null;
}
