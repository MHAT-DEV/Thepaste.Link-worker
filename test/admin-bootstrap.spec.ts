import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { ADMIN_BOOTSTRAP_HEADER } from '../src/shared/admin';
import { API_ERROR_CODES } from '../src/shared/api';
import { AUTH_COOKIE_NAMES } from '../src/shared/auth';
import {
	claimInitialAdminCredentials,
	generateAdminCredentials,
	generateAdminPassword,
	generateAdminUsername,
	getAdminBootstrapRow,
	initializeInitialAdmin,
	resetAdminBootstrapCacheForTests,
} from '../worker/admin/bootstrap';
import { decryptAdminCredentials, encryptAdminCredentials } from '../worker/admin/crypto';
import { hashPassword, verifyPassword } from '../worker/auth/password';
import { isPasswordChangeExemptPath } from '../worker/auth/passwordGate';
import { handleAdminRequest } from '../worker/routes/admin';
import {
	authFetch,
	bootstrapCsrf,
	createJar,
	DEFAULT_TEST_IP,
	expectApiSuccess,
	findSetCookie,
	loginForTest,
	registerForTest,
	resetAuthData,
} from './helpers/auth';

const BOOTSTRAP_SECRET = 'test-only-admin-bootstrap-secret-with-enough-entropy';

function adminEnv(secret = BOOTSTRAP_SECRET): Env {
	return { DB: env.DB, ADMIN_BOOTSTRAP_SECRET: secret } as unknown as Env;
}

function claimRequest(secret = BOOTSTRAP_SECRET): Request {
	return new Request('https://thepaste.link/api/admin/bootstrap/claim', {
		method: 'POST',
		headers: {
			[ADMIN_BOOTSTRAP_HEADER]: secret,
			'CF-Connecting-IP': DEFAULT_TEST_IP,
		},
	});
}

async function countAdministrators(): Promise<number> {
	const row = await env.DB.prepare(
		'SELECT COUNT(*) AS count FROM user_roles WHERE role = ?',
	)
		.bind('admin')
		.first<{ count: number }>();
	return row?.count ?? 0;
}

interface SeededAdmin {
	id: string;
	username: string;
	email: string;
}

async function seedAdministrator(
	password: string,
	mustChangePassword: boolean,
): Promise<SeededAdmin> {
	const id = crypto.randomUUID();
	const username = `seed_admin_${id.slice(0, 8)}`;
	const email = `${username}@example.com`;
	const now = new Date().toISOString();
	await env.DB.prepare(
		`INSERT INTO users
			(id, username, email, password_hash, status, must_change_password, created_at, updated_at)
		 VALUES (?, ?, ?, ?, 'active', ?, ?, ?)`,
	)
		.bind(id, username, email, await hashPassword(password), mustChangePassword ? 1 : 0, now, now)
		.run();
	await env.DB.prepare(
		`INSERT INTO user_roles (user_id, role, created_at) VALUES (?, 'admin', ?)`,
	)
		.bind(id, now)
		.run();
	return { id, username, email };
}

beforeEach(async () => {
	await resetAuthData();
	resetAdminBootstrapCacheForTests();
});

describe('initial administrator credential generation', () => {
	it('generates unpredictable usernames and strong passwords and hashes the password', async () => {
		const first = await generateAdminCredentials();
		const second = await generateAdminCredentials();
		expect(first.username).toMatch(/^admin_[0-9a-f]{10}$/);
		expect(first.username).not.toBe(second.username);
		expect(first.password).not.toBe(second.password);
		expect(first.password.length).toBeGreaterThanOrEqual(32);
		expect(first.password).not.toMatch(/\s/);
		expect(generateAdminUsername()).not.toBe(generateAdminUsername());
		expect(generateAdminPassword()).not.toBe(generateAdminPassword());

		const hash = await hashPassword(first.password);
		expect(hash).not.toContain(first.password);
		expect(await verifyPassword(first.password, hash)).toBe(true);
		expect(await verifyPassword(`${first.password}x`, hash)).toBe(false);
	});

	it('encrypts credentials for one-time delivery with a secret-derived key', async () => {
		const credentials = await generateAdminCredentials();
		const envelope = await encryptAdminCredentials(BOOTSTRAP_SECRET, credentials);
		expect(JSON.stringify(envelope)).not.toContain(credentials.password);
		expect(await decryptAdminCredentials(BOOTSTRAP_SECRET, envelope)).toEqual(credentials);
		expect(await decryptAdminCredentials('different-secret', envelope)).toBeNull();
	});
});

describe('first-time administrator initialization', () => {
	it('creates exactly one admin with a hashed password and pending encrypted credentials', async () => {
		expect(await initializeInitialAdmin(adminEnv())).toBe('created');
		const admin = await env.DB.prepare(
			`SELECT u.id, u.username, u.email, u.password_hash, u.must_change_password
			 FROM users u INNER JOIN user_roles r ON r.user_id = u.id
			 WHERE r.role = 'admin' LIMIT 1`,
		).first<{
			id: string;
			username: string;
			email: string;
			password_hash: string;
			must_change_password: number;
		}>();
		expect(admin).toBeDefined();
		expect(admin?.username).toMatch(/^admin_[0-9a-f]{10}$/);
		expect(admin?.email).toBe(`${admin?.username}@bootstrap.invalid`);
		expect(admin?.password_hash).toMatch(/^pbkdf2_sha256\$/);
		expect(admin?.must_change_password).toBe(1);
		expect(await countAdministrators()).toBe(1);

		const row = await getAdminBootstrapRow(env.DB);
		expect(row?.status).toBe('pending');
		expect(row?.credential_ciphertext).toBeTruthy();
		expect(row?.credential_iv).toBeTruthy();
		expect(row?.credential_salt).toBeTruthy();
	});

	it('does not initialize without a bootstrap secret and can recover later', async () => {
		expect(await initializeInitialAdmin({ DB: env.DB } as Env)).toBe('missing-secret');
		expect(await countAdministrators()).toBe(0);
		expect(await getAdminBootstrapRow(env.DB)).toBeNull();

		expect(await initializeInitialAdmin(adminEnv())).toBe('created');
		expect(await countAdministrators()).toBe(1);
	});

	it('is atomic under concurrent initialization attempts', async () => {
		const results = await Promise.all(
			Array.from({ length: 8 }, () => initializeInitialAdmin(adminEnv())),
		);
		expect(results.filter((result) => result === 'created')).toHaveLength(1);
		expect(await countAdministrators()).toBe(1);
		const rows = await env.DB.prepare('SELECT COUNT(*) AS count FROM admin_bootstrap').first<{
			count: number;
		}>();
		expect(rows?.count).toBe(1);
	});

	it('preserves an existing administrator and never overwrites the role', async () => {
		const existing = await seedAdministrator('ExistingAdminPass123!', false);
		expect(await initializeInitialAdmin(adminEnv())).toBe('already-initialized');
		expect(await countAdministrators()).toBe(1);
		const row = await getAdminBootstrapRow(env.DB);
		expect(row?.status).toBe('existing');
		expect(row?.user_id).toBe(existing.id);
		const role = await env.DB.prepare('SELECT role FROM user_roles WHERE user_id = ?')
			.bind(existing.id)
			.first<{ role: string }>();
		expect(role?.role).toBe('admin');
	});

	it('keeps the same bootstrap state on repeated initialization', async () => {
		expect(await initializeInitialAdmin(adminEnv())).toBe('created');
		const first = await getAdminBootstrapRow(env.DB);
		expect(await initializeInitialAdmin(adminEnv())).toBe('already-initialized');
		const second = await getAdminBootstrapRow(env.DB);
		expect(second?.credential_ciphertext).toBe(first?.credential_ciphertext);
		expect(await countAdministrators()).toBe(1);
	});

	it('never recreates the initial administrator after the account is deleted', async () => {
		await initializeInitialAdmin(adminEnv());
		const created = await getAdminBootstrapRow(env.DB);
		await env.DB.prepare('DELETE FROM users WHERE id = ?').bind(created?.user_id).run();
		expect(await countAdministrators()).toBe(0);

		expect(await initializeInitialAdmin(adminEnv())).toBe('already-initialized');
		expect(await countAdministrators()).toBe(0);
		const guard = await getAdminBootstrapRow(env.DB);
		expect(guard?.user_id).toBeNull();
	});
});

describe('one-time credential retrieval', () => {
	it('rejects a wrong secret, returns credentials once, then destroys the envelope', async () => {
		await initializeInitialAdmin(adminEnv());
		await expect(
			handleAdminRequest(
				claimRequest('wrong-secret'),
				adminEnv(),
				'request-wrong',
				'/api/admin/bootstrap/claim',
			),
		).rejects.toMatchObject({ status: 403, code: API_ERROR_CODES.FORBIDDEN });

		const response = await handleAdminRequest(
			claimRequest(),
			adminEnv(),
			'request-claim',
			'/api/admin/bootstrap/claim',
		);
		expect(response?.status).toBe(200);
		expect(response?.headers.get('cache-control')).toBe('no-store');
		const payload = (await response?.json()) as {
			ok: boolean;
			data: { username: string; email: string; password: string; mustChangePassword: boolean };
		};
		expect(payload.ok).toBe(true);
		expect(payload.data.mustChangePassword).toBe(true);
		expect(payload.data.username).toMatch(/^admin_/);

		const admin = await env.DB.prepare(
			`SELECT password_hash FROM users WHERE username = ? LIMIT 1`,
		)
			.bind(payload.data.username)
			.first<{ password_hash: string }>();
		expect(await verifyPassword(payload.data.password, admin?.password_hash ?? '')).toBe(true);

		const stored = await getAdminBootstrapRow(env.DB);
		expect(stored?.status).toBe('claimed');
		expect(stored?.credential_ciphertext).toBeNull();
		expect(stored?.credential_iv).toBeNull();
		expect(stored?.credential_salt).toBeNull();
		expect(JSON.stringify(stored)).not.toContain(payload.data.password);
		expect(JSON.stringify(stored)).not.toContain(BOOTSTRAP_SECRET);

		await expect(
			handleAdminRequest(
				claimRequest(),
				adminEnv(),
				'request-claim-again',
				'/api/admin/bootstrap/claim',
			),
		).rejects.toMatchObject({
			status: 410,
			code: API_ERROR_CODES.ADMIN_BOOTSTRAP_ALREADY_CLAIMED,
		});

		expect(await initializeInitialAdmin(adminEnv())).toBe('already-initialized');
		expect((await getAdminBootstrapRow(env.DB))?.status).toBe('claimed');
	});

	it('keeps the pending envelope when the configured secret cannot decrypt it', async () => {
		await initializeInitialAdmin(adminEnv());
		await expect(
			claimInitialAdminCredentials(adminEnv('rotated-wrong-secret'), BOOTSTRAP_SECRET),
		).rejects.toMatchObject({ code: API_ERROR_CODES.FORBIDDEN });
		await expect(
			claimInitialAdminCredentials(adminEnv('rotated-wrong-secret'), 'rotated-wrong-secret'),
		).rejects.toMatchObject({ code: API_ERROR_CODES.ADMIN_BOOTSTRAP_UNAVAILABLE });
		const row = await getAdminBootstrapRow(env.DB);
		expect(row?.status).toBe('pending');
		expect(row?.credential_ciphertext).toBeTruthy();
	});
});

describe('mandatory initial password change', () => {
	const INITIAL_PASSWORD = 'InitialAdminPass123!';
	const NEW_PASSWORD = 'ReplacementAdminPass456!';

	it('blocks normal and admin APIs, revokes every session, and requires a new login', async () => {
		const admin = await seedAdministrator(INITIAL_PASSWORD, true);
		const jar = createJar();
		const login = await loginForTest(jar, admin.username, INITIAL_PASSWORD);
		const session = expectApiSuccess<{ user: { mustChangePassword: boolean } }>(login);
		expect(session.user.mustChangePassword).toBe(true);

		const blocked = await authFetch('/api/links', { jar });
		expect(blocked.response.status).toBe(403);
		expect(blocked.payload?.ok === false ? blocked.payload.error.code : null).toBe(
			API_ERROR_CODES.PASSWORD_CHANGE_REQUIRED,
		);
		const blockedAdmin = await authFetch('/api/admin/status', { jar });
		expect(blockedAdmin.response.status).toBe(403);
		expect(blockedAdmin.payload?.ok === false ? blockedAdmin.payload.error.code : null).toBe(
			API_ERROR_CODES.PASSWORD_CHANGE_REQUIRED,
		);
		const me = await authFetch('/api/auth/me', { jar });
		expect(me.response.status).toBe(200);

		const changed = await authFetch('/api/auth/password', {
			method: 'POST',
			jar,
			body: { currentPassword: INITIAL_PASSWORD, newPassword: NEW_PASSWORD },
		});
		expect(changed.response.status).toBe(200);
		expect(findSetCookie(changed.setCookies, AUTH_COOKIE_NAMES.session)).toContain('Max-Age=0');

		const sessions = await env.DB.prepare(
			'SELECT COUNT(*) AS count FROM sessions WHERE user_id = ? AND revoked_at IS NULL',
		)
			.bind(admin.id)
			.first<{ count: number }>();
		expect(sessions?.count).toBe(0);
		const user = await env.DB.prepare(
			'SELECT must_change_password FROM users WHERE id = ? LIMIT 1',
		)
			.bind(admin.id)
			.first<{ must_change_password: number }>();
		expect(user?.must_change_password).toBe(0);

		const audit = await env.DB.prepare(
			`SELECT details FROM security_audit_events
			 WHERE event_type = 'mandatory_password_changed' AND target_user_id = ?
			 LIMIT 1`,
		)
			.bind(admin.id)
			.first<{ details: string }>();
		expect(audit).toBeDefined();
		expect(audit?.details).not.toContain(INITIAL_PASSWORD);
		expect(audit?.details).not.toContain(NEW_PASSWORD);

		const oldLogin = await loginForTest(createJar(), admin.username, INITIAL_PASSWORD);
		expect(oldLogin.response.status).toBe(401);
		const newJar = createJar();
		const newLogin = await loginForTest(newJar, admin.username, NEW_PASSWORD);
		const newSession = expectApiSuccess<{ user: { mustChangePassword: boolean } }>(newLogin);
		expect(newSession.user.mustChangePassword).toBe(false);
		const adminStatus = await authFetch('/api/admin/status', { jar: newJar });
		expect(adminStatus.response.status).toBe(200);
	});

	it('rejects a weak or unchanged replacement password', async () => {
		const admin = await seedAdministrator(INITIAL_PASSWORD, true);
		const jar = createJar();
		await loginForTest(jar, admin.username, INITIAL_PASSWORD);

		const weak = await authFetch('/api/auth/password', {
			method: 'POST',
			jar,
			body: { currentPassword: INITIAL_PASSWORD, newPassword: 'short' },
		});
		expect(weak.response.status).toBe(422);
		const same = await authFetch('/api/auth/password', {
			method: 'POST',
			jar,
			body: { currentPassword: INITIAL_PASSWORD, newPassword: INITIAL_PASSWORD },
		});
		expect(same.response.status).toBe(422);
	});
});

describe('password-change gate allowlist', () => {
	it('allows only the minimum authentication, claim, and health surfaces', () => {
		for (const path of [
			'/api/auth/login',
			'/api/auth/logout',
			'/api/auth/me',
			'/api/auth/password',
			'/api/admin/bootstrap/claim',
			'/api/health',
		]) {
			expect(isPasswordChangeExemptPath(path), path).toBe(true);
		}
		for (const path of ['/api/links', '/api/pastes', '/api/bio', '/api/admin/status', '/api/auth/avatar']) {
			expect(isPasswordChangeExemptPath(path), path).toBe(false);
		}
	});
});

describe('role boundaries', () => {
	it('never assigns a role through public registration and rejects admin APIs', async () => {
		const jar = createJar();
		await bootstrapCsrf(jar);
		const result = await registerForTest(jar, {
			username: 'ordinary_member',
			email: 'ordinary_member@example.com',
		});
		const session = expectApiSuccess<{ user: { id: string } }>(result);
		const role = await env.DB.prepare('SELECT role FROM user_roles WHERE user_id = ?')
			.bind(session.user.id)
			.first<{ role: string }>();
		expect(role).toBeNull();

		const adminStatus = await authFetch('/api/admin/status', { jar });
		expect(adminStatus.response.status).toBe(403);
		expect(adminStatus.payload?.ok === false ? adminStatus.payload.error.code : null).toBe(
			API_ERROR_CODES.FORBIDDEN,
		);
	});
});
