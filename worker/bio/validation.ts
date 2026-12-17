import {
	BIO_LINK_TITLE_MAX_LENGTH,
	BIO_LINK_URL_MAX_LENGTH,
	BIO_PAGE_DESCRIPTION_MAX_LENGTH,
	BIO_PAGE_TITLE_MAX_LENGTH,
	BIO_USERNAME_PATTERN,
	isBioAccentColor,
	isBioAvatarMode,
	isBioBackgroundColor,
	isBioLinkIconId,
	isBioTextColor,
	isBioThemeId,
	normalizeBioUsername,
	type BioAvatarMode,
	type BioLinkIconId,
	type BioThemeId,
} from '../../src/shared/bio';
import { AUTH_USERNAME_MAX_LENGTH, AUTH_USERNAME_MIN_LENGTH } from '../../src/shared/auth';
import { LINK_VALIDATION_CODES, normalizeDestinationUrl } from '../../src/shared/links';
import { readClearPasswordFlag, readOptionalPassword } from '../access/validation';
import {
	readStringField,
	requireObject,
	ValidationCollector,
	VALIDATION_CODES,
} from '../http/validation';

export interface CreateBioPagePayload {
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

export interface UpdateBioPagePayload {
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

export interface CreateBioLinkPayload {
	title: string;
	destinationUrl: string;
	icon?: BioLinkIconId;
	isActive?: boolean;
}

export interface UpdateBioLinkPayload {
	title?: string;
	destinationUrl?: string;
	icon?: BioLinkIconId;
	isActive?: boolean;
	sortOrder?: number;
}

function requireObjectOrThrow(body: unknown, collector: ValidationCollector): Record<string, unknown> {
	const source = requireObject(body, collector);
	if (!source) {
		collector.throwIfInvalid();
		throw new Error('Validation collector did not throw');
	}
	return source;
}

function validateOptionalDescription(
	source: Record<string, unknown>,
	field: string,
	collector: ValidationCollector,
): string | undefined {
	if (!Object.hasOwn(source, field)) return undefined;
	const raw = source[field];
	if (raw === null) return '';
	if (typeof raw !== 'string') {
		collector.add(field, VALIDATION_CODES.TYPE);
		return undefined;
	}
	const trimmed = raw.trim();
	if (trimmed.length > BIO_PAGE_DESCRIPTION_MAX_LENGTH) {
		collector.add(field, VALIDATION_CODES.TOO_LONG, {
			max: BIO_PAGE_DESCRIPTION_MAX_LENGTH,
		});
	}
	return trimmed;
}

function validateTheme(
	raw: unknown,
	collector: ValidationCollector,
): BioThemeId | undefined {
	if (typeof raw !== 'string') {
		collector.add('theme', VALIDATION_CODES.TYPE);
		return undefined;
	}
	if (!isBioThemeId(raw)) {
		collector.add('theme', VALIDATION_CODES.UNSUPPORTED_THEME);
		return undefined;
	}
	return raw;
}

function validateColor(
	raw: unknown,
	field: 'background' | 'textColor' | 'accentColor',
	collector: ValidationCollector,
): string | undefined {
	if (typeof raw !== 'string') {
		collector.add(field, VALIDATION_CODES.TYPE);
		return undefined;
	}
	const valid =
		field === 'background'
			? isBioBackgroundColor(raw)
			: field === 'textColor'
				? isBioTextColor(raw)
				: isBioAccentColor(raw);
	if (!valid) {
		collector.add(field, VALIDATION_CODES.UNSUPPORTED_COLOR);
		return undefined;
	}
	return raw;
}

function validateDestination(
	raw: string,
	collector: ValidationCollector,
): string | undefined {
	const result = normalizeDestinationUrl(raw);
	if (!result.ok) {
		collector.add(
			'destinationUrl',
			result.code === LINK_VALIDATION_CODES.UNSAFE_URL
				? VALIDATION_CODES.UNSAFE_URL
				: VALIDATION_CODES.INVALID_URL,
		);
		return undefined;
	}
	return result.url;
}

function validateIcon(
	raw: unknown,
	collector: ValidationCollector,
): BioLinkIconId | undefined {
	if (typeof raw !== 'string') {
		collector.add('icon', VALIDATION_CODES.TYPE);
		return undefined;
	}
	if (!isBioLinkIconId(raw)) {
		collector.add('icon', VALIDATION_CODES.UNSUPPORTED_ICON);
		return undefined;
	}
	return raw;
}

function validateOptionalUsername(
	source: Record<string, unknown>,
	collector: ValidationCollector,
): string | undefined {
	if (!Object.hasOwn(source, 'username')) return undefined;
	const raw = source.username;
	if (raw === undefined || raw === null) {
		collector.add('username', VALIDATION_CODES.REQUIRED);
		return undefined;
	}
	if (typeof raw !== 'string') {
		collector.add('username', VALIDATION_CODES.TYPE);
		return undefined;
	}
	const normalized = normalizeBioUsername(raw);
	if (normalized.length === 0) {
		collector.add('username', VALIDATION_CODES.REQUIRED);
		return undefined;
	}
	if (normalized.length < AUTH_USERNAME_MIN_LENGTH) {
		collector.add('username', VALIDATION_CODES.TOO_SHORT, {
			min: AUTH_USERNAME_MIN_LENGTH,
		});
	} else if (normalized.length > AUTH_USERNAME_MAX_LENGTH) {
		collector.add('username', VALIDATION_CODES.TOO_LONG, {
			max: AUTH_USERNAME_MAX_LENGTH,
		});
	} else if (!BIO_USERNAME_PATTERN.test(normalized)) {
		collector.add('username', VALIDATION_CODES.PATTERN);
	}
	return normalized;
}

export function parseCreateBioPagePayload(body: unknown): CreateBioPagePayload {
	const collector = new ValidationCollector();
	const source = requireObjectOrThrow(body, collector);

	const title = readStringField(source, 'title', collector, {
		required: true,
		maxLength: BIO_PAGE_TITLE_MAX_LENGTH,
	});
	const username = validateOptionalUsername(source, collector);
	const description = validateOptionalDescription(source, 'description', collector);

	const payload: CreateBioPagePayload = {
		title: title ?? '',
		...(username !== undefined ? { username } : {}),
		...(description !== undefined ? { description } : {}),
	};

	if (Object.hasOwn(source, 'avatarMode')) {
		if (!isBioAvatarMode(source.avatarMode)) {
			collector.add('avatarMode', VALIDATION_CODES.TYPE);
		} else {
			payload.avatarMode = source.avatarMode;
		}
	}
	const password = readOptionalPassword(source, collector);
	if (password !== undefined) payload.password = password;

	if (Object.hasOwn(source, 'theme')) {
		const theme = validateTheme(source.theme, collector);
		if (theme) payload.theme = theme;
	}
	for (const field of ['background', 'textColor', 'accentColor'] as const) {
		if (Object.hasOwn(source, field)) {
			const color = validateColor(source[field], field, collector);
			if (color) payload[field] = color;
		}
	}

	collector.throwIfInvalid();
	return payload;
}

export function parseUpdateBioPagePayload(body: unknown): UpdateBioPagePayload {
	const collector = new ValidationCollector();
	const source = requireObjectOrThrow(body, collector);

	const fields = [
		'title',
		'description',
		'theme',
		'background',
		'textColor',
		'accentColor',
		'isPublished',
		'avatarMode',
		'password',
		'clearPassword',
	] as const;
	if (!fields.some((field) => Object.hasOwn(source, field))) {
		collector.add('body', VALIDATION_CODES.REQUIRED);
	}

	const payload: UpdateBioPagePayload = {};

	if (Object.hasOwn(source, 'title')) {
		const title = readStringField(source, 'title', collector, {
			required: true,
			maxLength: BIO_PAGE_TITLE_MAX_LENGTH,
		});
		if (title !== undefined) payload.title = title;
	}

	if (Object.hasOwn(source, 'description')) {
		const description = validateOptionalDescription(source, 'description', collector);
		if (description !== undefined) payload.description = description;
	}

	if (Object.hasOwn(source, 'theme')) {
		const theme = validateTheme(source.theme, collector);
		if (theme) payload.theme = theme;
	}

	for (const field of ['background', 'textColor', 'accentColor'] as const) {
		if (Object.hasOwn(source, field)) {
			const color = validateColor(source[field], field, collector);
			if (color) payload[field] = color;
		}
	}

	if (Object.hasOwn(source, 'isPublished')) {
		if (typeof source.isPublished !== 'boolean') {
			collector.add('isPublished', VALIDATION_CODES.TYPE);
		} else {
			payload.isPublished = source.isPublished;
		}
	}

	if (Object.hasOwn(source, 'avatarMode')) {
		if (!isBioAvatarMode(source.avatarMode)) {
			collector.add('avatarMode', VALIDATION_CODES.TYPE);
		} else {
			payload.avatarMode = source.avatarMode;
		}
	}

	const password = readOptionalPassword(source, collector);
	if (password !== undefined) payload.password = password;
	const clearPassword = readClearPasswordFlag(source, collector);
	if (clearPassword !== undefined) payload.clearPassword = clearPassword;
	if (clearPassword === true && password !== undefined) {
		collector.add('password', VALIDATION_CODES.CONFLICT);
	}

	collector.throwIfInvalid();
	return payload;
}

export function parseCreateBioLinkPayload(body: unknown): CreateBioLinkPayload {
	const collector = new ValidationCollector();
	const source = requireObjectOrThrow(body, collector);

	const title = readStringField(source, 'title', collector, {
		required: true,
		maxLength: BIO_LINK_TITLE_MAX_LENGTH,
	});
	const rawUrl = readStringField(source, 'destinationUrl', collector, {
		required: true,
		maxLength: BIO_LINK_URL_MAX_LENGTH,
	});
	const destinationUrl =
		rawUrl === undefined ? undefined : validateDestination(rawUrl, collector);
	const icon = Object.hasOwn(source, 'icon') ? validateIcon(source.icon, collector) : undefined;
	let isActive: boolean | undefined;
	if (Object.hasOwn(source, 'isActive')) {
		if (typeof source.isActive !== 'boolean') {
			collector.add('isActive', VALIDATION_CODES.TYPE);
		} else {
			isActive = source.isActive;
		}
	}

	collector.throwIfInvalid();
	return {
		title: title ?? '',
		destinationUrl: destinationUrl ?? '',
		...(icon ? { icon } : {}),
		...(isActive !== undefined ? { isActive } : {}),
	};
}

export function parseUpdateBioLinkPayload(body: unknown): UpdateBioLinkPayload {
	const collector = new ValidationCollector();
	const source = requireObjectOrThrow(body, collector);

	const fields = ['title', 'destinationUrl', 'icon', 'isActive', 'sortOrder'] as const;
	if (!fields.some((field) => Object.hasOwn(source, field))) {
		collector.add('body', VALIDATION_CODES.REQUIRED);
	}

	const payload: UpdateBioLinkPayload = {};

	if (Object.hasOwn(source, 'title')) {
		const title = readStringField(source, 'title', collector, {
			required: true,
			maxLength: BIO_LINK_TITLE_MAX_LENGTH,
		});
		if (title !== undefined) payload.title = title;
	}

	if (Object.hasOwn(source, 'destinationUrl')) {
		const rawUrl = readStringField(source, 'destinationUrl', collector, {
			required: true,
			maxLength: BIO_LINK_URL_MAX_LENGTH,
		});
		if (rawUrl !== undefined) {
			const destinationUrl = validateDestination(rawUrl, collector);
			if (destinationUrl) payload.destinationUrl = destinationUrl;
		}
	}

	if (Object.hasOwn(source, 'icon')) {
		const icon = validateIcon(source.icon, collector);
		if (icon) payload.icon = icon;
	}

	if (Object.hasOwn(source, 'isActive')) {
		if (typeof source.isActive !== 'boolean') {
			collector.add('isActive', VALIDATION_CODES.TYPE);
		} else {
			payload.isActive = source.isActive;
		}
	}

	if (Object.hasOwn(source, 'sortOrder')) {
		const raw = source.sortOrder;
		if (
			typeof raw !== 'number' ||
			!Number.isInteger(raw) ||
			raw < 0
		) {
			collector.add('sortOrder', VALIDATION_CODES.OUT_OF_RANGE);
		} else {
			payload.sortOrder = raw;
		}
	}

	collector.throwIfInvalid();
	return payload;
}
