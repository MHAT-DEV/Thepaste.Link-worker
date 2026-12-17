import {
	API_ERROR_CODES,
	type ApiErrorCode,
	type ApiErrorParams,
	type ValidationIssue,
} from '../../src/shared/api';

export interface ApiProblemOptions {
	params?: ApiErrorParams;
	issues?: ValidationIssue[];
	headers?: HeadersInit;
}

export class ApiProblem extends Error {
	readonly status: number;
	readonly code: ApiErrorCode;
	readonly params?: ApiErrorParams;
	readonly issues?: ValidationIssue[];
	readonly headers?: HeadersInit;

	constructor(status: number, code: ApiErrorCode, options: ApiProblemOptions = {}) {
		super(code);
		this.name = 'ApiProblem';
		this.status = status;
		this.code = code;
		this.params = options.params;
		this.issues = options.issues;
		this.headers = options.headers;
	}
}

export function methodNotAllowed(allow: string[]): ApiProblem {
	return new ApiProblem(405, API_ERROR_CODES.METHOD_NOT_ALLOWED, {
		headers: { Allow: allow.join(', ') },
	});
}

export function validationProblem(issues: ValidationIssue[]): ApiProblem {
	return new ApiProblem(422, API_ERROR_CODES.VALIDATION_FAILED, { issues });
}
