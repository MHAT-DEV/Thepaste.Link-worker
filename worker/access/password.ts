import {
	ACCESS_GRANT_TTL_SECONDS,
	PASSWORD_COOKIE_PREFIX,
	PASSWORD_RATE_LIMITS,
	type AccessItemType,
} from '../../src/shared/password';
import { API_ERROR_CODES } from '../../src/shared/api';
import { hashPassword, verifyPassword } from '../auth/password';
import { readCookie, serializeCookie } from '../auth/cookies';
import { enforceFixedWindowRateLimit, getClientAddress } from '../auth/rateLimit';
import { generateToken, sha256Hex } from '../auth/tokens';
import { ApiProblem } from '../http/problem';

/**
 * D1 table that owns each protected item. Only this allow-list is ever
 * interpolated into SQL; caller-provided table names are impossible.
 */
const ITEM_TABLES: Record<AccessItemType, string> = {
	short_link: 'short_links',
	paste: 'pastes',
	member_bio_page: 'member_bio_pages',
	guest_bio_page: 'guest_bio_pages',
};

export interface ProtectedItemRef {
	itemType: AccessItemType;
	itemId: string;
}

export function grantCookieName(itemType: AccessItemType, itemId: string): string {
	if (!/^[A-Za-z0-9_-]{1,64}$/.test(itemId)) {
		throw new Error('Unsupported access item id');
	}
	return `${PASSWORD_COOKIE_PREFIX}${itemType}_${itemId}`;
}

export async function hashItemPassword(password: string): Promise<string> {
	return hashPassword(password);
}

export async function verifyItemPassword(password: string, storedHash: string): Promise<boolean> {
	return verifyPassword(password, storedHash);
}

/**
 * Stores a new password hash (or NULL to remove protection) and bumps the
 * password version, which immediately invalidates every outstanding grant for
 * the item. Other items' grants are untouched.
 */
export async function setItemPassword(
	db: D1Database,
	item: ProtectedItemRef,
	passwordHash: string | null,
): Promise<void> {
	const table = ITEM_TABLES[item.itemType];
	const now = new Date().toISOString();
	await db.batch([
		db
			.prepare(
				`UPDATE ${table}
				 SET password_hash = ?, password_version = password_version + 1, updated_at = ?
				 WHERE id = ?`,
			)
			.bind(passwordHash, now, item.itemId),
		db
			.prepare(
				`UPDATE access_grants SET revoked_at = ?
				 WHERE item_type = ? AND item_id = ? AND revoked_at IS NULL`,
			)
			.bind(now, item.itemType, item.itemId),
	]);
}

export async function hasValidAccessGrant(
	db: D1Database,
	request: Request,
	item: ProtectedItemRef,
	passwordVersion: number,
): Promise<boolean> {
	const token = readCookie(request, grantCookieName(item.itemType, item.itemId));
	if (!token || !/^[A-Za-z0-9_-]{32,128}$/.test(token)) return false;
	const grantHash = await sha256Hex(token);
	const row = await db
		.prepare(
			`SELECT id FROM access_grants
			 WHERE grant_hash = ? AND item_type = ? AND item_id = ?
			   AND password_version = ? AND revoked_at IS NULL AND expires_at > ?
			 LIMIT 1`,
		)
		.bind(grantHash, item.itemType, item.itemId, passwordVersion, new Date().toISOString())
		.first<{ id: string }>();
	return row !== null;
}

/** Issues a fresh 30-minute grant cookie for exactly one item. */
export async function issueAccessGrant(
	db: D1Database,
	item: ProtectedItemRef,
	passwordVersion: number,
): Promise<string> {
	const token = generateToken(32);
	const grantHash = await sha256Hex(token);
	const now = new Date();
	const expiresAt = new Date(now.getTime() + ACCESS_GRANT_TTL_SECONDS * 1000);
	await db.batch([
		db
			.prepare(
				`INSERT INTO access_grants
				 (id, item_type, item_id, grant_hash, password_version, created_at, expires_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?)`,
			)
			.bind(
				crypto.randomUUID(),
				item.itemType,
				item.itemId,
				grantHash,
				passwordVersion,
				now.toISOString(),
				expiresAt.toISOString(),
			),
		// Opportunistic, indexed cleanup of grants that can no longer authorize.
		db.prepare('DELETE FROM access_grants WHERE expires_at <= ?').bind(now.toISOString()),
	]);
	return serializeCookie(grantCookieName(item.itemType, item.itemId), token, {
		maxAgeSeconds: ACCESS_GRANT_TTL_SECONDS,
		httpOnly: true,
	});
}

/**
 * Counts every verification attempt before checking the password. Both the
 * per-IP and per-item windows must pass, so neither a single client nor a
 * distributed set of clients can guess without bound.
 */
export async function enforcePasswordAttemptLimit(
	db: D1Database,
	item: ProtectedItemRef,
	request: Request,
): Promise<void> {
	const ip = getClientAddress(request);
	await enforceFixedWindowRateLimit(
		db,
		`password:ip:${ip}:${item.itemType}:${item.itemId}`,
		'password_ip',
		PASSWORD_RATE_LIMITS.perIp,
	);
	await enforceFixedWindowRateLimit(
		db,
		`password:item:${item.itemType}:${item.itemId}`,
		'password_item',
		PASSWORD_RATE_LIMITS.perItem,
	);
}

export function passwordRequiredProblem(): ApiProblem {
	return new ApiProblem(401, API_ERROR_CODES.PASSWORD_REQUIRED);
}

export function invalidPasswordProblem(): ApiProblem {
	return new ApiProblem(401, API_ERROR_CODES.INVALID_PASSWORD);
}
