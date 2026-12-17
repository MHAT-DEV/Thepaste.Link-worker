import { AUTH_COOKIE_NAMES } from '../../src/shared/auth';
import { ApiProblem } from '../http/problem';
import { API_ERROR_CODES } from '../../src/shared/api';
import { readCookie, readCsrfHeader, serializeCsrfCookie } from './cookies';
import { generateToken, timingSafeEqualString } from './tokens';

const CSRF_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;

function isValidCsrfToken(value: string | null): value is string {
	return value !== null && CSRF_TOKEN_PATTERN.test(value);
}

export interface CsrfBootstrap {
	token: string;
	cookie: string | null;
}

/**
 * Reuses an existing double-submit CSRF cookie, or creates a fresh one. Called
 * on safe reads such as GET /api/auth/me so a client can bootstrap on first
 * visit without storing tokens in localStorage.
 */
export function ensureCsrfToken(request: Request): CsrfBootstrap {
	const existing = readCookie(request, AUTH_COOKIE_NAMES.csrf);
	if (isValidCsrfToken(existing)) {
		return { token: existing, cookie: null };
	}
	const token = generateToken(32);
	return { token, cookie: serializeCsrfCookie(token) };
}

export function createFreshCsrfToken(): { token: string; cookie: string } {
	const token = generateToken(32);
	return { token, cookie: serializeCsrfCookie(token) };
}

/**
 * Validates a state-changing auth request using:
 * 1. double-submit cookie equality (constant-time comparison),
 * 2. an Origin header that matches the request origin when present,
 * 3. a Sec-Fetch-Site header that is "same-origin" when present.
 */
export function validateCsrf(request: Request): void {
	const cookieToken = readCookie(request, AUTH_COOKIE_NAMES.csrf);
	const headerToken = readCsrfHeader(request);
	if (!isValidCsrfToken(cookieToken) || !isValidCsrfToken(headerToken)) {
		throw new ApiProblem(403, API_ERROR_CODES.CSRF_INVALID);
	}
	if (!timingSafeEqualString(cookieToken, headerToken)) {
		throw new ApiProblem(403, API_ERROR_CODES.CSRF_INVALID);
	}

	const origin = request.headers.get('Origin');
	if (origin !== null) {
		let requestOrigin: string;
		try {
			requestOrigin = new URL(request.url).origin;
		} catch {
			throw new ApiProblem(403, API_ERROR_CODES.CSRF_INVALID);
		}
		if (origin !== requestOrigin) {
			throw new ApiProblem(403, API_ERROR_CODES.CSRF_INVALID);
		}
	}

	const fetchSite = request.headers.get('Sec-Fetch-Site');
	if (fetchSite !== null && fetchSite !== 'same-origin') {
		throw new ApiProblem(403, API_ERROR_CODES.CSRF_INVALID);
	}
}
