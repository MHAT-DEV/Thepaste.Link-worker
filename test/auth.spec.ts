import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { AUTH_COOKIE_NAMES, AUTH_SESSION_TTL_SECONDS } from '../src/shared/auth';
import { API_ERROR_CODES } from '../src/shared/api';
import { verifyPassword } from '../worker/auth/password';
import { sha256Hex } from '../worker/auth/tokens';
import {
	authFetch,
	bootstrapCsrf,
	createJar,
	DEFAULT_TEST_IP,
	DEFAULT_TEST_PASSWORD,
	expectApiSuccess,
	extractCookieValue,
	findSetCookie,
	loginForTest,
	registerForTest,
	resetAuthData,
	type AuthFetchResult,
} from './helpers/auth';

function expectFailure(result: AuthFetchResult, status: number, code: string): void {
	expect(result.response.status).toBe(status);
	expect(result.payload).not.toBeNull();
	expect(result.payload?.ok).toBe(false);
	if (result.payload && !result.payload.ok) {
		expect(result.payload.error.code).toBe(code);
		expect(result.payload.meta.requestId).toBe(result.response.headers.get('x-request-id'));
	}
}

async function userCount(): Promise<number> {
	const row = await env.DB.prepare('SELECT COUNT(*) AS count FROM users').first<{ count: number }>();
	return row?.count ?? 0;
}

async function sessionCount(): Promise<number> {
	const row = await env.DB.prepare('SELECT COUNT(*) AS count FROM sessions').first<{ count: number }>();
	return row?.count ?? 0;
}

beforeEach(async () => {
	await resetAuthData();
});

describe('auth registration', () => {
	it('registers an account, starts a session, and sets secure cookies and hashed storage', async () => {
		const jar = createJar();
		const result = await registerForTest(jar, {
			username: 'Alice_01',
			email: 'Alice@Example.com',
			password: DEFAULT_TEST_PASSWORD,
		});

		expect(result.response.status).toBe(201);
		expect(result.response.headers.get('cache-control')).toBe('no-store');
		expect(result.response.headers.get('x-content-type-options')).toBe('nosniff');
		const requestId = result.response.headers.get('x-request-id');
		expect(requestId).toMatch(/^[0-9a-f-]{36}$/i);

		const data = expectApiSuccess<{
			user: Record<string, unknown>;
			expiresAt: string;
		}>(result);
		expect(result.payload?.meta.requestId).toBe(requestId);
		expect(data.user).toMatchObject({
			username: 'alice_01',
			email: 'alice@example.com',
			status: 'active',
			emailVerifiedAt: null,
			passwordChangedAt: null,
			mustChangePassword: false,
			membership: 'free',
		});
		expect(Object.keys(data.user).sort()).toEqual(
			[
				'createdAt',
				'email',
				'emailVerifiedAt',
				'id',
				'membership',
				'mustChangePassword',
				'passwordChangedAt',
				'status',
				'username',
			].sort(),
		);
		expect(Number.isNaN(Date.parse(data.expiresAt))).toBe(false);
		expect(result.text).not.toContain(DEFAULT_TEST_PASSWORD);
		expect(result.text).not.toContain('password_hash');
		expect(result.text).not.toContain('passwordHash');

		const sessionCookie = findSetCookie(result.setCookies, AUTH_COOKIE_NAMES.session);
		const csrfCookie = findSetCookie(result.setCookies, AUTH_COOKIE_NAMES.csrf);
		expect(sessionCookie).toBeDefined();
		expect(csrfCookie).toBeDefined();
		expect(sessionCookie).toContain('Path=/');
		expect(sessionCookie).toContain('HttpOnly');
		expect(sessionCookie).toContain('Secure');
		expect(sessionCookie).toContain('SameSite=Lax');
		expect(sessionCookie).toContain(`Max-Age=${AUTH_SESSION_TTL_SECONDS}`);
		expect(sessionCookie).not.toContain('Domain=');
		expect(csrfCookie).toContain('Path=/');
		expect(csrfCookie).not.toContain('HttpOnly');
		expect(csrfCookie).toContain('Secure');
		expect(csrfCookie).toContain('SameSite=Lax');
		expect(csrfCookie).toContain(`Max-Age=${AUTH_SESSION_TTL_SECONDS}`);
		expect(csrfCookie).not.toContain('Domain=');

		const sessionToken = extractCookieValue(sessionCookie ?? '');
		const csrfToken = extractCookieValue(csrfCookie ?? '');
		expect(sessionToken).toMatch(/^[A-Za-z0-9_-]{40,}$/);
		expect(csrfToken).toMatch(/^[A-Za-z0-9_-]{40,}$/);
		expect(sessionToken).not.toBe(csrfToken);
		expect(result.text).not.toContain(sessionToken);
		expect(result.text).not.toContain('token_hash');

		const storedUser = await env.DB.prepare(
			'SELECT password_hash, status, email_verified_at FROM users WHERE username = ?',
		)
			.bind('alice_01')
			.first<{ password_hash: string; status: string; email_verified_at: string | null }>();
		expect(storedUser?.status).toBe('active');
		expect(storedUser?.email_verified_at).toBeNull();
		expect(storedUser?.password_hash).toMatch(/^pbkdf2_sha256\$100000\$/);
		expect(storedUser?.password_hash).not.toContain(DEFAULT_TEST_PASSWORD);
		expect(storedUser?.password_hash).not.toBe(DEFAULT_TEST_PASSWORD);
		await expect(verifyPassword(DEFAULT_TEST_PASSWORD, storedUser?.password_hash ?? '')).resolves.toBe(true);

		const storedSession = await env.DB.prepare(
			'SELECT id, user_id, token_hash, expires_at, revoked_at FROM sessions LIMIT 1',
		).first<{
			id: string;
			user_id: string;
			token_hash: string;
			expires_at: string;
			revoked_at: string | null;
		}>();
		expect(storedSession).not.toBeNull();
		expect(storedSession?.token_hash).toBe(await sha256Hex(sessionToken));
		expect(storedSession?.token_hash).not.toBe(sessionToken);
		expect(storedSession?.revoked_at).toBeNull();
		const ttlMs = Date.parse(storedSession?.expires_at ?? '') - Date.now();
		expect(ttlMs).toBeGreaterThan((AUTH_SESSION_TTL_SECONDS - 60) * 1000);
		expect(ttlMs).toBeLessThanOrEqual(AUTH_SESSION_TTL_SECONDS * 1000 + 5000);

		const me = await authFetch('/api/auth/me', { jar });
		expect(me.response.status).toBe(200);
		const meData = expectApiSuccess<{ user: { username: string }; expiresAt: string }>(me);
		expect(meData.user.username).toBe('alice_01');
		expect(meData.expiresAt).toBe(storedSession?.expires_at);
	});

	it('rejects duplicate usernames and emails with stable conflict codes', async () => {
		const first = await registerForTest(createJar(), {
			username: 'alice',
			email: 'alice@example.com',
		});
		expect(first.response.status).toBe(201);

		const duplicateUsernameJar = createJar();
		await bootstrapCsrf(duplicateUsernameJar, '203.0.113.20');
		const duplicateUsername = await authFetch('/api/auth/register', {
			method: 'POST',
			jar: duplicateUsernameJar,
			ip: '203.0.113.20',
			body: { username: 'ALICE', email: 'other@example.com', password: DEFAULT_TEST_PASSWORD },
		});
		expectFailure(duplicateUsername, 409, API_ERROR_CODES.USERNAME_TAKEN);

		const duplicateEmailJar = createJar();
		await bootstrapCsrf(duplicateEmailJar, '203.0.113.21');
		const duplicateEmail = await authFetch('/api/auth/register', {
			method: 'POST',
			jar: duplicateEmailJar,
			ip: '203.0.113.21',
			body: { username: 'bob', email: 'ALICE@example.com', password: DEFAULT_TEST_PASSWORD },
		});
		expectFailure(duplicateEmail, 409, API_ERROR_CODES.EMAIL_TAKEN);

		expect(await userCount()).toBe(1);
		expect(await sessionCount()).toBe(1);
	});

	it('validates registration input on the server with field issues', async () => {
		const jar = createJar();
		await bootstrapCsrf(jar);
		const result = await authFetch('/api/auth/register', {
			method: 'POST',
			jar,
			body: {
				username: 'a b',
				email: 'not-an-email',
				password: 'short',
			},
		});
		expectFailure(result, 422, API_ERROR_CODES.VALIDATION_FAILED);
		if (result.payload && !result.payload.ok) {
			expect(result.payload.error.issues).toEqual(
				expect.arrayContaining([
					expect.objectContaining({ path: 'username', code: 'PATTERN' }),
					expect.objectContaining({ path: 'email', code: 'PATTERN' }),
					expect.objectContaining({ path: 'password', code: 'TOO_SHORT', params: { min: 8 } }),
				]),
			);
		}

		const missing = await authFetch('/api/auth/register', {
			method: 'POST',
			jar,
			body: { username: 'ab', email: 'a@b.co', password: '        ' },
		});
		expectFailure(missing, 422, API_ERROR_CODES.VALIDATION_FAILED);
		if (missing.payload && !missing.payload.ok) {
			const issues = missing.payload.error.issues ?? [];
			expect(issues).toEqual(
				expect.arrayContaining([
					expect.objectContaining({ path: 'username', code: 'TOO_SHORT', params: { min: 3 } }),
					expect.objectContaining({ path: 'password', code: 'PATTERN' }),
				]),
			);
		}

		const nonString = await authFetch('/api/auth/register', {
			method: 'POST',
			jar,
			body: { username: 123, email: null, password: 42 },
		});
		expectFailure(nonString, 422, API_ERROR_CODES.VALIDATION_FAILED);

		const badJson = await authFetch('/api/auth/register', {
			method: 'POST',
			jar,
			rawBody: '{not-json',
		});
		expectFailure(badJson, 400, API_ERROR_CODES.INVALID_JSON);

		const wrongMedia = await authFetch('/api/auth/register', {
			method: 'POST',
			jar,
			rawBody: 'username=alice',
			contentType: 'application/x-www-form-urlencoded',
		});
		expectFailure(wrongMedia, 415, API_ERROR_CODES.UNSUPPORTED_MEDIA_TYPE);

		expect(await userCount()).toBe(0);
	});
});

describe('auth login and logout', () => {
	it('logs in by username or email and rejects wrong or unknown credentials', async () => {
		const registrationJar = createJar();
		await registerForTest(registrationJar);

		const loginJar = createJar();
		const login = await loginForTest(loginJar, '  ALICE ', DEFAULT_TEST_PASSWORD, '203.0.113.30');
		expect(login.response.status).toBe(200);
		const data = expectApiSuccess<{ user: { username: string; email: string }; expiresAt: string }>(
			login,
		);
		expect(data.user).toMatchObject({ username: 'alice', email: 'alice@example.com' });
		expect(login.text).not.toContain(DEFAULT_TEST_PASSWORD);
		expect(login.text).not.toContain('password_hash');
		expect(findSetCookie(login.setCookies, AUTH_COOKIE_NAMES.session)).toContain('HttpOnly');
		expect(findSetCookie(login.setCookies, AUTH_COOKIE_NAMES.csrf)).toBeDefined();

		const storedUser = await env.DB.prepare(
			'SELECT password_hash, last_login_at FROM users WHERE username = ?',
		)
			.bind('alice')
			.first<{ password_hash: string; last_login_at: string | null }>();
		expect(storedUser?.last_login_at).not.toBeNull();
		expect(storedUser?.password_hash).toMatch(/^pbkdf2_sha256\$/);

		const byEmail = await loginForTest(
			createJar(),
			'alice@example.com',
			DEFAULT_TEST_PASSWORD,
			'203.0.113.31',
		);
		expect(byEmail.response.status).toBe(200);

		const wrongPassword = await loginForTest(
			createJar(),
			'alice',
			'wrong password value',
			'203.0.113.32',
		);
		expectFailure(wrongPassword, 401, API_ERROR_CODES.INVALID_CREDENTIALS);

		const unknownUser = await loginForTest(
			createJar(),
			'nobody@example.com',
			DEFAULT_TEST_PASSWORD,
			'203.0.113.33',
		);
		expectFailure(unknownUser, 401, API_ERROR_CODES.INVALID_CREDENTIALS);
		expect(unknownUser.setCookies).toEqual([]);
		expect(await sessionCount()).toBe(3);
	});

	it('validates login input and rejects unsupported methods', async () => {
		const jar = createJar();
		await bootstrapCsrf(jar);
		const invalid = await authFetch('/api/auth/login', {
			method: 'POST',
			jar,
			body: { identifier: '', password: '' },
		});
		expectFailure(invalid, 422, API_ERROR_CODES.VALIDATION_FAILED);
		if (invalid.payload && !invalid.payload.ok) {
			expect(invalid.payload.error.issues).toEqual(
				expect.arrayContaining([
					expect.objectContaining({ path: 'identifier', code: 'REQUIRED' }),
					expect.objectContaining({ path: 'password', code: 'REQUIRED' }),
				]),
			);
		}

		const methodNotAllowed = await authFetch('/api/auth/login', { method: 'GET', jar });
		expectFailure(methodNotAllowed, 405, API_ERROR_CODES.METHOD_NOT_ALLOWED);
		expect(methodNotAllowed.response.headers.get('allow')).toBe('POST');

		const meWrongMethod = await authFetch('/api/auth/me', { method: 'POST', jar });
		expectFailure(meWrongMethod, 405, API_ERROR_CODES.METHOD_NOT_ALLOWED);
		expect(meWrongMethod.response.headers.get('allow')).toBe('GET');

		const unknown = await authFetch('/api/auth/unknown', { jar });
		expectFailure(unknown, 404, API_ERROR_CODES.API_NOT_FOUND);
	});

	it('logs out, revokes the session, and clears the session cookie', async () => {
		const jar = createJar();
		const registration = await registerForTest(jar);
		expect(registration.response.status).toBe(201);
		const sessionCookie = findSetCookie(registration.setCookies, AUTH_COOKIE_NAMES.session) ?? '';
		const sessionValue = extractCookieValue(sessionCookie);

		const logout = await authFetch('/api/auth/logout', { method: 'POST', jar });
		expect(logout.response.status).toBe(200);
		expect(expectApiSuccess<{ loggedOut: boolean }>(logout).loggedOut).toBe(true);

		const cleared = findSetCookie(logout.setCookies, AUTH_COOKIE_NAMES.session);
		expect(cleared).toContain('Max-Age=0');
		expect(cleared).toContain('HttpOnly');
		expect(cleared).toContain('Secure');
		expect(cleared).toContain('Path=/');
		expect(jar.has(AUTH_COOKIE_NAMES.session)).toBe(false);

		const stored = await env.DB.prepare(
			'SELECT revoked_at FROM sessions WHERE token_hash = ?',
		)
			.bind(await sha256Hex(sessionValue))
			.first<{ revoked_at: string | null }>();
		expect(stored?.revoked_at).not.toBeNull();

		// Replaying the old token after logout must fail and clear the cookie.
		jar.set(AUTH_COOKIE_NAMES.session, sessionValue);
		const me = await authFetch('/api/auth/me', { jar });
		expectFailure(me, 401, API_ERROR_CODES.UNAUTHENTICATED);
		expect(findSetCookie(me.setCookies, AUTH_COOKIE_NAMES.session)).toContain('Max-Age=0');
	});

	it('rejects expired, revoked, and disabled sessions and disabled logins', async () => {
		const jar = createJar();
		const registration = await registerForTest(jar);
		const userId = expectApiSuccess<{ user: { id: string } }>(registration).user.id;

		await env.DB.prepare('UPDATE sessions SET expires_at = ? WHERE user_id = ?')
			.bind(new Date(Date.now() - 1000).toISOString(), userId)
			.run();
		const expired = await authFetch('/api/auth/me', { jar });
		expectFailure(expired, 401, API_ERROR_CODES.UNAUTHENTICATED);
		expect(findSetCookie(expired.setCookies, AUTH_COOKIE_NAMES.session)).toContain('Max-Age=0');

		const activeJar = createJar();
		const login = await loginForTest(activeJar, 'alice', DEFAULT_TEST_PASSWORD, '203.0.113.40');
		expect(login.response.status).toBe(200);
		await env.DB.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ?')
			.bind(new Date().toISOString(), userId)
			.run();
		const revoked = await authFetch('/api/auth/me', { jar: activeJar });
		expectFailure(revoked, 401, API_ERROR_CODES.UNAUTHENTICATED);
		expect(findSetCookie(revoked.setCookies, AUTH_COOKIE_NAMES.session)).toContain('Max-Age=0');

		const disabledJar = createJar();
		const disabledLogin = await loginForTest(
			disabledJar,
			'alice',
			DEFAULT_TEST_PASSWORD,
			'203.0.113.41',
		);
		expect(disabledLogin.response.status).toBe(200);
		await env.DB.prepare("UPDATE users SET status = 'disabled' WHERE id = ?").bind(userId).run();

		const disabledMe = await authFetch('/api/auth/me', { jar: disabledJar });
		expectFailure(disabledMe, 403, API_ERROR_CODES.ACCOUNT_DISABLED);
		expect(findSetCookie(disabledMe.setCookies, AUTH_COOKIE_NAMES.session)).toContain('Max-Age=0');

		const newLogin = await loginForTest(
			createJar(),
			'alice',
			DEFAULT_TEST_PASSWORD,
			'203.0.113.42',
		);
		expectFailure(newLogin, 403, API_ERROR_CODES.ACCOUNT_DISABLED);
		expect(newLogin.setCookies).toEqual([]);
	});
});

describe('auth CSRF protection and unauthenticated access', () => {
	it('returns an explicit anonymous payload and bootstraps CSRF on /api/auth/me', async () => {
		const jar = createJar();
		const me = await authFetch('/api/auth/me', { jar });
		expect(me.response.status).toBe(200);
		expect(expectApiSuccess<{ authenticated: boolean; user: null }>(me)).toEqual({
			authenticated: false,
			user: null,
		});
		const csrfCookie = findSetCookie(me.setCookies, AUTH_COOKIE_NAMES.csrf);
		expect(csrfCookie).toBeDefined();
		expect(csrfCookie).not.toContain('HttpOnly');
		expect(csrfCookie).toContain('Secure');
		expect(csrfCookie).toContain('SameSite=Lax');
		expect(csrfCookie).toContain('Path=/');
		expect(jar.has(AUTH_COOKIE_NAMES.csrf)).toBe(true);
		expect(findSetCookie(me.setCookies, AUTH_COOKIE_NAMES.session)).toBeUndefined();
	});

	it('rejects state-changing requests without matching CSRF cookie, header, and origin', async () => {
		const jar = createJar();
		await bootstrapCsrf(jar);
		const validToken = jar.get(AUTH_COOKIE_NAMES.csrf) ?? '';
		const body = { username: 'csrfuser', email: 'csrf@example.com', password: DEFAULT_TEST_PASSWORD };

		// No header and no cookie.
		const noTokens = await authFetch('/api/auth/register', {
			method: 'POST',
			jar: createJar(),
			csrf: null,
			body,
		});
		expectFailure(noTokens, 403, API_ERROR_CODES.CSRF_INVALID);

		// Cookie present, header missing.
		const noHeader = await authFetch('/api/auth/register', {
			method: 'POST',
			jar,
			csrf: null,
			body,
		});
		expectFailure(noHeader, 403, API_ERROR_CODES.CSRF_INVALID);

		// Header present, cookie missing.
		const noCookie = await authFetch('/api/auth/register', {
			method: 'POST',
			jar,
			csrf: validToken,
			omitCsrfCookie: true,
			body,
		});
		expectFailure(noCookie, 403, API_ERROR_CODES.CSRF_INVALID);

		// Mismatched header/cookie pair.
		const mismatch = await authFetch('/api/auth/register', {
			method: 'POST',
			jar,
			csrf: 'a'.repeat(43),
			body,
		});
		expectFailure(mismatch, 403, API_ERROR_CODES.CSRF_INVALID);

		// Cross-origin Origin header.
		const badOrigin = await authFetch('/api/auth/register', {
			method: 'POST',
			jar,
			headers: { Origin: 'https://evil.example' },
			body,
		});
		expectFailure(badOrigin, 403, API_ERROR_CODES.CSRF_INVALID);

		// Cross-site fetch metadata.
		const crossSite = await authFetch('/api/auth/register', {
			method: 'POST',
			jar,
			headers: { 'Sec-Fetch-Site': 'cross-site' },
			body,
		});
		expectFailure(crossSite, 403, API_ERROR_CODES.CSRF_INVALID);

		const sameSite = await authFetch('/api/auth/register', {
			method: 'POST',
			jar,
			headers: { 'Sec-Fetch-Site': 'same-site' },
			body,
		});
		expectFailure(sameSite, 403, API_ERROR_CODES.CSRF_INVALID);

		expect(await userCount()).toBe(0);

		// A matching cookie/header with same-origin metadata succeeds.
		const accepted = await authFetch('/api/auth/register', {
			method: 'POST',
			jar,
			headers: { Origin: 'http://example.com', 'Sec-Fetch-Site': 'same-origin' },
			body,
		});
		expect(accepted.response.status).toBe(201);
	});

	it('requires CSRF on login, logout, and password changes', async () => {
		const jar = createJar();
		await registerForTest(jar);

		const loginWithoutCsrf = await authFetch('/api/auth/login', {
			method: 'POST',
			jar: createJar(),
			csrf: null,
			body: { identifier: 'alice', password: DEFAULT_TEST_PASSWORD },
		});
		expectFailure(loginWithoutCsrf, 403, API_ERROR_CODES.CSRF_INVALID);

		const logoutWithoutCsrf = await authFetch('/api/auth/logout', {
			method: 'POST',
			jar,
			csrf: null,
		});
		expectFailure(logoutWithoutCsrf, 403, API_ERROR_CODES.CSRF_INVALID);

		const passwordWithoutCsrf = await authFetch('/api/auth/password', {
			method: 'POST',
			jar,
			csrf: null,
			body: { currentPassword: DEFAULT_TEST_PASSWORD, newPassword: 'new correct horse' },
		});
		expectFailure(passwordWithoutCsrf, 403, API_ERROR_CODES.CSRF_INVALID);

		// Session was not revoked by the rejected logout attempt.
		const me = await authFetch('/api/auth/me', { jar });
		expect(me.response.status).toBe(200);
	});

	it('rejects unauthenticated password changes and session-protected actions', async () => {
		const jar = createJar();
		await bootstrapCsrf(jar);
		const result = await authFetch('/api/auth/password', {
			method: 'POST',
			jar,
			body: { currentPassword: DEFAULT_TEST_PASSWORD, newPassword: 'new correct horse' },
		});
		expectFailure(result, 401, API_ERROR_CODES.UNAUTHENTICATED);
		expect(result.setCookies).toEqual([]);
	});
});

describe('auth rate limiting', () => {
	it('limits registration attempts per IP and reports Retry-After', async () => {
		const first = await registerForTest(createJar(), {
			username: 'alice',
			email: 'alice@example.com',
			ip: DEFAULT_TEST_IP,
		});
		expect(first.response.status).toBe(201);

		const jar = createJar();
		await bootstrapCsrf(jar);

		// The initial registration consumed attempt 1 of 5. The next four are
		// counted and rejected as duplicates; the sixth is rate limited.
		for (let attempt = 0; attempt < 4; attempt += 1) {
			const duplicate = await authFetch('/api/auth/register', {
				method: 'POST',
				jar,
				body: { username: 'alice', email: `other${attempt}@example.com`, password: DEFAULT_TEST_PASSWORD },
			});
			expectFailure(duplicate, 409, API_ERROR_CODES.USERNAME_TAKEN);
		}
		const limited = await authFetch('/api/auth/register', {
			method: 'POST',
			jar,
			body: { username: 'alice', email: 'other-final@example.com', password: DEFAULT_TEST_PASSWORD },
		});
		expectFailure(limited, 429, API_ERROR_CODES.RATE_LIMITED);
		const retryAfterHeader = limited.response.headers.get('retry-after');
		expect(retryAfterHeader).toMatch(/^\d+$/);
		expect(Number(retryAfterHeader)).toBeGreaterThan(0);
		expect(Number(retryAfterHeader)).toBeLessThanOrEqual(900);
		if (limited.payload && !limited.payload.ok) {
			expect(limited.payload.error.params?.retryAfter).toBe(Number(retryAfterHeader));
		}

		// Another IP is unaffected.
		const otherIpJar = createJar();
		await bootstrapCsrf(otherIpJar, '203.0.113.99');
		const otherIp = await authFetch('/api/auth/register', {
			method: 'POST',
			jar: otherIpJar,
			ip: '203.0.113.99',
			body: { username: 'bob', email: 'bob@example.com', password: DEFAULT_TEST_PASSWORD },
		});
		expect(otherIp.response.status).toBe(201);
	});

	it('limits login attempts per IP and per identifier', async () => {
		await registerForTest(createJar(), { username: 'alice', email: 'alice@example.com' });

		const jar = createJar();
		await bootstrapCsrf(jar);

		for (let attempt = 0; attempt < 10; attempt += 1) {
			const result = await authFetch('/api/auth/login', {
				method: 'POST',
				jar,
				ip: '203.0.113.50',
				body: { identifier: 'alice', password: `wrong password ${attempt}` },
			});
			expectFailure(result, 401, API_ERROR_CODES.INVALID_CREDENTIALS);
		}

		const ipLimited = await authFetch('/api/auth/login', {
			method: 'POST',
			jar,
			ip: '203.0.113.50',
			body: { identifier: 'alice', password: 'wrong password final' },
		});
		expectFailure(ipLimited, 429, API_ERROR_CODES.RATE_LIMITED);
		expect(Number(ipLimited.response.headers.get('retry-after'))).toBeGreaterThan(0);

		// Same identifier from another IP is still blocked by the identifier key.
		const identifierJar = createJar();
		await bootstrapCsrf(identifierJar, '203.0.113.51');
		const identifierLimited = await authFetch('/api/auth/login', {
			method: 'POST',
			jar: identifierJar,
			ip: '203.0.113.51',
			body: { identifier: 'alice@example.com', password: DEFAULT_TEST_PASSWORD },
		});
		expectFailure(identifierLimited, 429, API_ERROR_CODES.RATE_LIMITED);

		// A different identifier and IP is independent.
		const unrelatedJar = createJar();
		await bootstrapCsrf(unrelatedJar, '203.0.113.52');
		const unrelated = await authFetch('/api/auth/login', {
			method: 'POST',
			jar: unrelatedJar,
			ip: '203.0.113.52',
			body: { identifier: 'nobody', password: 'wrong password' },
		});
		expectFailure(unrelated, 401, API_ERROR_CODES.INVALID_CREDENTIALS);
	});
});

describe('auth password change', () => {
	it('verifies the current password, updates the hash, and revokes other sessions only', async () => {
		const primaryJar = createJar();
		const registration = await registerForTest(primaryJar);
		expect(registration.response.status).toBe(201);
		const userId = expectApiSuccess<{ user: { id: string } }>(registration).user.id;
		const originalHash = (
			await env.DB.prepare('SELECT password_hash FROM users WHERE id = ?')
				.bind(userId)
				.first<{ password_hash: string }>()
		)?.password_hash;

		const secondJar = createJar();
		const secondLogin = await loginForTest(
			secondJar,
			'alice',
			DEFAULT_TEST_PASSWORD,
			'203.0.113.60',
		);
		expect(secondLogin.response.status).toBe(200);
		expect(await sessionCount()).toBe(2);

		const wrongCurrent = await authFetch('/api/auth/password', {
			method: 'POST',
			jar: primaryJar,
			body: { currentPassword: 'wrong current password', newPassword: 'a brand new password' },
		});
		expectFailure(wrongCurrent, 400, API_ERROR_CODES.CURRENT_PASSWORD_INCORRECT);

		const samePassword = await authFetch('/api/auth/password', {
			method: 'POST',
			jar: primaryJar,
			body: { currentPassword: DEFAULT_TEST_PASSWORD, newPassword: DEFAULT_TEST_PASSWORD },
		});
		expectFailure(samePassword, 422, API_ERROR_CODES.VALIDATION_FAILED);
		if (samePassword.payload && !samePassword.payload.ok) {
			expect(samePassword.payload.error.issues).toEqual(
				expect.arrayContaining([
					expect.objectContaining({ path: 'newPassword', code: 'SAME_PASSWORD' }),
				]),
			);
		}

		const weakNew = await authFetch('/api/auth/password', {
			method: 'POST',
			jar: primaryJar,
			body: { currentPassword: DEFAULT_TEST_PASSWORD, newPassword: 'short' },
		});
		expectFailure(weakNew, 422, API_ERROR_CODES.VALIDATION_FAILED);

		const newPassword = 'a brand new password';
		const success = await authFetch('/api/auth/password', {
			method: 'POST',
			jar: primaryJar,
			body: { currentPassword: DEFAULT_TEST_PASSWORD, newPassword },
		});
		expect(success.response.status).toBe(200);
		const changed = expectApiSuccess<{ passwordChanged: boolean; revokedOtherSessions: number }>(
			success,
		);
		expect(changed).toEqual({ passwordChanged: true, revokedOtherSessions: 1 });

		const storedUser = await env.DB.prepare(
			'SELECT password_hash, password_changed_at FROM users WHERE id = ?',
		)
			.bind(userId)
			.first<{ password_hash: string; password_changed_at: string | null }>();
		expect(storedUser?.password_hash).not.toBe(originalHash);
		expect(storedUser?.password_hash).toMatch(/^pbkdf2_sha256\$100000\$/);
		expect(storedUser?.password_hash).not.toContain(newPassword);
		expect(storedUser?.password_changed_at).not.toBeNull();
		await expect(verifyPassword(newPassword, storedUser?.password_hash ?? '')).resolves.toBe(true);
		await expect(verifyPassword(DEFAULT_TEST_PASSWORD, storedUser?.password_hash ?? '')).resolves.toBe(
			false,
		);

		// Current session survives; other session is revoked.
		const currentMe = await authFetch('/api/auth/me', { jar: primaryJar });
		expect(currentMe.response.status).toBe(200);
		expect(expectApiSuccess<{ user: { passwordChangedAt: string | null } }>(currentMe).user.passwordChangedAt).not.toBeNull();

		const otherMe = await authFetch('/api/auth/me', { jar: secondJar });
		expectFailure(otherMe, 401, API_ERROR_CODES.UNAUTHENTICATED);
		expect(findSetCookie(otherMe.setCookies, AUTH_COOKIE_NAMES.session)).toContain('Max-Age=0');

		const oldLogin = await loginForTest(
			createJar(),
			'alice',
			DEFAULT_TEST_PASSWORD,
			'203.0.113.61',
		);
		expectFailure(oldLogin, 401, API_ERROR_CODES.INVALID_CREDENTIALS);

		const newLoginJar = createJar();
		const newLogin = await loginForTest(newLoginJar, 'alice', newPassword, '203.0.113.62');
		expect(newLogin.response.status).toBe(200);
		const newMe = await authFetch('/api/auth/me', { jar: newLoginJar });
		expect(newMe.response.status).toBe(200);
	});
});
