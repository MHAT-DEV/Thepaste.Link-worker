import {
	BIO_LINK_TITLE_MAX_LENGTH,
	BIO_LINK_URL_MAX_LENGTH,
	BIO_LINKS_MAX,
	BIO_PAGE_DESCRIPTION_MAX_LENGTH,
	BIO_PAGE_TITLE_MAX_LENGTH,
	BIO_PALETTES,
	BIO_THEMES,
	BIO_USERNAME_PATTERN,
	isBioUsername,
	normalizeBioUsername,
	type BioLinkData,
	type BioLinkIconId,
	type BioPageData,
	type BioThemeConfig,
	type BioThemeId,
	type PublicBioLink,
	type PublicBioPageData,
} from '../shared/bio';
import { AUTH_USERNAME_MAX_LENGTH, AUTH_USERNAME_MIN_LENGTH } from '../shared/auth';
import { LINK_VALIDATION_CODES, normalizeDestinationUrl } from '../shared/links';
import type { ValidationIssue } from '../shared/api';

export const BIO_FORM_CODES = {
	REQUIRED: 'REQUIRED',
	TOO_SHORT: 'TOO_SHORT',
	TOO_LONG: 'TOO_LONG',
	PATTERN: 'PATTERN',
	INVALID_URL: LINK_VALIDATION_CODES.INVALID_URL,
	UNSAFE_URL: LINK_VALIDATION_CODES.UNSAFE_URL,
} as const;

const BIO_PALETTES_LOOKUP = {
	background: new Map<string, { id: string }>(
		BIO_PALETTES.background.map((option) => [option.value, option]),
	),
	text: new Map<string, { id: string }>(BIO_PALETTES.text.map((option) => [option.value, option])),
	accent: new Map<string, { id: string }>(
		BIO_PALETTES.accent.map((option) => [option.value, option]),
	),
};

export function bioPaletteClasses(config: BioThemeConfig): string {
	const background =
		BIO_PALETTES_LOOKUP.background.get(config.background)?.id ?? 'cream';
	const text = BIO_PALETTES_LOOKUP.text.get(config.textColor)?.id ?? 'ink';
	const accent = BIO_PALETTES_LOOKUP.accent.get(config.accentColor)?.id ?? 'berry';
	const theme = config.theme in BIO_THEMES ? config.theme : 'minimal';
	return `bio-theme-${theme} bio-surface-${background} bio-text-${text} bio-accent-${accent}`;
}

export function themePresetConfig(theme: BioThemeId): BioThemeConfig {
	const preset = BIO_THEMES[theme];
	return {
		theme: preset.id,
		background: preset.background,
		textColor: preset.textColor,
		accentColor: preset.accentColor,
	};
}

export function withThemePreset(theme: BioThemeId): BioThemeConfig {
	const preset = BIO_THEMES[theme];
	return {
		theme,
		background: preset.background,
		textColor: preset.textColor,
		accentColor: preset.accentColor,
	};
}

export interface BioPageDraft {
	title: string;
	description: string;
	theme: BioThemeId;
	background: string;
	textColor: string;
	accentColor: string;
}

export function validateBioPageDraft(draft: BioPageDraft): ValidationIssue[] {
	const issues: ValidationIssue[] = [];
	const title = draft.title.trim();
	if (title.length === 0) {
		issues.push({ path: 'title', code: BIO_FORM_CODES.REQUIRED });
	} else if (title.length > BIO_PAGE_TITLE_MAX_LENGTH) {
		issues.push({
			path: 'title',
			code: BIO_FORM_CODES.TOO_LONG,
			params: { max: BIO_PAGE_TITLE_MAX_LENGTH },
		});
	}
	const description = draft.description.trim();
	if (description.length > BIO_PAGE_DESCRIPTION_MAX_LENGTH) {
		issues.push({
			path: 'description',
			code: BIO_FORM_CODES.TOO_LONG,
			params: { max: BIO_PAGE_DESCRIPTION_MAX_LENGTH },
		});
	}
	return issues;
}

export function validateBioUsernameDraft(value: string): ValidationIssue[] {
	const username = normalizeBioUsername(value);
	if (username.length === 0) {
		return [{ path: 'username', code: BIO_FORM_CODES.REQUIRED }];
	}
	if (username.length < AUTH_USERNAME_MIN_LENGTH) {
		return [
			{
				path: 'username',
				code: BIO_FORM_CODES.TOO_SHORT,
				params: { min: AUTH_USERNAME_MIN_LENGTH },
			},
		];
	}
	if (username.length > AUTH_USERNAME_MAX_LENGTH) {
		return [
			{
				path: 'username',
				code: BIO_FORM_CODES.TOO_LONG,
				params: { max: AUTH_USERNAME_MAX_LENGTH },
			},
		];
	}
	if (!isBioUsername(username) || !BIO_USERNAME_PATTERN.test(username)) {
		return [{ path: 'username', code: BIO_FORM_CODES.PATTERN }];
	}
	return [];
}

export interface BioLinkDraft {
	title: string;
	destinationUrl: string;
	icon: BioLinkIconId;
	isActive: boolean;
}

export function validateBioLinkDraft(draft: BioLinkDraft): ValidationIssue[] {
	const issues: ValidationIssue[] = [];
	const title = draft.title.trim();
	if (title.length === 0) {
		issues.push({ path: 'title', code: BIO_FORM_CODES.REQUIRED });
	} else if (title.length > BIO_LINK_TITLE_MAX_LENGTH) {
		issues.push({
			path: 'title',
			code: BIO_FORM_CODES.TOO_LONG,
			params: { max: BIO_LINK_TITLE_MAX_LENGTH },
		});
	}

	const rawUrl = draft.destinationUrl.trim();
	if (rawUrl.length === 0) {
		issues.push({ path: 'destinationUrl', code: BIO_FORM_CODES.REQUIRED });
	} else if (rawUrl.length > BIO_LINK_URL_MAX_LENGTH) {
		issues.push({
			path: 'destinationUrl',
			code: BIO_FORM_CODES.TOO_LONG,
			params: { max: BIO_LINK_URL_MAX_LENGTH },
		});
	} else {
		const result = normalizeDestinationUrl(rawUrl);
		if (!result.ok) {
			issues.push({
				path: 'destinationUrl',
				code:
					result.code === LINK_VALIDATION_CODES.UNSAFE_URL
						? BIO_FORM_CODES.UNSAFE_URL
						: BIO_FORM_CODES.INVALID_URL,
			});
		}
	}

	return issues;
}

export function canAddMoreBioLinks(links: readonly BioLinkData[]): boolean {
	return links.length < BIO_LINKS_MAX;
}

/**
 * Reorders links for the live editor and returns a fresh array with
 * normalized `sortOrder` values. The server performs the authoritative
 * transactional reorder on save.
 */
export function moveBioLink(
	links: readonly BioLinkData[],
	linkId: string,
	direction: 'up' | 'down',
): BioLinkData[] | null {
	const index = links.findIndex((link) => link.id === linkId);
	if (index < 0) return null;
	const targetIndex = direction === 'up' ? index - 1 : index + 1;
	if (targetIndex < 0 || targetIndex >= links.length) return null;
	const next = [...links];
	const [moved] = next.splice(index, 1);
	if (!moved) return null;
	next.splice(targetIndex, 0, moved);
	return next.map((link, order) =>
		link.sortOrder === order ? link : { ...link, sortOrder: order },
	);
}

export function sortedBioLinks(links: readonly BioLinkData[]): BioLinkData[] {
	return [...links].sort((left, right) => {
		if (left.sortOrder !== right.sortOrder) return left.sortOrder - right.sortOrder;
		if (left.createdAt !== right.createdAt) return left.createdAt.localeCompare(right.createdAt);
		return left.id.localeCompare(right.id);
	});
}

export function buildPublicBioPreview(
	page: Pick<
		BioPageData,
		| 'username'
		| 'title'
		| 'description'
		| 'avatarUrl'
		| 'theme'
		| 'background'
		| 'textColor'
		| 'accentColor'
	>,
	links: readonly BioLinkData[],
): PublicBioPageData {
	const activeLinks: PublicBioLink[] = [];
	for (const link of sortedBioLinks(links)) {
		if (!link.isActive) continue;
		const normalized = normalizeDestinationUrl(link.destinationUrl);
		if (!normalized.ok) continue;
		activeLinks.push({
			title: link.title,
			destinationUrl: normalized.url,
			icon: link.icon,
		});
	}

	return {
		username: page.username,
		title: page.title,
		description: page.description,
		avatarUrl: page.avatarUrl,
		theme: {
			theme: page.theme,
			background: page.background,
			textColor: page.textColor,
			accentColor: page.accentColor,
		},
		links: activeLinks,
	};
}

export function safeBioHost(url: string): string {
	try {
		const parsed = new URL(url);
		if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
		return parsed.hostname.replace(/^www\./, '');
	} catch {
		return '';
	}
}

export type AvatarFileCheck =
	| { ok: true }
	| { ok: false; kind: 'type' }
	| { ok: false; kind: 'size'; maxBytes: number };

export function checkAvatarFile(
	file: { type: string; size: number },
	maxBytes: number,
	allowedTypes: readonly string[],
): AvatarFileCheck {
	if (!allowedTypes.includes(file.type)) return { ok: false, kind: 'type' };
	if (file.size > maxBytes) return { ok: false, kind: 'size', maxBytes };
	return { ok: true };
}
