import { API_ERROR_CODES } from '../../src/shared/api';
import { ADMIN_ROLE, type AdminBootstrapStatus } from '../../src/shared/admin';
import { hashPassword } from '../auth/password';
import { bytesToHex, generateRandomBytes, generateToken, timingSafeEqualString } from '../auth/tokens';
import { ApiProblem } from '../http/problem';
import { recordSecurityAuditEvent } from './audit';
import {
	decryptAdminCredentials,
	encryptAdminCredentials,
	type GeneratedAdminCredentials,
} from './crypto';

const BOOTSTRAP_USERNAME_PREFIX = 'admin_';
const BOOTSTRAP_EMAIL_DOMAIN = 'bootstrap.invalid';
const USERNAME_ATTEMPTS = 5;

interface AdminEnvironment {
	ADMIN_BOOTSTRAP_SECRET?: string;
}

interface AdminBootstrapRow {
	id: number;
	status: 'pending' | 'claimed' | 'existing';
	user_id: string | null;
	credential_ciphertext: string | null;
	credential_iv: string | null;
	credential_salt: string | null;
	created_at: string;
	claimed_at: string | null;
	updated_at: string;
}

export type InitializeAdminResult =
	| 'created'
	| 'already-initialized'
	| 'missing-secret';

export function adminBootstrapSecret(env: Env): string | null {
	const value = (env as Env & AdminEnvironment).ADMIN_BOOTSTRAP_SECRET?.trim();
	return value && value.length > 0 ? value : null;
}

export function generateAdminUsername(): string {
	return `${BOOTSTRAP_USERNAME_PREFIX}${bytesToHex(generateRandomBytes(5))}`;
}

export function generateAdminPassword(): string {
	// 24 random bytes -> 32 base64url characters, comfortably above the
	// existing 8-character minimum and with no whitespace.
	return generateToken(24);
}

export async function generateAdminCredentials(): Promise<GeneratedAdminCredentials> {
	const username = generateAdminUsername();
	return {
		username,
		email: `${username}@${BOOTSTRAP_EMAIL_DOMAIN}`,
		password: generateAdminPassword(),
	};
}

export async function getAdminBootstrapRow(
	db: D1Database,
): Promise<AdminBootstrapRow | null> {
	return db
		.prepare(
			`SELECT id, status, user_id, credential_ciphertext, credential_iv,
				credential_salt, created_at, claimed_at, updated_at
			 FROM admin_bootstrap WHERE id = 1 LIMIT 1`,
		)
		.first<AdminBootstrapRow>();
}

export async function getAdminBootstrapStatus(db: D1Database): Promise<AdminBootstrapStatus> {
	const row = await getAdminBootstrapRow(db);
	return {
		initialized: row !== null,
		credentialPending:
			row?.status === 'pending' &&
			row.credential_ciphertext !== null &&
			row.credential_iv !== null &&
			row.credential_salt !== null,
		claimed: row?.status === 'claimed' || row?.status === 'existing',
	};
}

async function hasAdministrator(db: D1Database): Promise<boolean> {
	const row = await db
		.prepare('SELECT user_id FROM user_roles WHERE role = ? LIMIT 1')
		.bind(ADMIN_ROLE)
		.first<{ user_id: string }>();
	return row !== null;
}

async function recordExistingAdministrator(db: D1Database, nowIso: string): Promise<void> {
	await db
		.prepare(
			`INSERT OR IGNORE INTO admin_bootstrap
				(id, status, user_id, credential_ciphertext, credential_iv,
				 credential_salt, created_at, claimed_at, updated_at)
			 SELECT 1, 'existing',
				(SELECT user_id FROM user_roles WHERE role = 'admin' ORDER BY created_at ASC LIMIT 1),
				NULL, NULL, NULL, ?, NULL, ?
			 WHERE EXISTS (SELECT 1 FROM user_roles WHERE role = 'admin')`,
		)
		.bind(nowIso, nowIso)
		.run();
}

/**
 * Idempotent first-admin initialization. The D1 batch serializes concurrent
 * callers: at most one user/role/pending-credentials row can be created, and
 * the single admin_bootstrap row survives later admin deletion.
 */
export async function initializeInitialAdmin(
	env: Env,
	nowMs = Date.now(),
): Promise<InitializeAdminResult> {
	const nowIso = new Date(nowMs).toISOString();
	const secret = adminBootstrapSecret(env);
	const existingRow = await getAdminBootstrapRow(env.DB);
	if (existingRow) return 'already-initialized';
	if (await hasAdministrator(env.DB)) {
		await recordExistingAdministrator(env.DB, nowIso);
		return 'already-initialized';
	}
	if (!secret) return 'missing-secret';

	for (let attempt = 0; attempt < USERNAME_ATTEMPTS; attempt += 1) {
		const credentials = await generateAdminCredentials();
		const passwordHash = await hashPassword(credentials.password);
		const envelope = await encryptAdminCredentials(secret, credentials);
		const userId = crypto.randomUUID();

		const results = await env.DB.batch([
			// Existing administrator (if one appeared concurrently): mark and
			// never create another.
			env.DB.prepare(
				`INSERT OR IGNORE INTO admin_bootstrap
					(id, status, user_id, credential_ciphertext, credential_iv,
					 credential_salt, created_at, claimed_at, updated_at)
				 SELECT 1, 'existing',
					(SELECT user_id FROM user_roles WHERE role = 'admin' ORDER BY created_at ASC LIMIT 1),
					NULL, NULL, NULL, ?, NULL, ?
				 WHERE EXISTS (SELECT 1 FROM user_roles WHERE role = 'admin')`,
			).bind(nowIso, nowIso),
			// The guarded user insert is the creation lock.
			env.DB.prepare(
				`INSERT INTO users
					(id, username, email, password_hash, status, must_change_password,
					 created_at, updated_at)
				 SELECT ?, ?, ?, ?, 'active', 1, ?, ?
				 WHERE NOT EXISTS (SELECT 1 FROM user_roles WHERE role = 'admin')
				   AND NOT EXISTS (SELECT 1 FROM admin_bootstrap WHERE id = 1)
				   AND NOT EXISTS (
						SELECT 1 FROM users WHERE username = ? OR email = ?
				   )
				   AND NOT EXISTS (
						SELECT 1 FROM bio_username_reservations WHERE username = ?
				   )`,
			).bind(
				userId,
				credentials.username,
				credentials.email,
				passwordHash,
				nowIso,
				nowIso,
				credentials.username,
				credentials.email,
				credentials.username,
			),
			env.DB.prepare(
				`INSERT OR IGNORE INTO bio_username_reservations
					(username, owner_type, owner_id, created_at)
				 SELECT ?, 'account', ?, ?
				 WHERE EXISTS (SELECT 1 FROM users WHERE id = ?)`,
			).bind(credentials.username, userId, nowIso, userId),
			env.DB.prepare(
				`INSERT INTO user_roles (user_id, role, created_at)
				 SELECT ?, 'admin', ?
				 WHERE EXISTS (SELECT 1 FROM users WHERE id = ?)
				   AND NOT EXISTS (SELECT 1 FROM user_roles WHERE role = 'admin')`,
			).bind(userId, nowIso, userId),
			env.DB.prepare(
				`INSERT INTO admin_bootstrap
					(id, status, user_id, credential_ciphertext, credential_iv,
					 credential_salt, created_at, claimed_at, updated_at)
				 SELECT 1, 'pending', ?, ?, ?, ?, ?, NULL, ?
				 WHERE EXISTS (
					SELECT 1 FROM user_roles WHERE user_id = ? AND role = 'admin'
				 )
				   AND NOT EXISTS (SELECT 1 FROM admin_bootstrap WHERE id = 1)`,
			).bind(
				userId,
				envelope.ciphertext,
				envelope.iv,
				envelope.salt,
				nowIso,
				nowIso,
				userId,
			),
		]);

		if ((results[4]?.meta.changes ?? 0) > 0) {
			await recordSecurityAuditEvent(
				env.DB,
				{ eventType: 'initial_admin_created', targetUserId: userId },
				nowMs,
			);
			return 'created';
		}

		const row = await getAdminBootstrapRow(env.DB);
		if (row || (await hasAdministrator(env.DB))) return 'already-initialized';
	}

	throw new ApiProblem(500, API_ERROR_CODES.INTERNAL_ERROR);
}

let bootstrapPromise: Promise<void> | null = null;

/** Per-isolate fast path; D1 guards remain authoritative across isolates. */
export function ensureInitialAdmin(env: Env): Promise<void> {
	if (!bootstrapPromise) {
		bootstrapPromise = initializeInitialAdmin(env)
			.then(() => undefined)
			.catch((error: unknown) => {
				bootstrapPromise = null;
				throw error;
			});
	}
	return bootstrapPromise;
}

export function resetAdminBootstrapCacheForTests(): void {
	bootstrapPromise = null;
}

/**
 * One-time retrieval. The caller must already have compared the supplied
 * initialization secret in constant time. Plaintext exists only in memory and
 * is never written to D1 or logs; the encrypted envelope is destroyed on the
 * first successful claim.
 */
export async function claimInitialAdminCredentials(
	env: Env,
	suppliedSecret: string,
	nowMs = Date.now(),
): Promise<GeneratedAdminCredentials> {
	const configuredSecret = adminBootstrapSecret(env);
	if (!configuredSecret || !timingSafeEqualString(suppliedSecret, configuredSecret)) {
		throw new ApiProblem(403, API_ERROR_CODES.FORBIDDEN);
	}

	await initializeInitialAdmin(env, nowMs);
	const row = await getAdminBootstrapRow(env.DB);
	if (
		!row ||
		row.status !== 'pending' ||
		!row.credential_ciphertext ||
		!row.credential_iv ||
		!row.credential_salt
	) {
		throw new ApiProblem(410, API_ERROR_CODES.ADMIN_BOOTSTRAP_ALREADY_CLAIMED);
	}

	const credentials = await decryptAdminCredentials(configuredSecret, {
		ciphertext: row.credential_ciphertext,
		iv: row.credential_iv,
		salt: row.credential_salt,
	});
	if (!credentials) {
		throw new ApiProblem(503, API_ERROR_CODES.ADMIN_BOOTSTRAP_UNAVAILABLE);
	}

	const nowIso = new Date(nowMs).toISOString();
	const result = await env.DB.prepare(
		`UPDATE admin_bootstrap
		 SET status = 'claimed', claimed_at = ?, credential_ciphertext = NULL,
			credential_iv = NULL, credential_salt = NULL, updated_at = ?
		 WHERE id = 1 AND status = 'pending' AND credential_ciphertext = ?`,
	)
		.bind(nowIso, nowIso, row.credential_ciphertext)
		.run();
	if ((result.meta.changes ?? 0) === 0) {
		throw new ApiProblem(410, API_ERROR_CODES.ADMIN_BOOTSTRAP_ALREADY_CLAIMED);
	}

	await recordSecurityAuditEvent(
		env.DB,
		{
			eventType: 'admin_bootstrap_credentials_claimed',
			targetUserId: row.user_id,
		},
		nowMs,
	);
	return credentials;
}
