import {
	API_ERROR_CODES,
	type ApiErrorParams,
	type ValidationIssue,
} from '../../src/shared/api';
import { ApiProblem, validationProblem } from './problem';

export const VALIDATION_CODES = {
	REQUIRED: 'REQUIRED',
	TYPE: 'TYPE',
	TOO_SHORT: 'TOO_SHORT',
	TOO_LONG: 'TOO_LONG',
	PATTERN: 'PATTERN',
	INVALID_URL: 'INVALID_URL',
	UNSAFE_URL: 'UNSAFE_URL',
	RESERVED: 'RESERVED',
	MUST_BE_FUTURE: 'MUST_BE_FUTURE',
	UNSUPPORTED_THEME: 'UNSUPPORTED_THEME',
	UNSUPPORTED_COLOR: 'UNSUPPORTED_COLOR',
	UNSUPPORTED_ICON: 'UNSUPPORTED_ICON',
	INVALID_IMAGE: 'INVALID_IMAGE',
	LIMIT_REACHED: 'LIMIT_REACHED',
	OUT_OF_RANGE: 'OUT_OF_RANGE',
	UNSUPPORTED_CONTENT_TYPE: 'UNSUPPORTED_CONTENT_TYPE',
	UNSUPPORTED_VISIBILITY: 'UNSUPPORTED_VISIBILITY',
	UNSUPPORTED_LANGUAGE: 'UNSUPPORTED_LANGUAGE',
	INVALID_EXPIRATION: 'INVALID_EXPIRATION',
	CONFLICT: 'CONFLICT',
	UNSUPPORTED_CATEGORY: 'UNSUPPORTED_CATEGORY',
	UNSUPPORTED_STATUS: 'UNSUPPORTED_STATUS',
	UNSUPPORTED_PRIORITY: 'UNSUPPORTED_PRIORITY',
	UNSUPPORTED_LABEL: 'UNSUPPORTED_LABEL',
	INVALID_EMAIL: 'INVALID_EMAIL',
	INVALID_EVIDENCE_URL: 'INVALID_EVIDENCE_URL',
} as const;

export class ValidationCollector {
	private readonly items: ValidationIssue[] = [];

	add(path: string, code: string, params?: ApiErrorParams): void {
		const issue: ValidationIssue = { path, code };
		if (params) issue.params = params;
		this.items.push(issue);
	}

	get hasIssues(): boolean {
		return this.items.length > 0;
	}

	get issues(): ValidationIssue[] {
		return [...this.items];
	}

	throwIfInvalid(): void {
		if (this.items.length > 0) {
			throw validationProblem(this.issues);
		}
	}
}

const JSON_CONTENT_TYPE = /^application\/(?:[a-z0-9!#$&^_.+-]+\+)?json(?:\s*;|$)/i;

export function isJsonContentType(value: string | null): boolean {
	return value !== null && JSON_CONTENT_TYPE.test(value.trim());
}

export interface ReadJsonBodyOptions {
	maxBytes?: number;
}

export const DEFAULT_MAX_JSON_BYTES = 64 * 1024;

export async function readJsonBody(request: Request, options: ReadJsonBodyOptions = {}): Promise<unknown> {
	const maxBytes = options.maxBytes ?? DEFAULT_MAX_JSON_BYTES;
	if (!isJsonContentType(request.headers.get('content-type'))) {
		throw new ApiProblem(415, API_ERROR_CODES.UNSUPPORTED_MEDIA_TYPE);
	}

	const contentLength = request.headers.get('content-length');
	if (contentLength !== null) {
		const declaredBytes = Number(contentLength);
		if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) {
			throw new ApiProblem(413, API_ERROR_CODES.PAYLOAD_TOO_LARGE, { params: { maxBytes } });
		}
	}

	const raw = await request.text();
	if (new TextEncoder().encode(raw).byteLength > maxBytes) {
		throw new ApiProblem(413, API_ERROR_CODES.PAYLOAD_TOO_LARGE, { params: { maxBytes } });
	}
	if (raw.trim().length === 0) {
		throw new ApiProblem(400, API_ERROR_CODES.INVALID_JSON);
	}

	try {
		return JSON.parse(raw) as unknown;
	} catch {
		throw new ApiProblem(400, API_ERROR_CODES.INVALID_JSON);
	}
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function requireObject(
	value: unknown,
	collector: ValidationCollector,
	path = 'body',
): Record<string, unknown> | undefined {
	if (!isPlainObject(value)) {
		collector.add(path, VALIDATION_CODES.TYPE);
		return undefined;
	}
	return value;
}

export interface StringFieldOptions {
	required?: boolean;
	minLength?: number;
	maxLength?: number;
	pattern?: RegExp;
	trim?: boolean;
	path?: string;
}

export function readStringField(
	source: Record<string, unknown>,
	field: string,
	collector: ValidationCollector,
	options: StringFieldOptions = {},
): string | undefined {
	const path = options.path ?? field;
	const raw = source[field];

	if (raw === undefined || raw === null) {
		if (options.required) collector.add(path, VALIDATION_CODES.REQUIRED);
		return undefined;
	}
	if (typeof raw !== 'string') {
		collector.add(path, VALIDATION_CODES.TYPE);
		return undefined;
	}

	const value = options.trim === false ? raw : raw.trim();
	if (value.length === 0) {
		if (options.required) collector.add(path, VALIDATION_CODES.REQUIRED);
		return undefined;
	}

	if (options.minLength !== undefined && value.length < options.minLength) {
		collector.add(path, VALIDATION_CODES.TOO_SHORT, { min: options.minLength });
	}
	if (options.maxLength !== undefined && value.length > options.maxLength) {
		collector.add(path, VALIDATION_CODES.TOO_LONG, { max: options.maxLength });
	}
	if (options.pattern) {
		options.pattern.lastIndex = 0;
		if (!options.pattern.test(value)) {
			collector.add(path, VALIDATION_CODES.PATTERN);
		}
	}
	return value;
}
