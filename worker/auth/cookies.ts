import {
	AUTH_COOKIE_NAMES,
	AUTH_CSRF_HEADER,
	AUTH_SESSION_TTL_SECONDS,
} from '../../src/shared/auth';

export interface CookieOptions {
	maxAgeSeconds: number;
	httpOnly: boolean;
}

const CLEARED_EXPIRES = 'Thu, 01 Jan 1970 00:00:00 GMT';

export function serializeCookie(name: string, value: string, options: CookieOptions): string {
	const parts = [`${name}=${value}`, 'Path=/'];
	if (options.maxAgeSeconds <= 0) {
		parts.push('Max-Age=0', `Expires=${CLEARED_EXPIRES}`);
	} else {
		parts.push(`Max-Age=${Math.floor(options.maxAgeSeconds)}`);
	}
	if (options.httpOnly) parts.push('HttpOnly');
	parts.push('SameSite=Lax', 'Secure');
	return parts.join('; ');
}

export function serializeSessionCookie(token: string): string {
	return serializeCookie(AUTH_COOKIE_NAMES.session, token, {
		maxAgeSeconds: AUTH_SESSION_TTL_SECONDS,
		httpOnly: true,
	});
}

export function serializeClearedSessionCookie(): string {
	return serializeCookie(AUTH_COOKIE_NAMES.session, '', {
		maxAgeSeconds: 0,
		httpOnly: true,
	});
}

export function serializeCsrfCookie(token: string): string {
	return serializeCookie(AUTH_COOKIE_NAMES.csrf, token, {
		maxAgeSeconds: AUTH_SESSION_TTL_SECONDS,
		httpOnly: false,
	});
}

export function parseCookieHeader(header: string | null): Map<string, string> {
	const cookies = new Map<string, string>();
	if (!header) return cookies;

	for (const part of header.split(';')) {
		const separator = part.indexOf('=');
		if (separator <= 0) continue;
		const name = part.slice(0, separator).trim();
		const rawValue = part.slice(separator + 1).trim();
		if (name.length === 0 || cookies.has(name)) continue;
		try {
			cookies.set(name, decodeURIComponent(rawValue));
		} catch {
			cookies.set(name, rawValue);
		}
	}
	return cookies;
}

export function readCookie(request: Request, name: string): string | null {
	return parseCookieHeader(request.headers.get('cookie')).get(name) ?? null;
}

export function readCsrfHeader(request: Request): string | null {
	return request.headers.get(AUTH_CSRF_HEADER);
}

/**
 * Builds a multi-value Set-Cookie header container. Cloudflare Workers keeps
 * each Set-Cookie value separate through Headers.getSetCookie().
 */
export function cookieHeaders(cookies: readonly string[]): Headers {
	const headers = new Headers();
	for (const cookie of cookies) {
		headers.append('Set-Cookie', cookie);
	}
	return headers;
}
