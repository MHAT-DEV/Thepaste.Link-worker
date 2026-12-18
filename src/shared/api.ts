/**
 * Shared API contract used by the Worker and the browser client.
 *
 * Responses always use one of two envelopes:
 *   { ok: true,  data: T,      meta: { requestId } }
 *   { ok: false, error: { code, params?, issues? }, meta: { requestId } }
 *
 * `code` values are stable, language-neutral identifiers. The frontend is
 * responsible for translating them.
 */

export const API_ERROR_CODES = {
	API_NOT_FOUND: 'API_NOT_FOUND',
	METHOD_NOT_ALLOWED: 'METHOD_NOT_ALLOWED',
	INVALID_JSON: 'INVALID_JSON',
	UNSUPPORTED_MEDIA_TYPE: 'UNSUPPORTED_MEDIA_TYPE',
	PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
	VALIDATION_FAILED: 'VALIDATION_FAILED',
	INTERNAL_ERROR: 'INTERNAL_ERROR',
	USERNAME_TAKEN: 'USERNAME_TAKEN',
	EMAIL_TAKEN: 'EMAIL_TAKEN',
	INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
	CURRENT_PASSWORD_INCORRECT: 'CURRENT_PASSWORD_INCORRECT',
	UNAUTHENTICATED: 'UNAUTHENTICATED',
	ACCOUNT_DISABLED: 'ACCOUNT_DISABLED',
	CSRF_INVALID: 'CSRF_INVALID',
	RATE_LIMITED: 'RATE_LIMITED',
	LINK_NOT_FOUND: 'LINK_NOT_FOUND',
	ALIAS_TAKEN: 'ALIAS_TAKEN',
	DAILY_QUOTA_EXCEEDED: 'DAILY_QUOTA_EXCEEDED',
	BIO_NOT_FOUND: 'BIO_NOT_FOUND',
	BIO_LINK_NOT_FOUND: 'BIO_LINK_NOT_FOUND',
	BIO_PAGE_EXISTS: 'BIO_PAGE_EXISTS',
	PASTE_NOT_FOUND: 'PASTE_NOT_FOUND',
	PASTE_EXPIRED: 'PASTE_EXPIRED',
	PASTE_TOO_LARGE: 'PASTE_TOO_LARGE',
	PASTE_GUEST_VISIBILITY_FORBIDDEN: 'PASTE_GUEST_VISIBILITY_FORBIDDEN',
	PASSWORD_REQUIRED: 'PASSWORD_REQUIRED',
	INVALID_PASSWORD: 'INVALID_PASSWORD',
	BIO_PAGE_LIMIT_REACHED: 'BIO_PAGE_LIMIT_REACHED',
	AVATAR_DAILY_LIMIT_REACHED: 'AVATAR_DAILY_LIMIT_REACHED',
	PASSWORD_CHANGE_REQUIRED: 'PASSWORD_CHANGE_REQUIRED',
	ADMIN_BOOTSTRAP_UNAVAILABLE: 'ADMIN_BOOTSTRAP_UNAVAILABLE',
	ADMIN_BOOTSTRAP_ALREADY_CLAIMED: 'ADMIN_BOOTSTRAP_ALREADY_CLAIMED',
	ADMIN_USER_NOT_FOUND: 'ADMIN_USER_NOT_FOUND',
	FORBIDDEN: 'FORBIDDEN',
	APPEAL_NOT_FOUND: 'APPEAL_NOT_FOUND',
	APPEAL_INVALID_TRANSITION: 'APPEAL_INVALID_TRANSITION',
	APPEAL_VERIFICATION_REQUIRED: 'APPEAL_VERIFICATION_REQUIRED',
	APPEAL_VERIFICATION_FAILED: 'APPEAL_VERIFICATION_FAILED',
	APPEAL_CONFLICT: 'APPEAL_CONFLICT',
	FEEDBACK_NOT_FOUND: 'FEEDBACK_NOT_FOUND',
	FEEDBACK_DUPLICATE: 'FEEDBACK_DUPLICATE',
	FEEDBACK_COMMENT_NOT_FOUND: 'FEEDBACK_COMMENT_NOT_FOUND',
} as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[keyof typeof API_ERROR_CODES];

export const CLIENT_ERROR_CODES = {
	NETWORK_ERROR: 'NETWORK_ERROR',
	INVALID_RESPONSE: 'INVALID_RESPONSE',
	UNKNOWN: 'UNKNOWN',
} as const;

export type ClientErrorCode = (typeof CLIENT_ERROR_CODES)[keyof typeof CLIENT_ERROR_CODES];
export type ErrorCode = ApiErrorCode | ClientErrorCode;

export type ApiErrorParams = Record<string, string | number>;

export interface ApiMeta {
	requestId: string;
}

export interface ValidationIssue {
	path: string;
	code: string;
	params?: ApiErrorParams;
}

export interface ApiSuccess<T> {
	ok: true;
	data: T;
	meta: ApiMeta;
}

export interface ApiErrorPayload {
	code: ApiErrorCode;
	params?: ApiErrorParams;
	issues?: ValidationIssue[];
}

export interface ApiFailure {
	ok: false;
	error: ApiErrorPayload;
	meta: ApiMeta;
}

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

export interface HealthData {
	status: 'ok';
	service: string;
	version: string;
	time: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasMeta(value: Record<string, unknown>): value is { meta: { requestId: string } } {
	return isRecord(value.meta) && typeof value.meta.requestId === 'string' && value.meta.requestId.length > 0;
}

export function isApiSuccess<T>(value: unknown): value is ApiSuccess<T> {
	return isRecord(value) && value.ok === true && 'data' in value && hasMeta(value);
}

export function isApiFailure(value: unknown): value is ApiFailure {
	return (
		isRecord(value) &&
		value.ok === false &&
		isRecord(value.error) &&
		typeof value.error.code === 'string' &&
		hasMeta(value)
	);
}

export function isHealthData(value: unknown): value is HealthData {
	return (
		isRecord(value) &&
		value.status === 'ok' &&
		typeof value.service === 'string' &&
		typeof value.version === 'string' &&
		typeof value.time === 'string' &&
		!Number.isNaN(Date.parse(value.time))
	);
}
