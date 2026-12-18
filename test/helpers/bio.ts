import { SELF, env } from 'cloudflare:test';
import { AUTH_COOKIE_NAMES, AUTH_CSRF_HEADER } from '../../src/shared/auth';
import type { ApiResponse } from '../../src/shared/api';
import type {
	BioLinkData,
	BioPageData,
	PublicBioPageData,
} from '../../src/shared/bio';
import type { AuthFetchOptions, AuthFetchResult } from './auth';
import { authFetch, BASE_URL, DEFAULT_TEST_IP } from './auth';

export async function resetBioData(): Promise<void> {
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
		env.DB.prepare('DELETE FROM sessions'),
		env.DB.prepare('DELETE FROM users'),
	]);
}

export async function clearBioRateLimits(): Promise<void> {
	await env.DB.prepare('DELETE FROM auth_rate_limits').run();
}

export function bioFetch(
	path: string,
	options: AuthFetchOptions = {},
): Promise<AuthFetchResult> {
	return authFetch(path, options);
}

export function expectBioSuccess<T>(
	result: Pick<AuthFetchResult, 'payload' | 'response' | 'text'>,
): T {
	if (!result.payload || !result.payload.ok) {
		throw new Error(
			`Expected API success, got status ${result.response.status}: ${result.text}`,
		);
	}
	return result.payload.data as T;
}

export function expectBioFailure(
	result: AuthFetchResult,
	status: number,
	code: string,
): Extract<ApiResponse<unknown>, { ok: false }>['error'] {
	if (result.response.status !== status) {
		throw new Error(
			`Expected HTTP ${status}, got ${result.response.status}: ${result.text}`,
		);
	}
	if (!result.payload || result.payload.ok || result.payload.error.code !== code) {
		throw new Error(
			`Expected error ${code}, got ${
				result.payload?.ok === false ? result.payload.error.code : result.text
			}`,
		);
	}
	return result.payload.error;
}

export async function createBioPageForTest(
	jar: Map<string, string>,
	body: Record<string, unknown> = { title: 'Studio updates' },
): Promise<BioPageData> {
	const result = await bioFetch('/api/bio', {
		method: 'POST',
		jar,
		body,
	});
	const page = expectBioSuccess<BioPageData>(result);
	if (result.response.status !== 201) {
		throw new Error(`Expected 201, got ${result.response.status}`);
	}
	return page;
}

export async function createBioLinkForTest(
	jar: Map<string, string>,
	body: Record<string, unknown>,
): Promise<BioLinkData> {
	const result = await bioFetch('/api/bio/links', {
		method: 'POST',
		jar,
		body,
	});
	const link = expectBioSuccess<BioLinkData>(result);
	if (result.response.status !== 201) {
		throw new Error(`Expected 201, got ${result.response.status}`);
	}
	return link;
}

export async function publishBioPage(
	jar: Map<string, string>,
	extra: Record<string, unknown> = {},
): Promise<BioPageData> {
	const result = await bioFetch('/api/bio', {
		method: 'PATCH',
		jar,
		body: { isPublished: true, ...extra },
	});
	return expectBioSuccess<BioPageData>(result);
}

export async function fetchPublicBioForTest(
	username: string,
	path?: string,
): Promise<AuthFetchResult> {
	return authFetch(path ?? `/api/bio/${encodeURIComponent(username)}`, {
		method: 'GET',
		csrf: null,
	});
}

export async function uploadBioAvatarForTest(
	jar: Map<string, string>,
	bytes: Uint8Array,
	contentType: string,
	options: {
		ip?: string;
		csrf?: string | null;
		method?: string;
		headers?: Record<string, string>;
	} = {},
): Promise<{ response: Response; payload: ApiResponse<unknown> | null; text: string }> {
	const headers = new Headers();
	const cookieEntries = [...jar.entries()];
	if (cookieEntries.length > 0) {
		headers.set(
			'Cookie',
			cookieEntries.map(([name, value]) => `${name}=${value}`).join('; '),
		);
	}
	headers.set('Content-Type', contentType);
	headers.set('CF-Connecting-IP', options.ip ?? DEFAULT_TEST_IP);
	const csrfToken =
		options.csrf === undefined
			? (jar.get(AUTH_COOKIE_NAMES.csrf) ?? null)
			: options.csrf;
	if (csrfToken !== null) headers.set(AUTH_CSRF_HEADER, csrfToken);
	for (const [name, value] of Object.entries(options.headers ?? {})) {
		headers.set(name, value);
	}

	const response = await SELF.fetch(`${BASE_URL}/api/bio/avatar`, {
		method: options.method ?? 'PUT',
		headers,
		body: bytes,
	});
	const text = await response.text();
	let payload: ApiResponse<unknown> | null = null;
	if (text.length > 0) {
		try {
			payload = JSON.parse(text) as ApiResponse<unknown>;
		} catch {
			payload = null;
		}
	}
	return { response, payload, text };
}

export const PNG_BYTES = new Uint8Array([
	0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
export const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
export const WEBP_BYTES = new Uint8Array([
	0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);

export type { PublicBioPageData };
