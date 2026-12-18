import {
	AUTH_COOKIE_NAMES,
	AUTH_SESSION_TTL_SECONDS,
	type AuthUser,
	type UserStatus,
} from '../../src/shared/auth';
import { memberTierFromRole } from '../../src/shared/membership';
import { readCookie } from './cookies';
import { generateToken, sha256Hex } from './tokens';

export interface CreatedSession {
	sessionId: string;
	token: string;
	expiresAt: string;
}

export interface SessionLookupRow {
	session_id: string;
	session_expires_at: string;
	session_revoked_at: string | null;
	user_id: string;
	username: string;
	email: string;
	status: UserStatus;
	email_verified_at: string | null;
	password_changed_at: string | null;
	must_change_password: number;
	role: string | null;
	created_at: string;
}

export type SessionLookupResult =
	| {
			status: 'active';
			sessionId: string;
			expiresAt: string;
			user: AuthUser;
	  }
	| { status: 'disabled'; sessionId: string }
	| { status: 'invalid' };

const MAX_TOKEN_LENGTH = 256;
const SESSION_IDLE_SWEEP_LIMIT = 1000;

export async function hashSessionToken(token: string): Promise<string> {
	return sha256Hex(token);
}

export async function createSession(
	db: D1Database,
	userId: string,
	nowMs = Date.now(),
): Promise<CreatedSession> {
	const sessionId = crypto.randomUUID();
	const token = generateToken(32);
	const tokenHash = await hashSessionToken(token);
	const createdAt = new Date(nowMs).toISOString();
	const expiresAt = new Date(nowMs + AUTH_SESSION_TTL_SECONDS * 1000).toISOString();

	await db
		.prepare(
			`INSERT INTO sessions (id, user_id, token_hash, created_at, expires_at, revoked_at)
			 VALUES (?, ?, ?, ?, ?, NULL)`,
		)
		.bind(sessionId, userId, tokenHash, createdAt, expiresAt)
		.run();

	return { sessionId, token, expiresAt };
}

export async function lookupSession(
	db: D1Database,
	request: Request,
	nowMs = Date.now(),
): Promise<SessionLookupResult> {
	const token = readCookie(request, AUTH_COOKIE_NAMES.session);
	if (!token || token.length > MAX_TOKEN_LENGTH) {
		return { status: 'invalid' };
	}

	const tokenHash = await hashSessionToken(token);
	const row = await db
		.prepare(
			`SELECT
				s.id AS session_id,
				s.expires_at AS session_expires_at,
				s.revoked_at AS session_revoked_at,
				u.id AS user_id,
				u.username AS username,
				u.email AS email,
				u.status AS status,
				u.email_verified_at AS email_verified_at,
				u.password_changed_at AS password_changed_at,
				u.must_change_password AS must_change_password,
				ur.role AS role,
				u.created_at AS created_at
			FROM sessions s
			INNER JOIN users u ON u.id = s.user_id
			LEFT JOIN user_roles ur ON ur.user_id = u.id
			WHERE s.token_hash = ?
			LIMIT 1`,
		)
		.bind(tokenHash)
		.first<SessionLookupRow>();

	if (!row) return { status: 'invalid' };
	if (row.session_revoked_at !== null) return { status: 'invalid' };
	const expiresAtMs = Date.parse(row.session_expires_at);
	if (Number.isNaN(expiresAtMs) || expiresAtMs <= nowMs) return { status: 'invalid' };
	if (row.status !== 'active') {
		return { status: 'disabled', sessionId: row.session_id };
	}

	return {
		status: 'active',
		sessionId: row.session_id,
		expiresAt: row.session_expires_at,
		user: {
			id: row.user_id,
			username: row.username,
			email: row.email,
			status: row.status,
			emailVerifiedAt: row.email_verified_at,
			passwordChangedAt: row.password_changed_at,
			mustChangePassword: row.must_change_password === 1,
			membership: memberTierFromRole(row.role),
			createdAt: row.created_at,
		},
	};
}

export async function revokeSessionById(
	db: D1Database,
	sessionId: string,
	now: string,
): Promise<boolean> {
	const result = await db
		.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL')
		.bind(now, sessionId)
		.run();
	return (result.meta.changes ?? 0) > 0;
}

export async function revokeSessionByRequest(
	db: D1Database,
	request: Request,
	now: string,
): Promise<boolean> {
	const token = readCookie(request, AUTH_COOKIE_NAMES.session);
	if (!token || token.length > MAX_TOKEN_LENGTH) return false;
	const tokenHash = await hashSessionToken(token);
	const result = await db
		.prepare('UPDATE sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL')
		.bind(now, tokenHash)
		.run();
	return (result.meta.changes ?? 0) > 0;
}

export async function revokeOtherSessions(
	db: D1Database,
	userId: string,
	currentSessionId: string,
	now: string,
): Promise<number> {
	const result = await db
		.prepare(
			'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND id != ? AND revoked_at IS NULL',
		)
		.bind(now, userId, currentSessionId)
		.run();
	return result.meta.changes ?? 0;
}

export async function revokeAllSessions(
	db: D1Database,
	userId: string,
	now: string,
): Promise<number> {
	const result = await db
		.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
		.bind(now, userId)
		.run();
	return result.meta.changes ?? 0;
}

/**
 * Bounded best-effort cleanup of sessions that are already expired or were
 * revoked more than a day ago. Never touches active sessions.
 */
export async function pruneStaleSessions(db: D1Database, nowMs = Date.now()): Promise<void> {
	const now = new Date(nowMs).toISOString();
	const revokedBefore = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();
	await db
		.prepare(
			`DELETE FROM sessions
			 WHERE id IN (
				SELECT id FROM sessions
				WHERE expires_at <= ? OR (revoked_at IS NOT NULL AND revoked_at <= ?)
				LIMIT ?
			 )`,
		)
		.bind(now, revokedBefore, SESSION_IDLE_SWEEP_LIMIT)
		.run();
}
