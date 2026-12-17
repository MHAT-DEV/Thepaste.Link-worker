import type { ApiFailure, ApiSuccess, ApiResponse } from '../../src/shared/api';
import type { ApiProblem } from './problem';
import { applySecurityHeaders } from './security';

function jsonApiResponse<T>(
	payload: ApiResponse<T>,
	status: number,
	requestId: string,
	extraHeaders?: HeadersInit,
): Response {
	const headers = new Headers(extraHeaders);
	headers.set('Content-Type', 'application/json; charset=utf-8');
	if (!headers.has('Cache-Control')) {
		headers.set('Cache-Control', 'no-store');
	}
	const response = new Response(JSON.stringify(payload), { status, headers });
	return applySecurityHeaders(response, 'api', requestId);
}

export function successResponse<T>(
	data: T,
	requestId: string,
	options: { status?: number; headers?: HeadersInit } = {},
): Response {
	const payload: ApiSuccess<T> = {
		ok: true,
		data,
		meta: { requestId },
	};
	return jsonApiResponse(payload, options.status ?? 200, requestId, options.headers);
}

export function failureResponse(problem: ApiProblem, requestId: string): Response {
	const error: ApiFailure['error'] = { code: problem.code };
	if (problem.params) error.params = problem.params;
	if (problem.issues) error.issues = problem.issues;
	const payload: ApiFailure = {
		ok: false,
		error,
		meta: { requestId },
	};
	return jsonApiResponse(payload, problem.status, requestId, problem.headers);
}
