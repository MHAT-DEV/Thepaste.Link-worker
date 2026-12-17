import type { ValidationIssue } from '../shared/api';
import {
	LINK_ALIAS_MAX_LENGTH,
	LINK_ALIAS_MIN_LENGTH,
	LINK_ALIAS_PATTERN,
	LINK_VALIDATION_CODES,
	ORIGINAL_URL_MAX_LENGTH,
	normalizeAlias,
	normalizeDestinationUrl,
} from '../shared/links';
import { isReservedRootSegment } from '../shared/routing';

export const LINK_FORM_CODES = {
	REQUIRED: 'REQUIRED',
	TOO_SHORT: 'TOO_SHORT',
	TOO_LONG: 'TOO_LONG',
	PATTERN: 'PATTERN',
	INVALID_URL: LINK_VALIDATION_CODES.INVALID_URL,
	UNSAFE_URL: LINK_VALIDATION_CODES.UNSAFE_URL,
	RESERVED: LINK_VALIDATION_CODES.RESERVED,
} as const;

export interface CreateLinkFormValues {
	url: string;
	alias: string;
}

export function validateDestinationField(value: string): ValidationIssue | null {
	const trimmed = value.trim();
	if (trimmed.length === 0) return { path: 'url', code: LINK_FORM_CODES.REQUIRED };
	if (trimmed.length > ORIGINAL_URL_MAX_LENGTH) {
		return { path: 'url', code: LINK_FORM_CODES.TOO_LONG, params: { max: ORIGINAL_URL_MAX_LENGTH } };
	}
	const result = normalizeDestinationUrl(trimmed);
	if (!result.ok) {
		return {
			path: 'url',
			code:
				result.code === LINK_VALIDATION_CODES.UNSAFE_URL
					? LINK_FORM_CODES.UNSAFE_URL
					: LINK_FORM_CODES.INVALID_URL,
		};
	}
	return null;
}

export function validateAliasField(value: string): ValidationIssue | null {
	const trimmed = value.trim();
	if (trimmed.length === 0) return null;
	if (trimmed.length < LINK_ALIAS_MIN_LENGTH) {
		return { path: 'alias', code: LINK_FORM_CODES.TOO_SHORT, params: { min: LINK_ALIAS_MIN_LENGTH } };
	}
	if (trimmed.length > LINK_ALIAS_MAX_LENGTH) {
		return { path: 'alias', code: LINK_FORM_CODES.TOO_LONG, params: { max: LINK_ALIAS_MAX_LENGTH } };
	}
	const normalized = normalizeAlias(trimmed);
	if (!LINK_ALIAS_PATTERN.test(normalized)) {
		return { path: 'alias', code: LINK_FORM_CODES.PATTERN };
	}
	if (isReservedRootSegment(normalized)) {
		return { path: 'alias', code: LINK_FORM_CODES.RESERVED };
	}
	return null;
}

export function validateCreateLinkForm(values: CreateLinkFormValues): ValidationIssue[] {
	const issues: ValidationIssue[] = [];
	const urlIssue = validateDestinationField(values.url);
	if (urlIssue) issues.push(urlIssue);
	const aliasIssue = validateAliasField(values.alias);
	if (aliasIssue) issues.push(aliasIssue);
	return issues;
}
