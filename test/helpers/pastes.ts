import { env } from 'cloudflare:test';
import { GUEST_COOKIE_NAME } from '../../src/shared/links';
import type { PasteData, PasteListData } from '../../src/shared/pastes';
import {
	authFetch,
	bootstrapCsrf,
	createJar,
	DEFAULT_TEST_IP,
	registerForTest,
	type AuthFetchOptions,
	type AuthFetchResult,
} from './auth';

export async function resetPasteData(): Promise<void> {
	await env.DB.batch([
		env.DB.prepare('DELETE FROM pastes'),
		env.DB.prepare('DELETE FROM short_links'),
		env.DB.prepare('DELETE FROM daily_link_quotas'),
		env.DB.prepare('DELETE FROM auth_rate_limits'),
		env.DB.prepare('DELETE FROM guest_identity_registry'),
		env.DB.prepare('DELETE FROM abuse_events'),
		env.DB.prepare('DELETE FROM admin_bootstrap'),
		env.DB.prepare('DELETE FROM security_audit_events'),
		env.DB.prepare('DELETE FROM user_preferences'),
		env.DB.prepare('DELETE FROM bio_links'),
		env.DB.prepare('DELETE FROM bio_pages'),
		env.DB.prepare('DELETE FROM guest_bio_links'),
		env.DB.prepare('DELETE FROM guest_bio_pages'),
		env.DB.prepare('DELETE FROM bio_username_reservations'),
		env.DB.prepare('DELETE FROM sessions'),
		env.DB.prepare('DELETE FROM users'),
	]);
}

export async function createGuestPasteJar(
	ip = DEFAULT_TEST_IP,
): Promise<Map<string, string>> {
	const jar = createJar();
	await bootstrapCsrf(jar, ip);
	const result = await authFetch('/api/pastes', { method: 'GET', jar, ip });
	if (!jar.has(GUEST_COOKIE_NAME)) {
		throw new Error(`Expected guest cookie, got ${result.response.status}: ${result.text}`);
	}
	return jar;
}

export async function createPasteMember(
	jar: Map<string, string>,
	username = 'paste_member',
	ip = DEFAULT_TEST_IP,
): Promise<string> {
	const result = await registerForTest(jar, {
		username,
		email: `${username}@example.com`,
		ip,
	});
	if (!result.payload || !result.payload.ok) {
		throw new Error(`Member registration failed: ${result.response.status} ${result.text}`);
	}
	const data = result.payload.data as { user: { id: string } };
	return data.user.id;
}

export async function createPasteForTest(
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
	return authFetch(options.path ?? '/api/pastes', {
		method: options.method ?? 'POST',
		jar,
		ip: options.ip,
		body,
		csrf: options.csrf,
		omitCsrfCookie: options.omitCsrfCookie,
	});
}

export async function getPasteForTest(
	jar: Map<string, string> | undefined,
	id: string,
	options: AuthFetchOptions = {},
): Promise<AuthFetchResult> {
	return authFetch(`/api/pastes/${id}`, {
		method: 'GET',
		jar,
		...options,
	});
}

export async function patchPasteForTest(
	jar: Map<string, string>,
	id: string,
	body: Record<string, unknown>,
	options: AuthFetchOptions = {},
): Promise<AuthFetchResult> {
	return authFetch(`/api/pastes/${id}`, {
		method: 'PATCH',
		jar,
		body,
		...options,
	});
}

export async function deletePasteForTest(
	jar: Map<string, string>,
	id: string,
	options: AuthFetchOptions = {},
): Promise<AuthFetchResult> {
	return authFetch(`/api/pastes/${id}`, {
		method: 'DELETE',
		jar,
		...options,
	});
}

export async function listPastesForTest(
	jar: Map<string, string>,
	query = '',
	options: AuthFetchOptions = {},
): Promise<{ result: AuthFetchResult; data: PasteListData }> {
	const result = await authFetch(`/api/pastes${query}`, {
		method: 'GET',
		jar,
		...options,
	});
	if (!result.payload || !result.payload.ok) {
		throw new Error(`Expected paste list success, got ${result.response.status}: ${result.text}`);
	}
	return { result, data: result.payload.data as PasteListData };
}

export function pasteDataFrom(result: AuthFetchResult): PasteData {
	if (!result.payload || !result.payload.ok) {
		throw new Error(`Expected paste success, got ${result.response.status}: ${result.text}`);
	}
	return result.payload.data as PasteData;
}
