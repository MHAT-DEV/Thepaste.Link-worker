import { AUTH_RATE_LIMITS } from '../../src/shared/auth';
import { API_ERROR_CODES } from '../../src/shared/api';
import { ApiProblem } from '../http/problem';
import { sha256Hex } from './tokens';

export type AuthRateLimitAction = keyof typeof AUTH_RATE_LIMITS;

export function getClientAddress(request: Request): string {
	const cfAddress = request.headers.get('cf-connecting-ip')?.trim();
	if (cfAddress) return cfAddress;
	return 'unknown';
}

export function clientIpRateLimitKey(action: AuthRateLimitAction, request: Request): string {
	return `${action}:ip:${getClientAddress(request)}`;
}

export async function identifierRateLimitKey(
	action: AuthRateLimitAction,
	identifier: string,
): Promise<string> {
	return `${action}:id:${await sha256Hex(identifier)}`;
}

/**
 * Per-account counter used after a user row is found so that alternating
 * between a username and email address cannot bypass identifier limits.
 */
export function accountRateLimitKey(action: AuthRateLimitAction, userId: string): string {
	return `${action}:account:${userId}`;
}

/**
 * D1-backed fixed-window limiter. Every check increments the attempt counter
 * before any password hashing happens, so repeated guesses are rejected
 * cheaply. The window is per counter key and does not extend on rejection.
 */
export interface RateLimitConfig {
	limit: number;
	windowSeconds: number;
}

export async function enforceRateLimit(
	db: D1Database,
	key: string,
	action: AuthRateLimitAction,
	nowMs = Date.now(),
): Promise<void> {
	await enforceFixedWindowRateLimit(db, key, action, AUTH_RATE_LIMITS[action], nowMs);
}

export type FixedWindowRateLimitTable =
	| 'auth_rate_limits'
	| 'appeal_rate_limits'
	| 'feedback_rate_limits';

export async function enforceFixedWindowRateLimit(
	db: D1Database,
	key: string,
	action: string,
	config: RateLimitConfig,
	nowMs = Date.now(),
	table: FixedWindowRateLimitTable = 'auth_rate_limits',
): Promise<void> {
	const nowSeconds = Math.floor(nowMs / 1000);
	const cutoff = nowSeconds - config.windowSeconds;
	const nowIso = new Date(nowMs).toISOString();

	await db
		.prepare(
			`INSERT INTO ${table} (key, action, attempt_count, window_started_at, updated_at)
			 VALUES (?, ?, 1, ?, ?)
			 ON CONFLICT(key) DO UPDATE SET
				attempt_count = CASE
					WHEN ${table}.window_started_at <= ? THEN 1
					ELSE ${table}.attempt_count + 1
				END,
				window_started_at = CASE
					WHEN ${table}.window_started_at <= ? THEN ?
					ELSE ${table}.window_started_at
				END,
				updated_at = excluded.updated_at`,
		)
		.bind(key, action, nowSeconds, nowIso, cutoff, cutoff, nowSeconds)
		.run();

	const row = await db
		.prepare(`SELECT attempt_count, window_started_at FROM ${table} WHERE key = ?`)
		.bind(key)
		.first<{ attempt_count: number; window_started_at: number }>();

	if (!row) return;
	if (row.attempt_count <= config.limit) return;

	const retryAfterSeconds = Math.max(1, row.window_started_at + config.windowSeconds - nowSeconds);
	throw new ApiProblem(429, API_ERROR_CODES.RATE_LIMITED, {
		params: { retryAfter: retryAfterSeconds },
		headers: { 'Retry-After': String(retryAfterSeconds) },
	});
}
