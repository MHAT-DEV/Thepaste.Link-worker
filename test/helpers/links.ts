import { env } from 'cloudflare:test';
import { AUTH_COOKIE_NAMES } from '../../src/shared/auth';
import { GUEST_COOKIE_NAME, type ShortLinkData } from '../../src/shared/links';
import type { ApiResponse } from '../../src/shared/api';
import {
	authFetch,
	bootstrapCsrf,
	createJar,
	DEFAULT_TEST_IP,
	extractCookieValue,
	findSetCookie,
	registerForTest,
	type AuthFetchOptions,
	type AuthFetchResult,
} from './auth';

export async function resetLinkData(): Promise<void> {
	await env.DB.batch([
		env.DB.prepare('DELETE FROM member_bio_links'),
		env.DB.prepare('DELETE FROM member_bio_pages'),
		env.DB.prepare('DELETE FROM bio_links'),
		env.DB.prepare('DELETE FROM bio_pages'),
		env.DB.prepare('DELETE FROM guest_bio_links'),
		env.DB.prepare('DELETE FROM guest_bio_pages'),
		env.DB.prepare('DELETE FROM bio_username_reservations'),
		env.DB.prepare('DELETE FROM access_grants'),
		env.DB.prepare('DELETE FROM bio_avatar_daily_updates'),
		env.DB.prepare('DELETE FROM short_links'),
		env.DB.prepare('DELETE FROM daily_link_quotas'),
		env.DB.prepare('DELETE FROM auth_rate_limits'),
		env.DB.prepare('DELETE FROM guest_identity_registry'),
		env.DB.prepare('DELETE FROM abuse_events'),
		env.DB.prepare('DELETE FROM admin_bootstrap'),
		env.DB.prepare('DELETE FROM security_audit_events'),
		env.DB.prepare('DELETE FROM user_preferences'),
		env.DB.prepare('DELETE FROM user_theme_preferences'),
		env.DB.prepare('DELETE FROM sessions'),
		env.DB.prepare('DELETE FROM users'),
	]);
}

export async function ensureCsrf(
	jar: Map<string, string>,
	ip = DEFAULT_TEST_IP,
): Promise<string> {
	const existing = jar.get(AUTH_COOKIE_NAMES.csrf);
	if (existing) return existing;
	return bootstrapCsrf(jar, ip);
}

export async function initGuest(
	jar: Map<string, string>,
	ip = DEFAULT_TEST_IP,
): Promise<AuthFetchResult> {
	await ensureCsrf(jar, ip);
	const result = await authFetch('/api/links/quota', { method: 'GET', jar, ip });
	if (!jar.has(GUEST_COOKIE_NAME)) {
		throw new Error('Expected GET /api/links/quota to issue a guest cookie');
	}
	return result;
}

export function guestCookieValue(jar: Map<string, string>): string {
	const value = jar.get(GUEST_COOKIE_NAME);
	if (!value) throw new Error('Guest jar has no guest cookie');
	return value;
}

export function getGuestCookieFromResponse(result: AuthFetchResult): string | undefined {
	const cookie = findSetCookie(result.setCookies, GUEST_COOKIE_NAME);
	return cookie ? extractCookieValue(cookie) : undefined;
}

export async function createGuest(
	jar: Map<string, string>,
	ip = DEFAULT_TEST_IP,
): Promise<Map<string, string>> {
	const guestJar = createJar();
	await ensureCsrf(guestJar, ip);
	await authFetch('/api/links/quota', { method: 'GET', jar: guestJar, ip });
	if (jar.size > 0) {
		for (const [key, value] of jar.entries()) guestJar.set(key, value);
	}
	return guestJar;
}

export async function createLinkForTest(
	jar: Map<string, string>,
	body: Record<string, unknown>,
	options: {
		ip?: string;
		method?: string;
		path?: string;
		csrf?: string | null;
		omitCsrfCookie?: boolean;
	} = {},
): Promise<AuthFetchResult> {
	const ip = options.ip ?? DEFAULT_TEST_IP;
	await ensureCsrf(jar, ip);
	return authFetch(options.path ?? '/api/links', {
		method: options.method ?? 'POST',
		jar,
		ip,
		body,
		csrf: options.csrf,
		omitCsrfCookie: options.omitCsrfCookie,
	});
}

export async function patchLinkForTest(
	jar: Map<string, string>,
	id: string,
	body: Record<string, unknown>,
	options: Omit<AuthFetchOptions, 'method' | 'body'> = {},
): Promise<AuthFetchResult> {
	return authFetch(`/api/links/${id}`, {
		method: 'PATCH',
		jar,
		body,
		...options,
	});
}

export async function deleteLinkForTest(
	jar: Map<string, string>,
	id: string,
	options: Omit<AuthFetchOptions, 'method'> = {},
): Promise<AuthFetchResult> {
	return authFetch(`/api/links/${id}`, {
		method: 'DELETE',
		jar,
		...options,
	});
}

export async function createMember(
	jar: Map<string, string>,
	username = 'alice',
	ip = DEFAULT_TEST_IP,
): Promise<{ result: AuthFetchResult; userId: string }> {
	const result = await registerForTest(jar, {
		username,
		email: `${username}@example.com`,
		ip,
	});
	if (!result.payload || !result.payload.ok) {
		throw new Error(`Member registration failed: ${result.response.status} ${result.text}`);
	}
	const data = result.payload.data as { user: { id: string } };
	return { result, userId: data.user.id };
}

export function expectSuccess<T>(result: AuthFetchResult): T {
	if (!result.payload || !result.payload.ok) {
		throw new Error(`Expected API success, got status ${result.response.status}: ${result.text}`);
	}
	return result.payload.data as T;
}

export function expectFailure(
	result: AuthFetchResult,
	status: number,
	code: string,
): Extract<ApiResponse<unknown>, { ok: false }>['error'] {
	if (result.response.status !== status) {
		throw new Error(`Expected HTTP ${status}, got ${result.response.status}: ${result.text}`);
	}
	if (!result.payload || result.payload.ok || result.payload.error.code !== code) {
		throw new Error(
			`Expected error ${code}, got ${result.payload?.ok === false ? result.payload.error.code : result.text}`,
		);
	}
	return result.payload.error;
}

export type CreatedLink = ShortLinkData;
