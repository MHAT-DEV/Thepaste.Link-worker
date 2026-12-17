import {
	LINK_ALIAS_MAX_LENGTH,
	LINK_ALIAS_MIN_LENGTH,
	LINK_ALIAS_PATTERN,
	LINK_VALIDATION_CODES,
	normalizeAlias,
	normalizeDestinationUrl,
	ORIGINAL_URL_MAX_LENGTH,
	isLinkStatus,
	type LinkStatus,
} from '../../src/shared/links';
import { isReservedRootSegment } from '../../src/shared/routing';
import { readOptionalPassword } from '../access/validation';
import { readStringField, requireObject, ValidationCollector } from '../http/validation';
import { VALIDATION_CODES } from '../http/validation';

export interface CreateLinkPayload {
	url: string;
	alias?: string;
	expiresAt?: string;
	password?: string;
}

export interface UpdateLinkPayload {
	url?: string;
	status?: LinkStatus;
	expiresAt?: string | null;
	password?: string;
	clearPassword?: boolean;
}

function requireObjectOrThrow(body: unknown, collector: ValidationCollector): Record<string, unknown> {
	const source = requireObject(body, collector);
	if (!source) {
		collector.throwIfInvalid();
		throw new Error('Validation collector did not throw');
	}
	return source;
}

function validateDestination(
	value: string,
	path: string,
	collector: ValidationCollector,
): string | undefined {
	const result = normalizeDestinationUrl(value);
	if (!result.ok) {
		collector.add(
			path,
			result.code === LINK_VALIDATION_CODES.UNSAFE_URL ? VALIDATION_CODES.UNSAFE_URL : VALIDATION_CODES.INVALID_URL,
		);
		return undefined;
	}
	return result.url;
}

function validateAlias(
	raw: unknown,
	collector: ValidationCollector,
): string | undefined {
	if (raw === undefined || raw === null) return undefined;
	if (typeof raw !== 'string') {
		collector.add('alias', VALIDATION_CODES.TYPE);
		return undefined;
	}
	const trimmed = raw.trim();
	if (trimmed.length === 0) return undefined;
	if (trimmed.length < LINK_ALIAS_MIN_LENGTH) {
		collector.add('alias', VALIDATION_CODES.TOO_SHORT, { min: LINK_ALIAS_MIN_LENGTH });
	}
	if (trimmed.length > LINK_ALIAS_MAX_LENGTH) {
		collector.add('alias', VALIDATION_CODES.TOO_LONG, { max: LINK_ALIAS_MAX_LENGTH });
	}
	const normalized = normalizeAlias(trimmed);
	if (!LINK_ALIAS_PATTERN.test(normalized)) {
		collector.add('alias', VALIDATION_CODES.PATTERN);
	}
	if (isReservedRootSegment(normalized)) {
		collector.add('alias', VALIDATION_CODES.RESERVED);
	}
	return normalized;
}

function validateExpiry(
	raw: unknown,
	nowMs: number,
	collector: ValidationCollector,
	allowNull: boolean,
): string | null | undefined {
	if (raw === undefined) return undefined;
	if (raw === null) {
		if (allowNull) return null;
		collector.add('expiresAt', VALIDATION_CODES.REQUIRED);
		return undefined;
	}
	if (typeof raw !== 'string') {
		collector.add('expiresAt', VALIDATION_CODES.TYPE);
		return undefined;
	}
	const trimmed = raw.trim();
	if (trimmed.length === 0) {
		if (allowNull) return null;
		collector.add('expiresAt', VALIDATION_CODES.REQUIRED);
		return undefined;
	}
	const parsed = Date.parse(trimmed);
	if (Number.isNaN(parsed)) {
		collector.add('expiresAt', VALIDATION_CODES.PATTERN);
		return undefined;
	}
	if (parsed <= nowMs) {
		collector.add('expiresAt', VALIDATION_CODES.MUST_BE_FUTURE);
		return undefined;
	}
	return new Date(parsed).toISOString();
}

export function parseCreateLinkPayload(body: unknown, nowMs = Date.now()): CreateLinkPayload {
	const collector = new ValidationCollector();
	const source = requireObjectOrThrow(body, collector);

	const rawUrl = readStringField(source, 'url', collector, {
		required: true,
		maxLength: ORIGINAL_URL_MAX_LENGTH,
	});
	const url = rawUrl === undefined ? undefined : validateDestination(rawUrl, 'url', collector);
	const alias = validateAlias(source.alias, collector);
	const expiresAt = validateExpiry(source.expiresAt, nowMs, collector, false);
	const password = readOptionalPassword(source, collector);
	collector.throwIfInvalid();

	return {
		url: url ?? '',
		...(alias ? { alias } : {}),
		...(expiresAt ? { expiresAt } : {}),
		...(password !== undefined ? { password } : {}),
	};
}

export function parseUpdateLinkPayload(body: unknown, nowMs = Date.now()): UpdateLinkPayload {
	const collector = new ValidationCollector();
	const source = requireObjectOrThrow(body, collector);
	const hasUrl = Object.hasOwn(source, 'url');
	const hasStatus = Object.hasOwn(source, 'status');
	const hasExpiresAt = Object.hasOwn(source, 'expiresAt');
	const hasPassword = Object.hasOwn(source, 'password');
	const hasClearPassword = Object.hasOwn(source, 'clearPassword');

	if (!hasUrl && !hasStatus && !hasExpiresAt && !hasPassword && !hasClearPassword) {
		collector.add('body', VALIDATION_CODES.REQUIRED);
	}

	const payload: UpdateLinkPayload = {};

	if (hasUrl) {
		const rawUrl = readStringField(source, 'url', collector, {
			required: true,
			maxLength: ORIGINAL_URL_MAX_LENGTH,
		});
		if (rawUrl !== undefined) {
			const url = validateDestination(rawUrl, 'url', collector);
			if (url) payload.url = url;
		}
	}

	if (hasStatus) {
		const rawStatus = source.status;
		if (typeof rawStatus !== 'string') {
			collector.add('status', VALIDATION_CODES.TYPE);
		} else if (!isLinkStatus(rawStatus)) {
			collector.add('status', VALIDATION_CODES.PATTERN);
		} else {
			payload.status = rawStatus;
		}
	}

	if (hasExpiresAt) {
		const expiresAt = validateExpiry(source.expiresAt, nowMs, collector, true);
		if (expiresAt !== undefined) payload.expiresAt = expiresAt;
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
	return payload;
}
