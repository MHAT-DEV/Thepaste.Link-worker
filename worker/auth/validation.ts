import {
	AUTH_EMAIL_MAX_LENGTH,
	AUTH_EMAIL_PATTERN,
	AUTH_PASSWORD_MAX_LENGTH,
	AUTH_PASSWORD_MIN_LENGTH,
	AUTH_PASSWORD_NON_WHITESPACE_PATTERN,
	AUTH_USERNAME_MAX_LENGTH,
	AUTH_USERNAME_MIN_LENGTH,
	AUTH_USERNAME_PATTERN,
	AUTH_VALIDATION_CODES,
	normalizeEmail,
	normalizeIdentifier,
	normalizeUsername,
} from '../../src/shared/auth';
import { readStringField, requireObject, ValidationCollector } from '../http/validation';

export interface RegisterPayload {
	username: string;
	email: string;
	password: string;
}

export interface LoginPayload {
	identifier: string;
	password: string;
}

export interface PasswordChangePayload {
	currentPassword: string;
	newPassword: string;
}

function requireObjectOrThrow(body: unknown, collector: ValidationCollector): Record<string, unknown> {
	const source = requireObject(body, collector);
	if (!source) {
		collector.throwIfInvalid();
		throw new Error('Validation collector did not throw');
	}
	return source;
}

export function parseRegisterPayload(body: unknown): RegisterPayload {
	const collector = new ValidationCollector();
	const source = requireObjectOrThrow(body, collector);

	const rawUsername = readStringField(source, 'username', collector, {
		required: true,
		minLength: AUTH_USERNAME_MIN_LENGTH,
		maxLength: AUTH_USERNAME_MAX_LENGTH,
		pattern: AUTH_USERNAME_PATTERN,
	});
	const rawEmail = readStringField(source, 'email', collector, {
		required: true,
		maxLength: AUTH_EMAIL_MAX_LENGTH,
		pattern: AUTH_EMAIL_PATTERN,
	});
	const password = readStringField(source, 'password', collector, {
		required: true,
		trim: false,
		minLength: AUTH_PASSWORD_MIN_LENGTH,
		maxLength: AUTH_PASSWORD_MAX_LENGTH,
		pattern: AUTH_PASSWORD_NON_WHITESPACE_PATTERN,
	});
	collector.throwIfInvalid();

	return {
		username: normalizeUsername(rawUsername ?? ''),
		email: normalizeEmail(rawEmail ?? ''),
		password: password ?? '',
	};
}

export function parseLoginPayload(body: unknown): LoginPayload {
	const collector = new ValidationCollector();
	const source = requireObjectOrThrow(body, collector);

	const rawIdentifier = readStringField(source, 'identifier', collector, {
		required: true,
		maxLength: AUTH_EMAIL_MAX_LENGTH,
	});
	const password = readStringField(source, 'password', collector, {
		required: true,
		trim: false,
		maxLength: AUTH_PASSWORD_MAX_LENGTH,
	});
	collector.throwIfInvalid();

	return {
		identifier: normalizeIdentifier(rawIdentifier ?? ''),
		password: password ?? '',
	};
}

export function parsePasswordChangePayload(body: unknown): PasswordChangePayload {
	const collector = new ValidationCollector();
	const source = requireObjectOrThrow(body, collector);

	const currentPassword = readStringField(source, 'currentPassword', collector, {
		required: true,
		trim: false,
		maxLength: AUTH_PASSWORD_MAX_LENGTH,
	});
	const newPassword = readStringField(source, 'newPassword', collector, {
		required: true,
		trim: false,
		minLength: AUTH_PASSWORD_MIN_LENGTH,
		maxLength: AUTH_PASSWORD_MAX_LENGTH,
		pattern: AUTH_PASSWORD_NON_WHITESPACE_PATTERN,
	});
	if (
		typeof currentPassword === 'string' &&
		typeof newPassword === 'string' &&
		newPassword === currentPassword
	) {
		collector.add('newPassword', AUTH_VALIDATION_CODES.SAME_PASSWORD);
	}
	collector.throwIfInvalid();

	return {
		currentPassword: currentPassword ?? '',
		newPassword: newPassword ?? '',
	};
}

export { AUTH_VALIDATION_CODES };
