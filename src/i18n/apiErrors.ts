import type { TFunction } from 'i18next';
import type { ApiErrorParams, ErrorCode } from '../shared/api';
import type { ValidationIssue } from '../shared/api';

export const API_ERROR_TRANSLATION_KEYS = {
	API_NOT_FOUND: 'errors.api.API_NOT_FOUND',
	METHOD_NOT_ALLOWED: 'errors.api.METHOD_NOT_ALLOWED',
	INVALID_JSON: 'errors.api.INVALID_JSON',
	UNSUPPORTED_MEDIA_TYPE: 'errors.api.UNSUPPORTED_MEDIA_TYPE',
	PAYLOAD_TOO_LARGE: 'errors.api.PAYLOAD_TOO_LARGE',
	VALIDATION_FAILED: 'errors.api.VALIDATION_FAILED',
	INTERNAL_ERROR: 'errors.api.INTERNAL_ERROR',
	USERNAME_TAKEN: 'errors.api.USERNAME_TAKEN',
	EMAIL_TAKEN: 'errors.api.EMAIL_TAKEN',
	INVALID_CREDENTIALS: 'errors.api.INVALID_CREDENTIALS',
	CURRENT_PASSWORD_INCORRECT: 'errors.api.CURRENT_PASSWORD_INCORRECT',
	UNAUTHENTICATED: 'errors.api.UNAUTHENTICATED',
	ACCOUNT_DISABLED: 'errors.api.ACCOUNT_DISABLED',
	CSRF_INVALID: 'errors.api.CSRF_INVALID',
	RATE_LIMITED: 'errors.api.RATE_LIMITED',
	LINK_NOT_FOUND: 'errors.api.LINK_NOT_FOUND',
	ALIAS_TAKEN: 'errors.api.ALIAS_TAKEN',
	DAILY_QUOTA_EXCEEDED: 'errors.api.DAILY_QUOTA_EXCEEDED',
	BIO_NOT_FOUND: 'errors.api.BIO_NOT_FOUND',
	BIO_LINK_NOT_FOUND: 'errors.api.BIO_LINK_NOT_FOUND',
	BIO_PAGE_EXISTS: 'errors.api.BIO_PAGE_EXISTS',
	PASTE_NOT_FOUND: 'errors.api.PASTE_NOT_FOUND',
	PASTE_EXPIRED: 'errors.api.PASTE_EXPIRED',
	PASTE_TOO_LARGE: 'errors.api.PASTE_TOO_LARGE',
	PASTE_GUEST_VISIBILITY_FORBIDDEN: 'errors.api.PASTE_GUEST_VISIBILITY_FORBIDDEN',
	PASSWORD_REQUIRED: 'errors.api.PASSWORD_REQUIRED',
	INVALID_PASSWORD: 'errors.api.INVALID_PASSWORD',
	BIO_PAGE_LIMIT_REACHED: 'errors.api.BIO_PAGE_LIMIT_REACHED',
	AVATAR_DAILY_LIMIT_REACHED: 'errors.api.AVATAR_DAILY_LIMIT_REACHED',
	PASSWORD_CHANGE_REQUIRED: 'errors.api.PASSWORD_CHANGE_REQUIRED',
	ADMIN_BOOTSTRAP_UNAVAILABLE: 'errors.api.ADMIN_BOOTSTRAP_UNAVAILABLE',
	ADMIN_BOOTSTRAP_ALREADY_CLAIMED: 'errors.api.ADMIN_BOOTSTRAP_ALREADY_CLAIMED',
	ADMIN_USER_NOT_FOUND: 'errors.api.ADMIN_USER_NOT_FOUND',
	FORBIDDEN: 'errors.api.FORBIDDEN',
	APPEAL_NOT_FOUND: 'errors.api.APPEAL_NOT_FOUND',
	APPEAL_INVALID_TRANSITION: 'errors.api.APPEAL_INVALID_TRANSITION',
	APPEAL_VERIFICATION_REQUIRED: 'errors.api.APPEAL_VERIFICATION_REQUIRED',
	APPEAL_VERIFICATION_FAILED: 'errors.api.APPEAL_VERIFICATION_FAILED',
	APPEAL_CONFLICT: 'errors.api.APPEAL_CONFLICT',
	FEEDBACK_NOT_FOUND: 'errors.api.FEEDBACK_NOT_FOUND',
	FEEDBACK_DUPLICATE: 'errors.api.FEEDBACK_DUPLICATE',
	FEEDBACK_COMMENT_NOT_FOUND: 'errors.api.FEEDBACK_COMMENT_NOT_FOUND',
	NETWORK_ERROR: 'errors.api.NETWORK_ERROR',
	INVALID_RESPONSE: 'errors.api.INVALID_RESPONSE',
	UNKNOWN: 'errors.api.UNKNOWN',
} as const satisfies Record<ErrorCode, string>;

export const VALIDATION_TRANSLATION_KEYS = {
	REQUIRED: 'errors.validation.REQUIRED',
	TYPE: 'errors.validation.TYPE',
	TOO_SHORT: 'errors.validation.TOO_SHORT',
	TOO_LONG: 'errors.validation.TOO_LONG',
	PATTERN: 'errors.validation.PATTERN',
	INVALID_URL: 'errors.validation.INVALID_URL',
	UNSAFE_URL: 'errors.validation.UNSAFE_URL',
	RESERVED: 'errors.validation.RESERVED',
	MUST_BE_FUTURE: 'errors.validation.MUST_BE_FUTURE',
	SAME_PASSWORD: 'errors.validation.SAME_PASSWORD',
	PASSWORD_MISMATCH: 'errors.validation.PASSWORD_MISMATCH',
	UNSUPPORTED_THEME: 'errors.validation.UNSUPPORTED_THEME',
	UNSUPPORTED_COLOR: 'errors.validation.UNSUPPORTED_COLOR',
	UNSUPPORTED_ICON: 'errors.validation.UNSUPPORTED_ICON',
	INVALID_IMAGE: 'errors.validation.INVALID_IMAGE',
	LIMIT_REACHED: 'errors.validation.LIMIT_REACHED',
	OUT_OF_RANGE: 'errors.validation.OUT_OF_RANGE',
	UNSUPPORTED_CONTENT_TYPE: 'errors.validation.UNSUPPORTED_CONTENT_TYPE',
	UNSUPPORTED_VISIBILITY: 'errors.validation.UNSUPPORTED_VISIBILITY',
	UNSUPPORTED_LANGUAGE: 'errors.validation.UNSUPPORTED_LANGUAGE',
	INVALID_EXPIRATION: 'errors.validation.INVALID_EXPIRATION',
	TOO_LARGE: 'errors.validation.TOO_LARGE',
	CONFLICT: 'errors.validation.CONFLICT',
} as const;

export function getApiErrorTranslationKey(code: string | null | undefined): string {
	if (code && code in API_ERROR_TRANSLATION_KEYS) {
		return API_ERROR_TRANSLATION_KEYS[code as ErrorCode];
	}
	return API_ERROR_TRANSLATION_KEYS.UNKNOWN;
}

export function translateApiError(
	t: TFunction,
	code: string | null | undefined,
	params?: ApiErrorParams,
): string {
	const key = getApiErrorTranslationKey(code);
	const fallback = t(API_ERROR_TRANSLATION_KEYS.UNKNOWN) as string;
	return t(key, { ...params, defaultValue: fallback }) as string;
}

export function translateValidationIssue(t: TFunction, issue: ValidationIssue): string {
	const key =
		VALIDATION_TRANSLATION_KEYS[issue.code as keyof typeof VALIDATION_TRANSLATION_KEYS] ??
		VALIDATION_TRANSLATION_KEYS.PATTERN;
	return t(key, { ...issue.params }) as string;
}
