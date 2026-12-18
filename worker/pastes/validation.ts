import { API_ERROR_CODES } from '../../src/shared/api';
import type { MemberTier } from '../../src/shared/membership';
import {
	PASTE_EXPIRATION_DURATIONS_MS,
	getPasteLimitBytes,
	isPasteContentType,
	isPasteExpirationOption,
	isPasteLanguageId,
	isPasteVisibility,
	PASTE_LIMITS,
	type PasteAccountType,
	type PasteContentType,
	type PasteExpirationOption,
	type PasteLanguageId,
	type PasteVisibility,
} from '../../src/shared/pastes';
import { ApiProblem } from '../http/problem';
import {
	requireObject,
	ValidationCollector,
	VALIDATION_CODES,
} from '../http/validation';
import { readOptionalPassword } from '../access/validation';

export interface CreatePastePayload {
	title: string;
	content: string;
	contentType: PasteContentType;
	syntaxLanguage: PasteLanguageId;
	visibility: PasteVisibility;
	expiresAt: string | null;
	password?: string;
}

export interface UpdatePastePayload {
	title?: string;
	content?: string;
	contentType?: PasteContentType;
	syntaxLanguage?: PasteLanguageId;
	visibility?: PasteVisibility;
	expiresAt?: string | null;
	password?: string;
	clearPassword?: boolean;
}

export interface PasteValidationOptions {
	nowMs?: number;
	accountType: PasteAccountType;
	membership?: MemberTier;
}

const MAX_CUSTOM_EXPIRATION_MS = PASTE_LIMITS.customExpirationMaxDays * 24 * 60 * 60 * 1000;

function requireObjectOrThrow(body: unknown, collector: ValidationCollector): Record<string, unknown> {
	const source = requireObject(body, collector);
	if (!source) {
		collector.throwIfInvalid();
		throw new Error('Validation collector did not throw');
	}
	return source;
}

function defaultLanguageFor(contentType: PasteContentType): PasteLanguageId {
	return contentType === 'markdown' ? 'markdown' : 'plaintext';
}

function validateContent(
	raw: unknown,
	collector: ValidationCollector,
	options: PasteValidationOptions,
	required: boolean,
): string | undefined {
	if (raw === undefined || raw === null) {
		if (required) collector.add('content', VALIDATION_CODES.REQUIRED);
		return undefined;
	}
	if (typeof raw !== 'string') {
		collector.add('content', VALIDATION_CODES.TYPE);
		return undefined;
	}
	if (raw.length < PASTE_LIMITS.contentMinLength) {
		collector.add('content', VALIDATION_CODES.TOO_SHORT, {
			min: PASTE_LIMITS.contentMinLength,
		});
		return undefined;
	}

	const limitBytes = getPasteLimitBytes(options.accountType, options.membership);
	const byteLength = new TextEncoder().encode(raw).byteLength;
	if (byteLength > limitBytes) {
		throw new ApiProblem(413, API_ERROR_CODES.PASTE_TOO_LARGE, {
			params: {
				accountType: options.accountType,
				limitBytes,
				maxBytes: limitBytes,
			},
		});
	}
	return raw;
}

function validateTitle(raw: unknown, collector: ValidationCollector): string | undefined {
	if (raw === undefined || raw === null) return '';
	if (typeof raw !== 'string') {
		collector.add('title', VALIDATION_CODES.TYPE);
		return undefined;
	}
	const trimmed = raw.trim();
	if (trimmed.length > PASTE_LIMITS.titleMaxLength) {
		collector.add('title', VALIDATION_CODES.TOO_LONG, {
			max: PASTE_LIMITS.titleMaxLength,
		});
		return undefined;
	}
	return trimmed;
}

function validateContentType(
	raw: unknown,
	collector: ValidationCollector,
): PasteContentType | undefined {
	if (raw === undefined || raw === null) return 'plain';
	if (!isPasteContentType(raw)) {
		collector.add('contentType', VALIDATION_CODES.UNSUPPORTED_CONTENT_TYPE);
		return undefined;
	}
	return raw;
}

function validateVisibility(
	raw: unknown,
	collector: ValidationCollector,
): PasteVisibility | undefined {
	if (raw === undefined || raw === null) return 'unlisted';
	if (!isPasteVisibility(raw)) {
		collector.add('visibility', VALIDATION_CODES.UNSUPPORTED_VISIBILITY);
		return undefined;
	}
	return raw;
}

function validateLanguage(
	raw: unknown,
	contentType: PasteContentType,
	collector: ValidationCollector,
): PasteLanguageId | undefined {
	if (raw === undefined || raw === null) return defaultLanguageFor(contentType);
	if (!isPasteLanguageId(raw)) {
		collector.add('syntaxLanguage', VALIDATION_CODES.UNSUPPORTED_LANGUAGE);
		return undefined;
	}
	return raw;
}

function parseCustomExpiry(
	raw: unknown,
	nowMs: number,
	collector: ValidationCollector,
): string | null | undefined {
	if (raw === undefined) {
		collector.add('expiresAt', VALIDATION_CODES.REQUIRED);
		return undefined;
	}
	if (raw === null) {
		collector.add('expiresAt', VALIDATION_CODES.REQUIRED);
		return undefined;
	}
	if (typeof raw !== 'string') {
		collector.add('expiresAt', VALIDATION_CODES.TYPE);
		return undefined;
	}
	const trimmed = raw.trim();
	if (trimmed.length === 0) {
		collector.add('expiresAt', VALIDATION_CODES.REQUIRED);
		return undefined;
	}
	const parsed = Date.parse(trimmed);
	if (Number.isNaN(parsed)) {
		collector.add('expiresAt', VALIDATION_CODES.INVALID_EXPIRATION);
		return undefined;
	}
	if (parsed <= nowMs) {
		collector.add('expiresAt', VALIDATION_CODES.MUST_BE_FUTURE);
		return undefined;
	}
	if (parsed > nowMs + MAX_CUSTOM_EXPIRATION_MS) {
		collector.add('expiresAt', VALIDATION_CODES.INVALID_EXPIRATION, {
			maxDays: PASTE_LIMITS.customExpirationMaxDays,
		});
		return undefined;
	}
	return new Date(parsed).toISOString();
}

function resolveExpiration(
	source: Record<string, unknown>,
	nowMs: number,
	collector: ValidationCollector,
): { provided: boolean; value: string | null | undefined } {
	const hasExpiration = Object.hasOwn(source, 'expiration');
	const hasExpiresAt = Object.hasOwn(source, 'expiresAt');
	if (!hasExpiration && !hasExpiresAt) {
		return { provided: false, value: undefined };
	}

	let option: PasteExpirationOption = 'never';
	if (hasExpiration) {
		const rawOption = source.expiration;
		if (!isPasteExpirationOption(rawOption)) {
			collector.add('expiration', VALIDATION_CODES.INVALID_EXPIRATION);
			return { provided: true, value: undefined };
		}
		option = rawOption;
	} else if (source.expiresAt !== null) {
		// `expiresAt` without an explicit preset is treated as a custom expiry.
		option = 'custom';
	}

	if (option === 'never') {
		if (hasExpiresAt && source.expiresAt !== null && source.expiresAt !== undefined && source.expiresAt !== '') {
			collector.add('expiresAt', VALIDATION_CODES.INVALID_EXPIRATION);
			return { provided: true, value: undefined };
		}
		return { provided: true, value: null };
	}

	if (option === 'custom') {
		const custom = parseCustomExpiry(
			hasExpiresAt ? source.expiresAt : undefined,
			nowMs,
			collector,
		);
		return { provided: true, value: custom };
	}

	if (hasExpiresAt && source.expiresAt !== undefined && source.expiresAt !== null) {
		collector.add('expiresAt', VALIDATION_CODES.INVALID_EXPIRATION);
		return { provided: true, value: undefined };
	}
	const duration = PASTE_EXPIRATION_DURATIONS_MS[option];
	return { provided: true, value: new Date(nowMs + duration).toISOString() };
}

export function parseCreatePastePayload(
	body: unknown,
	options: PasteValidationOptions,
): CreatePastePayload {
	const nowMs = options.nowMs ?? Date.now();
	const collector = new ValidationCollector();
	const source = requireObjectOrThrow(body, collector);

	const title = validateTitle(source.title, collector) ?? '';
	const content = validateContent(source.content, collector, options, true) ?? '';
	const contentType = validateContentType(source.contentType, collector) ?? 'plain';
	const visibility = validateVisibility(source.visibility, collector) ?? 'unlisted';
	const syntaxLanguage =
		validateLanguage(source.syntaxLanguage, contentType, collector) ?? defaultLanguageFor(contentType);
	const expiration = resolveExpiration(source, nowMs, collector);
	const expiresAt = expiration.provided ? (expiration.value ?? null) : null;
	const password = readOptionalPassword(source, collector);

	collector.throwIfInvalid();
	if (options.accountType === 'guest' && visibility !== 'unlisted') {
		throw new ApiProblem(403, API_ERROR_CODES.PASTE_GUEST_VISIBILITY_FORBIDDEN);
	}

	return {
		title,
		content,
		contentType,
		visibility,
		syntaxLanguage,
		expiresAt,
		...(password !== undefined ? { password } : {}),
	};
}

export function parseUpdatePastePayload(
	body: unknown,
	options: PasteValidationOptions,
): UpdatePastePayload {
	const nowMs = options.nowMs ?? Date.now();
	const collector = new ValidationCollector();
	const source = requireObjectOrThrow(body, collector);

	const hasTitle = Object.hasOwn(source, 'title');
	const hasContent = Object.hasOwn(source, 'content');
	const hasContentType = Object.hasOwn(source, 'contentType');
	const hasVisibility = Object.hasOwn(source, 'visibility');
	const hasLanguage = Object.hasOwn(source, 'syntaxLanguage');
	const hasExpiration = Object.hasOwn(source, 'expiration');
	const hasExpiresAt = Object.hasOwn(source, 'expiresAt');
	const hasPassword = Object.hasOwn(source, 'password');
	const hasClearPassword = Object.hasOwn(source, 'clearPassword');

	if (
		!hasTitle &&
		!hasContent &&
		!hasContentType &&
		!hasVisibility &&
		!hasLanguage &&
		!hasExpiration &&
		!hasExpiresAt &&
		!hasPassword &&
		!hasClearPassword
	) {
		collector.add('body', VALIDATION_CODES.REQUIRED);
	}

	const payload: UpdatePastePayload = {};

	if (hasTitle) {
		const title = validateTitle(source.title, collector);
		if (title !== undefined) payload.title = title;
	}
	if (hasContent) {
		const content = validateContent(source.content, collector, options, true);
		if (content !== undefined) payload.content = content;
	}
	if (hasContentType) {
		if (!isPasteContentType(source.contentType)) {
			collector.add('contentType', VALIDATION_CODES.UNSUPPORTED_CONTENT_TYPE);
		} else {
			payload.contentType = source.contentType;
		}
	}
	if (hasVisibility) {
		if (!isPasteVisibility(source.visibility)) {
			collector.add('visibility', VALIDATION_CODES.UNSUPPORTED_VISIBILITY);
		} else {
			payload.visibility = source.visibility;
		}
	}
	if (hasLanguage) {
		// A concrete content type is needed only if the language itself is valid;
		// the service normalizes defaults when the content type changes alone.
		if (!isPasteLanguageId(source.syntaxLanguage)) {
			collector.add('syntaxLanguage', VALIDATION_CODES.UNSUPPORTED_LANGUAGE);
		} else {
			payload.syntaxLanguage = source.syntaxLanguage;
		}
	}
	if (hasExpiration || hasExpiresAt) {
		const expiration = resolveExpiration(source, nowMs, collector);
		if (expiration.value !== undefined) payload.expiresAt = expiration.value;
	}
	const password = readOptionalPassword(source, collector);
	if (password !== undefined) payload.password = password;
	if (hasClearPassword) {
		if (typeof source.clearPassword !== 'boolean') {
			collector.add('clearPassword', VALIDATION_CODES.TYPE);
		} else {
			payload.clearPassword = source.clearPassword;
		}
	}
	if (payload.clearPassword === true && password !== undefined) {
		collector.add('password', VALIDATION_CODES.CONFLICT);
	}

	collector.throwIfInvalid();
	if (
		options.accountType === 'guest' &&
		payload.visibility !== undefined &&
		payload.visibility !== 'unlisted'
	) {
		throw new ApiProblem(403, API_ERROR_CODES.PASTE_GUEST_VISIBILITY_FORBIDDEN);
	}

	return payload;
}
