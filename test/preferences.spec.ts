import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { AUTH_COOKIE_NAMES } from '../src/shared/auth';
import { API_ERROR_CODES } from '../src/shared/api';
import { authFetch, createJar } from './helpers/auth';
import { createMember, expectFailure, expectSuccess, resetLinkData } from './helpers/links';

beforeEach(async () => {
	await resetLinkData();
});

describe('member language preference API', () => {
	it('requires authentication and validates the saved language', async () => {
		const anonymous = createJar();
		const unauth = await authFetch('/api/preferences/language', { method: 'GET', jar: anonymous });
		expectFailure(unauth, 401, API_ERROR_CODES.UNAUTHENTICATED);

		const jar = createJar();
		const { userId } = await createMember(jar, 'pref_user');

		const initial = await authFetch('/api/preferences/language', { method: 'GET', jar });
		expect(expectSuccess<{ language: string | null }>(initial)).toEqual({ language: null });

		const noCsrf = await authFetch('/api/preferences/language', {
			method: 'PUT',
			jar,
			body: { language: 'en' },
			csrf: null,
			omitCsrfCookie: true,
		});
		expectFailure(noCsrf, 403, API_ERROR_CODES.CSRF_INVALID);

		const updated = await authFetch('/api/preferences/language', {
			method: 'PUT',
			jar,
			body: { language: 'en' },
		});
		expect(expectSuccess<{ language: string | null }>(updated)).toEqual({ language: 'en' });

		const stored = await env.DB.prepare(
			'SELECT language FROM user_preferences WHERE user_id = ? LIMIT 1',
		)
			.bind(userId)
			.first<{ language: string }>();
		expect(stored?.language).toBe('en');

		const invalid = await authFetch('/api/preferences/language', {
			method: 'PUT',
			jar,
			body: { language: 'fr' },
		});
		expectFailure(invalid, 422, API_ERROR_CODES.VALIDATION_FAILED);

		const thai = await authFetch('/api/preferences/language', {
			method: 'PUT',
			jar,
			body: { language: 'th' },
		});
		expect(expectSuccess<{ language: string | null }>(thai)).toEqual({ language: 'th' });

		const otherJar = createJar();
		await createMember(otherJar, 'pref_other');
		const otherPreference = await authFetch('/api/preferences/language', {
			method: 'GET',
			jar: otherJar,
		});
		expect(expectSuccess<{ language: string | null }>(otherPreference)).toEqual({ language: null });

		const methodNotAllowed = await authFetch('/api/preferences/language', {
			method: 'POST',
			jar,
			body: {},
			headers: { Cookie: `${AUTH_COOKIE_NAMES.session}=x` },
		});
		expectFailure(methodNotAllowed, 405, API_ERROR_CODES.METHOD_NOT_ALLOWED);
	});
});

describe('member theme preference API', () => {
	it('persists Light, Dark and System per account with auth and CSRF', async () => {
		const anonymous = createJar();
		const unauth = await authFetch('/api/preferences/theme', { method: 'GET', jar: anonymous });
		expectFailure(unauth, 401, API_ERROR_CODES.UNAUTHENTICATED);

		const jar = createJar();
		const { userId } = await createMember(jar, 'theme_pref_user');
		const initial = await authFetch('/api/preferences/theme', { method: 'GET', jar });
		expect(expectSuccess<{ theme: string | null }>(initial)).toEqual({ theme: null });

		const noCsrf = await authFetch('/api/preferences/theme', {
			method: 'PUT',
			jar,
			body: { theme: 'dark' },
			csrf: null,
			omitCsrfCookie: true,
		});
		expectFailure(noCsrf, 403, API_ERROR_CODES.CSRF_INVALID);

		for (const theme of ['dark', 'light', 'system'] as const) {
			const updated = await authFetch('/api/preferences/theme', {
				method: 'PUT',
				jar,
				body: { theme },
			});
			expect(expectSuccess<{ theme: string | null }>(updated)).toEqual({ theme });
			const fetched = await authFetch('/api/preferences/theme', { method: 'GET', jar });
			expect(expectSuccess<{ theme: string | null }>(fetched)).toEqual({ theme });
			const stored = await env.DB.prepare(
				'SELECT theme FROM user_theme_preferences WHERE user_id = ? LIMIT 1',
			)
				.bind(userId)
				.first<{ theme: string }>();
			expect(stored?.theme).toBe(theme);
		}

		const invalid = await authFetch('/api/preferences/theme', {
			method: 'PUT',
			jar,
			body: { theme: 'midnight' },
		});
		expectFailure(invalid, 422, API_ERROR_CODES.VALIDATION_FAILED);

		const otherJar = createJar();
		await createMember(otherJar, 'theme_pref_other');
		const otherPreference = await authFetch('/api/preferences/theme', {
			method: 'GET',
			jar: otherJar,
		});
		expect(expectSuccess<{ theme: string | null }>(otherPreference)).toEqual({ theme: null });

		const methodNotAllowed = await authFetch('/api/preferences/theme', {
			method: 'POST',
			jar,
			body: {},
		});
		expectFailure(methodNotAllowed, 405, API_ERROR_CODES.METHOD_NOT_ALLOWED);
	});
});
