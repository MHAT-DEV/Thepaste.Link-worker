import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	ApiClientError,
	changePassword,
	fetchCurrentUser,
	loginAccount,
	logoutAccount,
	readCookieValue,
	readCsrfToken,
	registerAccount,
} from '../src/lib/api';
import {
	getSafeDashboardRedirect,
	issuesToFieldMap,
	validateLoginForm,
	validatePasswordChangeForm,
	validateRegisterForm,
} from '../src/lib/authForm';
import { AUTH_COOKIE_NAMES, AUTH_CSRF_HEADER, type AuthSessionData } from '../src/shared/auth';
import { API_ERROR_CODES, CLIENT_ERROR_CODES } from '../src/shared/api';

function jsonResponse(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json' },
	});
}

const SESSION: AuthSessionData = {
	user: {
		id: 'user-1',
		username: 'alice',
		email: 'alice@example.com',
		status: 'active',
		emailVerifiedAt: null,
		passwordChangedAt: null,
		mustChangePassword: false,
		membership: 'free',
		createdAt: '2026-12-16T12:00:00.000Z',
	},
	expiresAt: '2026-12-23T12:00:00.000Z',
};

function success(data: unknown, status = 200): Response {
	return jsonResponse({ ok: true, data, meta: { requestId: 'req-test' } }, status);
}

function failure(code: string, status: number, extra: Record<string, unknown> = {}): Response {
	return jsonResponse(
		{ ok: false, error: { code, ...extra }, meta: { requestId: 'req-test' } },
		status,
	);
}

function stubDocumentCookie(getCookie: () => string): void {
	vi.stubGlobal('document', {
		get cookie() {
			return getCookie();
		},
	});
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('frontend auth API client', () => {
	it('reads cookie values and the CSRF token safely', () => {
		expect(readCookieValue(null, 'name')).toBeNull();
		expect(readCookieValue('a=1; second=hello%20world; empty=', 'second')).toBe('hello world');
		expect(readCookieValue('a=1; bad=%;', 'bad')).toBe('%');
		expect(readCookieValue('a=1', 'missing')).toBeNull();

		stubDocumentCookie(() => `${AUTH_COOKIE_NAMES.csrf}=csrf-token; other=value`);
		expect(readCsrfToken()).toBe('csrf-token');

		stubDocumentCookie(() => '');
		expect(readCsrfToken()).toBeNull();

		vi.stubGlobal('document', {
			get cookie(): string {
				throw new Error('blocked');
			},
		});
		expect(readCsrfToken()).toBeNull();
	});

	it('fetches the current session, treats 401 as guest, and preserves other errors', async () => {
		const fetchMock = vi.fn(async () => success(SESSION));
		vi.stubGlobal('fetch', fetchMock);

		const session = await fetchCurrentUser();
		expect(session).toEqual(SESSION);
		expect(fetchMock).toHaveBeenCalledWith(
			'/api/auth/me',
			expect.objectContaining({ method: 'GET', credentials: 'same-origin' }),
		);

		vi.stubGlobal(
			'fetch',
			vi.fn(async () => failure(API_ERROR_CODES.UNAUTHENTICATED, 401)),
		);
		await expect(fetchCurrentUser()).resolves.toBeNull();

		vi.stubGlobal(
			'fetch',
			vi.fn(async () => failure(API_ERROR_CODES.ACCOUNT_DISABLED, 403)),
		);
		await expect(fetchCurrentUser()).rejects.toMatchObject({
			code: API_ERROR_CODES.ACCOUNT_DISABLED,
			status: 403,
		});
	});

	it('maps the explicit anonymous 200 payload to guest', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => success({ authenticated: false, user: null })),
		);
		await expect(fetchCurrentUser()).resolves.toBeNull();
	});

	it('maps an authenticated /me payload to the session and never trusts a false flag with a user', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => success({ ...SESSION, authenticated: true })),
		);
		await expect(fetchCurrentUser()).resolves.toEqual(SESSION);

		vi.stubGlobal(
			'fetch',
			vi.fn(async () => success({ authenticated: false, user: SESSION.user })),
		);
		await expect(fetchCurrentUser()).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
	});

	it('treats anonymous session probes as guest without logging an error', async () => {
		const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		try {
			vi.stubGlobal(
				'fetch',
				vi.fn(async () => failure(API_ERROR_CODES.UNAUTHENTICATED, 401)),
			);
			await expect(fetchCurrentUser()).resolves.toBeNull();
			expect(errorSpy).not.toHaveBeenCalled();

			// An intermediary may strip the JSON envelope; the status is enough.
			vi.stubGlobal('fetch', vi.fn(async () => new Response('Unauthorized', { status: 401 })));
			await expect(fetchCurrentUser()).resolves.toBeNull();
			expect(errorSpy).not.toHaveBeenCalled();
		} finally {
			errorSpy.mockRestore();
		}
	});

	it('still reports server and network failures from the session probe', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => failure(API_ERROR_CODES.INTERNAL_ERROR, 500)),
		);
		await expect(fetchCurrentUser()).rejects.toMatchObject({
			code: API_ERROR_CODES.INTERNAL_ERROR,
			status: 500,
		});

		vi.stubGlobal(
			'fetch',
			vi.fn(async () => {
				throw new TypeError('offline');
			}),
		);
		await expect(fetchCurrentUser()).rejects.toMatchObject({
			code: CLIENT_ERROR_CODES.NETWORK_ERROR,
		});
	});

	it('bootstraps the CSRF cookie before posting login and sends the header', async () => {
		let cookie = '';
		stubDocumentCookie(() => cookie);
		const calls: Array<{ input: string; init: RequestInit | undefined }> = [];
		const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
			const url = String(input);
			calls.push({ input: url, init });
			if (url === '/api/auth/me') {
				cookie = `${AUTH_COOKIE_NAMES.csrf}=bootstrapped-token`;
				return failure(API_ERROR_CODES.UNAUTHENTICATED, 401);
			}
			return success(SESSION);
		});
		vi.stubGlobal('fetch', fetchMock);

		const result = await loginAccount({ identifier: 'alice', password: 'correct horse battery' });
		expect(result).toEqual(SESSION);
		expect(calls.map((call) => call.input)).toEqual(['/api/auth/me', '/api/auth/login']);

		const loginCall = calls[1];
		expect(loginCall?.init?.method).toBe('POST');
		expect((loginCall?.init as { credentials?: string } | undefined)?.credentials).toBe('same-origin');
		expect(loginCall?.init?.body).toBe(
			JSON.stringify({ identifier: 'alice', password: 'correct horse battery' }),
		);
		const headers = loginCall?.init?.headers as Record<string, string>;
		expect(headers[AUTH_CSRF_HEADER]).toBe('bootstrapped-token');
		expect(headers['Content-Type']).toBe('application/json');
	});

	it('uses an existing CSRF cookie without an extra bootstrap request', async () => {
		stubDocumentCookie(() => `${AUTH_COOKIE_NAMES.csrf}=existing-token`);
		const fetchMock = vi.fn(async () => success(SESSION, 201));
		vi.stubGlobal('fetch', fetchMock);

		await registerAccount({
			username: 'alice',
			email: 'alice@example.com',
			password: 'correct horse battery',
		});
		expect(fetchMock).toHaveBeenCalledTimes(1);
		const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
		expect(url).toBe('/api/auth/register');
		expect((init.headers as Record<string, string>)[AUTH_CSRF_HEADER]).toBe('existing-token');
	});

	it('fails with CSRF_INVALID when no CSRF token can be obtained', async () => {
		stubDocumentCookie(() => '');
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => failure(API_ERROR_CODES.UNAUTHENTICATED, 401)),
		);

		await expect(
			loginAccount({ identifier: 'alice', password: 'correct horse battery' }),
		).rejects.toMatchObject({ code: API_ERROR_CODES.CSRF_INVALID, status: 403 });
	});

	it('logs out and changes password with validated responses', async () => {
		stubDocumentCookie(() => `${AUTH_COOKIE_NAMES.csrf}=csrf-token`);
		const requests: Array<{ url: string; init: RequestInit | undefined }> = [];
		const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
			const url = String(input);
			requests.push({ url, init });
			if (url === '/api/auth/logout') return success({ loggedOut: true });
			return success({ passwordChanged: true, revokedOtherSessions: 2 });
		});
		vi.stubGlobal('fetch', fetchMock);

		await expect(logoutAccount()).resolves.toEqual({ loggedOut: true });
		await expect(
			changePassword({ currentPassword: 'old password', newPassword: 'new password' }),
		).resolves.toEqual({ passwordChanged: true, revokedOtherSessions: 2 });

		expect(requests[0]?.init?.method).toBe('POST');
		expect((requests[0]?.init?.headers as Record<string, string>)[AUTH_CSRF_HEADER]).toBe(
			'csrf-token',
		);
		expect(requests[1]?.init?.body).toBe(
			JSON.stringify({ currentPassword: 'old password', newPassword: 'new password' }),
		);
	});

	it('preserves validation issues and rejects malformed auth responses', async () => {
		stubDocumentCookie(() => `${AUTH_COOKIE_NAMES.csrf}=csrf-token`);
		vi.stubGlobal(
			'fetch',
			vi.fn(async () =>
				failure(API_ERROR_CODES.VALIDATION_FAILED, 422, {
					issues: [{ path: 'username', code: 'TOO_SHORT', params: { min: 3 } }],
				}),
			),
		);
		const error = await registerAccount({
			username: 'al',
			email: 'al@example.com',
			password: 'correct horse battery',
		}).catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(ApiClientError);
		expect((error as ApiClientError).code).toBe(API_ERROR_CODES.VALIDATION_FAILED);
		expect((error as ApiClientError).issues).toEqual([
			{ path: 'username', code: 'TOO_SHORT', params: { min: 3 } },
		]);

		vi.stubGlobal(
			'fetch',
			vi.fn(async () => success({ user: { id: 'incomplete' }, expiresAt: 'soon' })),
		);
		await expect(
			loginAccount({ identifier: 'alice', password: 'correct horse battery' }),
		).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
	});
});

describe('auth form validation', () => {
	it('validates login fields', () => {
		expect(validateLoginForm({ identifier: '  ', password: '' })).toEqual([
			{ path: 'identifier', code: 'REQUIRED' },
			{ path: 'password', code: 'REQUIRED' },
		]);
		expect(validateLoginForm({ identifier: 'alice', password: 'secret' })).toEqual([]);
		expect(
			validateLoginForm({ identifier: `${'a'.repeat(255)}`, password: `${'b'.repeat(129)}` }),
		).toEqual([
			{ path: 'identifier', code: 'TOO_LONG', params: { max: 254 } },
			{ path: 'password', code: 'TOO_LONG', params: { max: 128 } },
		]);
	});

	it('validates registration fields and password confirmation', () => {
		expect(
			validateRegisterForm({
				username: 'a b',
				email: 'bad',
				password: 'short',
				confirmPassword: 'different',
			}),
		).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ path: 'username', code: 'PATTERN' }),
				expect.objectContaining({ path: 'email', code: 'PATTERN' }),
				expect.objectContaining({ path: 'password', code: 'TOO_SHORT', params: { min: 8 } }),
				expect.objectContaining({ path: 'confirmPassword', code: 'PASSWORD_MISMATCH' }),
			]),
		);
		expect(
			validateRegisterForm({
				username: 'alice',
				email: 'alice@example.com',
				password: 'correct horse battery',
				confirmPassword: 'correct horse battery',
			}),
		).toEqual([]);
		expect(
			validateRegisterForm({
				username: '',
				email: '',
				password: '        ',
				confirmPassword: '',
			}),
		).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ path: 'username', code: 'REQUIRED' }),
				expect.objectContaining({ path: 'email', code: 'REQUIRED' }),
				expect.objectContaining({ path: 'password', code: 'PATTERN' }),
				expect.objectContaining({ path: 'confirmPassword', code: 'REQUIRED' }),
			]),
		);
	});

	it('validates password changes including same-password and confirmation rules', () => {
		expect(
			validatePasswordChangeForm({
				currentPassword: 'same password',
				newPassword: 'same password',
				confirmNewPassword: 'same password',
			}),
		).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ path: 'newPassword', code: 'SAME_PASSWORD' }),
			]),
		);
		expect(
			validatePasswordChangeForm({
				currentPassword: 'current password',
				newPassword: 'new password 1',
				confirmNewPassword: 'new password 2',
			}),
		).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ path: 'confirmNewPassword', code: 'PASSWORD_MISMATCH' }),
			]),
		);
		expect(
			validatePasswordChangeForm({
				currentPassword: '',
				newPassword: '',
				confirmNewPassword: '',
			}),
		).toEqual([
			{ path: 'currentPassword', code: 'REQUIRED' },
			{ path: 'newPassword', code: 'REQUIRED' },
			{ path: 'confirmNewPassword', code: 'REQUIRED' },
		]);
		expect(
			validatePasswordChangeForm({
				currentPassword: 'current password',
				newPassword: 'new password 1',
				confirmNewPassword: 'new password 1',
			}),
		).toEqual([]);
	});

	it('maps issues and only allows local dashboard redirects', () => {
		const map = issuesToFieldMap([
			{ path: 'username', code: 'REQUIRED' },
			{ path: 'username', code: 'TOO_SHORT' },
		]);
		expect(map.username?.code).toBe('REQUIRED');

		expect(getSafeDashboardRedirect(undefined)).toBe('/dashboard');
		expect(getSafeDashboardRedirect({ from: '/dashboard/settings' })).toBe('/dashboard/settings');
		expect(getSafeDashboardRedirect({ from: '//evil.example' })).toBe('/dashboard');
		expect(getSafeDashboardRedirect({ from: 'https://evil.example' })).toBe('/dashboard');
		expect(getSafeDashboardRedirect({ from: '/\\evil.example' })).toBe('/dashboard');
	});
});
