import type { AuthUser, UserStatus } from '../../src/shared/auth';
import { API_ERROR_CODES } from '../../src/shared/api';
import type { MemberTier } from '../../src/shared/membership';
import { ApiProblem } from '../http/problem';

export interface UserRow {
	id: string;
	username: string;
	email: string;
	password_hash: string;
	status: UserStatus;
	email_verified_at: string | null;
	password_changed_at: string | null;
	must_change_password: number;
	last_login_at: string | null;
	created_at: string;
	updated_at: string;
}

export function toAuthUser(row: UserRow, membership: MemberTier = 'free'): AuthUser {
	return {
		id: row.id,
		username: row.username,
		email: row.email,
		status: row.status,
		emailVerifiedAt: row.email_verified_at,
		passwordChangedAt: row.password_changed_at,
		mustChangePassword: row.must_change_password === 1,
		membership,
		createdAt: row.created_at,
	};
}

export async function findUserByUsername(db: D1Database, username: string): Promise<UserRow | null> {
	return db.prepare('SELECT * FROM users WHERE username = ? LIMIT 1').bind(username).first<UserRow>();
}

export async function findUserByEmail(db: D1Database, email: string): Promise<UserRow | null> {
	return db.prepare('SELECT * FROM users WHERE email = ? LIMIT 1').bind(email).first<UserRow>();
}

export async function findUserByIdentifier(db: D1Database, identifier: string): Promise<UserRow | null> {
	return db
		.prepare('SELECT * FROM users WHERE username = ?1 OR email = ?1 LIMIT 1')
		.bind(identifier)
		.first<UserRow>();
}

function mapUniqueConstraintError(error: unknown): never {
	const message = error instanceof Error ? error.message : String(error);
	if (message.includes('users.username') || message.includes('bio_username_reservations')) {
		throw new ApiProblem(409, API_ERROR_CODES.USERNAME_TAKEN);
	}
	if (message.includes('users.email')) {
		throw new ApiProblem(409, API_ERROR_CODES.EMAIL_TAKEN);
	}
	throw error;
}

export async function isBioUsernameReserved(db: D1Database, username: string): Promise<boolean> {
	const row = await db
		.prepare('SELECT username FROM bio_username_reservations WHERE username = ? LIMIT 1')
		.bind(username)
		.first<{ username: string }>();
	return row !== null;
}

export interface NewUserInput {
	id: string;
	username: string;
	email: string;
	passwordHash: string;
	now: string;
}

export async function createUser(db: D1Database, input: NewUserInput): Promise<AuthUser> {
	let results: D1Result[];
	try {
		results = await db.batch([
			db
				.prepare(
					`INSERT INTO users (id, username, email, password_hash, status, created_at, updated_at)
					 SELECT ?, ?, ?, ?, 'active', ?, ?
					 WHERE NOT EXISTS (
						SELECT 1 FROM bio_username_reservations WHERE username = ?
					 )`,
				)
				.bind(
					input.id,
					input.username,
					input.email,
					input.passwordHash,
					input.now,
					input.now,
					input.username,
				),
			db
				.prepare(
					`INSERT OR IGNORE INTO bio_username_reservations
						(username, owner_type, owner_id, created_at)
					 SELECT ?, 'account', ?, ?
					 WHERE EXISTS (SELECT 1 FROM users WHERE id = ?)`,
				)
				.bind(input.username, input.id, input.now, input.id),
		]);
	} catch (error) {
		mapUniqueConstraintError(error);
	}

	if ((results[0]?.meta.changes ?? 0) === 0) {
		const reserved = await isBioUsernameReserved(db, input.username);
		if (reserved) throw new ApiProblem(409, API_ERROR_CODES.USERNAME_TAKEN);
		const existing = await findUserByUsername(db, input.username);
		if (existing) throw new ApiProblem(409, API_ERROR_CODES.USERNAME_TAKEN);
		throw new ApiProblem(409, API_ERROR_CODES.USERNAME_TAKEN);
	}

	return {
		id: input.id,
		username: input.username,
		email: input.email,
		status: 'active',
		emailVerifiedAt: null,
		passwordChangedAt: null,
		mustChangePassword: false,
		membership: 'free',
		createdAt: input.now,
	};
}

export async function updateUserPassword(
	db: D1Database,
	userId: string,
	passwordHash: string,
	now: string,
): Promise<void> {
	await db
		.prepare(
			`UPDATE users
			 SET password_hash = ?, password_changed_at = ?, must_change_password = 0, updated_at = ?
			 WHERE id = ?`,
		)
		.bind(passwordHash, now, now, userId)
		.run();
}

export async function updateLastLogin(db: D1Database, userId: string, now: string): Promise<void> {
	await db
		.prepare('UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?')
		.bind(now, now, userId)
		.run();
}
