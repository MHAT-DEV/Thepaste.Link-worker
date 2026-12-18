import { SELF, env } from 'cloudflare:test';
import { AUTH_COOKIE_NAMES, AUTH_CSRF_HEADER } from '../../src/shared/auth';
import type { ApiResponse } from '../../src/shared/api';

export const BASE_URL = 'http://example.com';
export const DEFAULT_TEST_IP = '203.0.113.10';

export function createJar(): Map<string, string> {
	return new Map();
}

export function cookieHeaderFromJar(jar: Map<string, string>): string {
	return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join('; ');
}

export function getSetCookies(response: Response): string[] {
	return response.headers.getSetCookie();
}

export function findSetCookie(setCookies: readonly string[], name: string): string | undefined {
	return setCookies.find((cookie) => cookie.startsWith(`${name}=`));
}

export function extractCookieValue(cookie: string): string {
	const firstPart = cookie.split(';', 1)[0] ?? '';
	const separator = firstPart.indexOf('=');
	return separator < 0 ? '' : firstPart.slice(separator + 1);
}

export function applySetCookies(jar: Map<string, string>, setCookies: readonly string[]): void {
	for (const cookie of setCookies) {
		const firstPart = cookie.split(';', 1)[0] ?? '';
		const separator = firstPart.indexOf('=');
		if (separator <= 0) continue;
		const name = firstPart.slice(0, separator).trim();
		const value = firstPart.slice(separator + 1).trim();
		if (/;\s*Max-Age=0(?:;|$)/i.test(cookie)) {
			jar.delete(name);
		} else {
			jar.set(name, value);
		}
	}
}

export interface AuthFetchOptions {
	method?: string;
	body?: unknown;
	rawBody?: string;
	contentType?: string | null;
	jar?: Map<string, string>;
	csrf?: string | null;
	omitCsrfCookie?: boolean;
	headers?: Record<string, string>;
	ip?: string;
}

export interface AuthFetchResult {
	response: Response;
	payload: ApiResponse<unknown> | null;
	text: string;
	setCookies: string[];
}

export async function authFetch(
	path: string,
	options: AuthFetchOptions = {},
): Promise<AuthFetchResult> {
	const method = options.method ?? 'GET';
	const headers = new Headers(options.headers);
	const jar = options.jar;

	if (jar) {
		const entries = [...jar.entries()].filter(
			([name]) => !(options.omitCsrfCookie && name === AUTH_COOKIE_NAMES.csrf),
		);
		if (entries.length > 0) {
			headers.set('Cookie', entries.map(([name, value]) => `${name}=${value}`).join('; '));
		}
	}

	const hasBody = options.body !== undefined || options.rawBody !== undefined;
	if (hasBody) {
		if (options.contentType !== null && !headers.has('Content-Type')) {
			headers.set('Content-Type', options.contentType ?? 'application/json');
		}
		if (options.contentType === null) headers.delete('Content-Type');
	}

	const csrfToken =
		options.csrf === undefined
			? (jar?.get(AUTH_COOKIE_NAMES.csrf) ?? null)
			: options.csrf;
	if (csrfToken !== null) headers.set(AUTH_CSRF_HEADER, csrfToken);

	if (!headers.has('CF-Connecting-IP')) {
		headers.set('CF-Connecting-IP', options.ip ?? DEFAULT_TEST_IP);
	}

	const body =
		options.rawBody ??
		(options.body !== undefined ? JSON.stringify(options.body) : undefined);

	const response = await SELF.fetch(`${BASE_URL}${path}`, { method, headers, body });
	const setCookies = getSetCookies(response);
	if (jar) applySetCookies(jar, setCookies);

	const text = await response.text();
	let payload: ApiResponse<unknown> | null = null;
	if (text.length > 0) {
		try {
			payload = JSON.parse(text) as ApiResponse<unknown>;
		} catch {
			payload = null;
		}
	}
	return { response, payload, text, setCookies };
}

export async function bootstrapCsrf(
	jar: Map<string, string>,
	ip = DEFAULT_TEST_IP,
): Promise<string> {
	await authFetch('/api/auth/me', { method: 'GET', jar, csrf: null, ip });
	const token = jar.get(AUTH_COOKIE_NAMES.csrf);
	if (!token) throw new Error('Expected /api/auth/me to issue a CSRF cookie');
	return token;
}

export interface RegisterOptions {
	username?: string;
	email?: string;
	password?: string;
	ip?: string;
}

export const DEFAULT_TEST_PASSWORD = 'correct horse battery';

export async function registerForTest(
	jar: Map<string, string>,
	options: RegisterOptions = {},
): Promise<AuthFetchResult> {
	const ip = options.ip ?? DEFAULT_TEST_IP;
	await bootstrapCsrf(jar, ip);
	return authFetch('/api/auth/register', {
		method: 'POST',
		jar,
		ip,
		body: {
			username: options.username ?? 'alice',
			email: options.email ?? 'alice@example.com',
			password: options.password ?? DEFAULT_TEST_PASSWORD,
		},
	});
}

export async function loginForTest(
	jar: Map<string, string>,
	identifier: string,
	password: string,
	ip = DEFAULT_TEST_IP,
): Promise<AuthFetchResult> {
	await bootstrapCsrf(jar, ip);
	return authFetch('/api/auth/login', {
		method: 'POST',
		jar,
		ip,
		body: { identifier, password },
	});
}

export async function setUserRole(
	userId: string,
	role: 'reviewer' | 'admin' | null,
): Promise<void> {
	if (role === null) {
		await env.DB.prepare('DELETE FROM user_roles WHERE user_id = ?').bind(userId).run();
		return;
	}
	await env.DB.prepare(
		`INSERT INTO user_roles (user_id, role, created_at) VALUES (?, ?, ?)
		 ON CONFLICT(user_id) DO UPDATE SET role = excluded.role`,
	)
		.bind(userId, role, new Date().toISOString())
		.run();
}

export async function resetAuthData(): Promise<void> {
	await env.DB.batch([
		env.DB.prepare('DELETE FROM appeal_decisions'),
		env.DB.prepare('DELETE FROM appeal_status_history'),
		env.DB.prepare('DELETE FROM appeal_domain_verifications'),
		env.DB.prepare('DELETE FROM appeal_evidence'),
		env.DB.prepare('DELETE FROM appeals'),
		env.DB.prepare('DELETE FROM appeal_rate_limits'),
		env.DB.prepare('DELETE FROM user_roles'),
		env.DB.prepare('DELETE FROM user_theme_preferences'),
		env.DB.prepare('DELETE FROM member_bio_links'),
		env.DB.prepare('DELETE FROM member_bio_pages'),
		env.DB.prepare('DELETE FROM bio_links'),
		env.DB.prepare('DELETE FROM bio_pages'),
		env.DB.prepare('DELETE FROM guest_bio_links'),
		env.DB.prepare('DELETE FROM guest_bio_pages'),
		env.DB.prepare('DELETE FROM bio_username_reservations'),
		env.DB.prepare('DELETE FROM access_grants'),
		env.DB.prepare('DELETE FROM bio_avatar_daily_updates'),
		env.DB.prepare('DELETE FROM sessions'),
		env.DB.prepare('DELETE FROM auth_rate_limits'),
		env.DB.prepare('DELETE FROM guest_identity_registry'),
		env.DB.prepare('DELETE FROM abuse_events'),
		env.DB.prepare('DELETE FROM admin_bootstrap'),
		env.DB.prepare('DELETE FROM security_audit_events'),
		env.DB.prepare('DELETE FROM users'),
	]);
}

export function expectApiSuccess<T>(result: AuthFetchResult): T {
	if (!result.payload || !result.payload.ok) {
		throw new Error(`Expected API success, got status ${result.response.status}: ${result.text}`);
	}
	return result.payload.data as T;
}
