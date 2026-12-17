import type { ValidationIssue } from '../shared/api';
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
} from '../shared/auth';

export const FORM_VALIDATION_CODES = {
	REQUIRED: 'REQUIRED',
	TOO_SHORT: 'TOO_SHORT',
	TOO_LONG: 'TOO_LONG',
	PATTERN: 'PATTERN',
	PASSWORD_MISMATCH: AUTH_VALIDATION_CODES.PASSWORD_MISMATCH,
	SAME_PASSWORD: AUTH_VALIDATION_CODES.SAME_PASSWORD,
} as const;

export type FormFieldMap = Record<string, ValidationIssue>;

export function issuesToFieldMap(issues: readonly ValidationIssue[]): FormFieldMap {
	const map: FormFieldMap = {};
	for (const issue of issues) {
		if (!(issue.path in map)) map[issue.path] = issue;
	}
	return map;
}

function validatePasswordValue(
	value: string,
	path: string,
	issues: ValidationIssue[],
): void {
	if (value.length === 0) {
		issues.push({ path, code: FORM_VALIDATION_CODES.REQUIRED });
		return;
	}
	if (value.length < AUTH_PASSWORD_MIN_LENGTH) {
		issues.push({ path, code: FORM_VALIDATION_CODES.TOO_SHORT, params: { min: AUTH_PASSWORD_MIN_LENGTH } });
	}
	if (value.length > AUTH_PASSWORD_MAX_LENGTH) {
		issues.push({ path, code: FORM_VALIDATION_CODES.TOO_LONG, params: { max: AUTH_PASSWORD_MAX_LENGTH } });
	}
	if (!AUTH_PASSWORD_NON_WHITESPACE_PATTERN.test(value)) {
		issues.push({ path, code: FORM_VALIDATION_CODES.PATTERN });
	}
}

export interface LoginFormValues {
	identifier: string;
	password: string;
}

export function validateLoginForm(values: LoginFormValues): ValidationIssue[] {
	const issues: ValidationIssue[] = [];
	const identifier = values.identifier.trim();
	if (identifier.length === 0) {
		issues.push({ path: 'identifier', code: FORM_VALIDATION_CODES.REQUIRED });
	} else if (identifier.length > AUTH_EMAIL_MAX_LENGTH) {
		issues.push({
			path: 'identifier',
			code: FORM_VALIDATION_CODES.TOO_LONG,
			params: { max: AUTH_EMAIL_MAX_LENGTH },
		});
	}
	if (values.password.length === 0) {
		issues.push({ path: 'password', code: FORM_VALIDATION_CODES.REQUIRED });
	} else if (values.password.length > AUTH_PASSWORD_MAX_LENGTH) {
		issues.push({
			path: 'password',
			code: FORM_VALIDATION_CODES.TOO_LONG,
			params: { max: AUTH_PASSWORD_MAX_LENGTH },
		});
	}
	return issues;
}

export interface RegisterFormValues {
	username: string;
	email: string;
	password: string;
	confirmPassword: string;
}

export function validateRegisterForm(values: RegisterFormValues): ValidationIssue[] {
	const issues: ValidationIssue[] = [];
	const username = values.username.trim();
	if (username.length === 0) {
		issues.push({ path: 'username', code: FORM_VALIDATION_CODES.REQUIRED });
	} else {
		if (username.length < AUTH_USERNAME_MIN_LENGTH) {
			issues.push({ path: 'username', code: FORM_VALIDATION_CODES.TOO_SHORT, params: { min: AUTH_USERNAME_MIN_LENGTH } });
		}
		if (username.length > AUTH_USERNAME_MAX_LENGTH) {
			issues.push({ path: 'username', code: FORM_VALIDATION_CODES.TOO_LONG, params: { max: AUTH_USERNAME_MAX_LENGTH } });
		}
		AUTH_USERNAME_PATTERN.lastIndex = 0;
		if (!AUTH_USERNAME_PATTERN.test(username)) {
			issues.push({ path: 'username', code: FORM_VALIDATION_CODES.PATTERN });
		}
	}

	const email = values.email.trim();
	if (email.length === 0) {
		issues.push({ path: 'email', code: FORM_VALIDATION_CODES.REQUIRED });
	} else {
		if (email.length > AUTH_EMAIL_MAX_LENGTH) {
			issues.push({ path: 'email', code: FORM_VALIDATION_CODES.TOO_LONG, params: { max: AUTH_EMAIL_MAX_LENGTH } });
		}
		AUTH_EMAIL_PATTERN.lastIndex = 0;
		if (!AUTH_EMAIL_PATTERN.test(email)) {
			issues.push({ path: 'email', code: FORM_VALIDATION_CODES.PATTERN });
		}
	}

	validatePasswordValue(values.password, 'password', issues);

	if (values.confirmPassword.length === 0) {
		issues.push({ path: 'confirmPassword', code: FORM_VALIDATION_CODES.REQUIRED });
	} else if (values.password !== values.confirmPassword) {
		issues.push({ path: 'confirmPassword', code: FORM_VALIDATION_CODES.PASSWORD_MISMATCH });
	}
	return issues;
}

export interface PasswordChangeFormValues {
	currentPassword: string;
	newPassword: string;
	confirmNewPassword: string;
}

export function validatePasswordChangeForm(values: PasswordChangeFormValues): ValidationIssue[] {
	const issues: ValidationIssue[] = [];
	if (values.currentPassword.length === 0) {
		issues.push({ path: 'currentPassword', code: FORM_VALIDATION_CODES.REQUIRED });
	} else if (values.currentPassword.length > AUTH_PASSWORD_MAX_LENGTH) {
		issues.push({
			path: 'currentPassword',
			code: FORM_VALIDATION_CODES.TOO_LONG,
			params: { max: AUTH_PASSWORD_MAX_LENGTH },
		});
	}

	validatePasswordValue(values.newPassword, 'newPassword', issues);
	if (
		values.newPassword.length > 0 &&
		values.currentPassword.length > 0 &&
		values.newPassword === values.currentPassword
	) {
		issues.push({ path: 'newPassword', code: FORM_VALIDATION_CODES.SAME_PASSWORD });
	}

	if (values.confirmNewPassword.length === 0) {
		issues.push({ path: 'confirmNewPassword', code: FORM_VALIDATION_CODES.REQUIRED });
	} else if (values.newPassword !== values.confirmNewPassword) {
		issues.push({ path: 'confirmNewPassword', code: FORM_VALIDATION_CODES.PASSWORD_MISMATCH });
	}
	return issues;
}

export function getSafeDashboardRedirect(state: unknown): string {
	if (typeof state !== 'object' || state === null) return '/dashboard';
	const from = (state as { from?: unknown }).from;
	if (typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') && !from.startsWith('/\\')) {
		return from;
	}
	return '/dashboard';
}
