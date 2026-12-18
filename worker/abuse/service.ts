import { API_ERROR_CODES } from '../../src/shared/api';
import {
	GUEST_CHURN_IDENTITY_THRESHOLD,
	GUEST_CHURN_WINDOW_SECONDS,
	GUEST_IDENTITY_RATE_LIMITS,
	GUEST_RESET_WINDOW_SECONDS,
	GUEST_RESTRICTION_SECONDS,
} from '../../src/shared/abuse';
import { getQuotaWindow } from '../../src/shared/links';
import { enforceFixedWindowRateLimit } from '../auth/rateLimit';
import { ApiProblem } from '../http/problem';
import { verifyTurnstile } from './turnstile';

export interface GuestIdentityRegistration {
	guestKeyHash: string;
	ipKey: string;
	networkKey: string;
	nowMs: number;
}

export interface GuestIdentityDecision {
	riskScore: number;
	riskReason: string | null;
	restrictedUntil: string | null;
	carryoverUsed: number;
}

interface PriorIdentityRow {
	guest_key_hash: string;
	used_today: number;
	has_bio: boolean;
	recent_pastes: number;
}

/**
 * Records a newly minted guest identity and evaluates reset/churn signals.
 *
 * The cookie remains the ownership key. Network HMACs are only risk signals:
 * a brand-new identity on a network where another identity was recently active
 * inherits that identity's consumed short-link quota for the day and receives
 * a temporary creation restriction. Existing cookie holders are never affected,
 * so ordinary users sharing one network keep their independent quotas.
 */
export async function registerGuestIdentity(
	db: D1Database,
	registration: GuestIdentityRegistration,
): Promise<GuestIdentityDecision> {
	const { guestKeyHash, ipKey, networkKey, nowMs } = registration;
	const nowIso = new Date(nowMs).toISOString();
	const resetCutoffIso = new Date(nowMs - GUEST_RESET_WINDOW_SECONDS * 1000).toISOString();
	const churnCutoffIso = new Date(nowMs - GUEST_CHURN_WINDOW_SECONDS * 1000).toISOString();
	const { quotaDate } = getQuotaWindow(nowMs);

	await enforceFixedWindowRateLimit(
		db,
		`guest_identity:ip:${ipKey}`,
		'guest_identity',
		GUEST_IDENTITY_RATE_LIMITS.ip,
		nowMs,
	);
	await enforceFixedWindowRateLimit(
		db,
		`guest_identity:network:${networkKey}`,
		'guest_identity',
		GUEST_IDENTITY_RATE_LIMITS.network,
		nowMs,
	);

	const prior = await db
		.prepare(
			`SELECT r.guest_key_hash,
				COALESCE((
					SELECT q.used_count FROM daily_link_quotas q
					WHERE q.quota_key = 'guest:' || r.guest_key_hash AND q.quota_date = ?
					LIMIT 1
				), 0) AS used_today,
				EXISTS(
					SELECT 1 FROM guest_bio_pages b WHERE b.guest_key_hash = r.guest_key_hash
				) AS has_bio,
				(
					SELECT COUNT(*) FROM pastes p
					WHERE p.guest_key_hash = r.guest_key_hash AND p.created_at >= ?
				) AS recent_pastes
			 FROM guest_identity_registry r
			 WHERE r.network_key = ? AND r.guest_key_hash <> ? AND r.last_seen_at >= ?
			 ORDER BY r.last_seen_at DESC
			 LIMIT 1`,
		)
		.bind(quotaDate, resetCutoffIso, networkKey, guestKeyHash, resetCutoffIso)
		.first<PriorIdentityRow>();

	const churn = await db
		.prepare(
			`SELECT COUNT(*) AS count FROM guest_identity_registry
			 WHERE network_key = ? AND first_seen_at >= ?`,
		)
		.bind(networkKey, churnCutoffIso)
		.first<{ count: number }>();
	const churnCount = churn?.count ?? 0;

	const reasons: string[] = [];
	let riskScore = 0;
	const carryoverUsed = Math.max(0, prior?.used_today ?? 0);
	if (carryoverUsed > 0) {
		riskScore += 3;
		reasons.push('recent_link_quota');
	}
	if (prior?.has_bio) {
		riskScore += 3;
		reasons.push('recent_bio_page');
	}
	if ((prior?.recent_pastes ?? 0) > 0) {
		riskScore += 2;
		reasons.push('recent_pastes');
	}
	if (churnCount >= GUEST_CHURN_IDENTITY_THRESHOLD) {
		riskScore += 2;
		reasons.push('identity_churn');
	}

	const restrictedUntil =
		riskScore >= 3
			? new Date(nowMs + GUEST_RESTRICTION_SECONDS * 1000).toISOString()
			: null;
	const riskReason = reasons.length > 0 ? reasons.join(',') : null;

	const statements = [
		db
			.prepare(
				`INSERT INTO guest_identity_registry
					(guest_key_hash, ip_key, network_key, first_seen_at, last_seen_at,
					 risk_score, risk_reason, restricted_until, created_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			)
			.bind(
				guestKeyHash,
				ipKey,
				networkKey,
				nowIso,
				nowIso,
				riskScore,
				riskReason,
				restrictedUntil,
				nowIso,
			),
	];

	if (carryoverUsed > 0) {
		statements.push(
			db
				.prepare(
					`INSERT INTO daily_link_quotas
						(quota_key, quota_date, account_type, used_count, updated_at, last_token)
					 VALUES (?, ?, 'guest', ?, ?, NULL)
					 ON CONFLICT(quota_key, quota_date) DO UPDATE SET
						used_count = MAX(daily_link_quotas.used_count, excluded.used_count),
						updated_at = excluded.updated_at`,
				)
				.bind(`guest:${guestKeyHash}`, quotaDate, carryoverUsed, nowIso),
		);
	}

	if (riskScore >= 3) {
		statements.push(
			db
				.prepare(
					`INSERT INTO abuse_events
						(id, event_type, ip_key, network_key, guest_key_hash, risk_score,
						 details, created_at)
					 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
				)
				.bind(
					crypto.randomUUID(),
					'guest_identity_reset_suspected',
					ipKey,
					networkKey,
					guestKeyHash,
					riskScore,
					JSON.stringify({ carryoverUsed, churnCount, priorUsedToday: prior?.used_today ?? 0 }),
					nowIso,
				),
		);
	}

	await db.batch(statements);
	return { riskScore, riskReason, restrictedUntil, carryoverUsed };
}

/** Best-effort recency signal after a successful creation; never fails a request. */
export async function markGuestIdentityActivity(
	db: D1Database,
	identity: { guestKeyHash: string | null; ipKey: string | null; networkKey: string | null },
	nowMs = Date.now(),
): Promise<void> {
	if (!identity.guestKeyHash || !identity.ipKey || !identity.networkKey) return;
	const nowIso = new Date(nowMs).toISOString();
	try {
		await db
			.prepare(
				`INSERT INTO guest_identity_registry
					(guest_key_hash, ip_key, network_key, first_seen_at, last_seen_at,
					 risk_score, risk_reason, restricted_until, created_at)
				 VALUES (?, ?, ?, ?, ?, 0, NULL, NULL, ?)
				 ON CONFLICT(guest_key_hash) DO UPDATE SET
					last_seen_at = excluded.last_seen_at,
					ip_key = excluded.ip_key,
					network_key = excluded.network_key`,
			)
			.bind(
				identity.guestKeyHash,
				identity.ipKey,
				identity.networkKey,
				nowIso,
				nowIso,
				nowIso,
			)
			.run();
	} catch (error) {
		console.error(
			JSON.stringify({
				level: 'error',
				message: 'Failed to update guest identity activity',
				error: error instanceof Error ? error.message : String(error),
			}),
		);
	}
}

/**
 * Applies a temporary risk restriction to guest creation endpoints. Members
 * never reach this check, and read-only endpoints stay available.
 */
export async function enforceGuestCreationRestriction(
	db: D1Database,
	request: Request,
	env: Env,
	guestKeyHash: string | null,
	nowMs = Date.now(),
): Promise<void> {
	if (!guestKeyHash) return;
	const row = await db
		.prepare('SELECT restricted_until FROM guest_identity_registry WHERE guest_key_hash = ? LIMIT 1')
		.bind(guestKeyHash)
		.first<{ restricted_until: string | null }>();
	if (!row?.restricted_until) return;
	const restrictedUntilMs = Date.parse(row.restricted_until);
	if (Number.isNaN(restrictedUntilMs) || restrictedUntilMs <= nowMs) return;
	if (await verifyTurnstile(request, env)) {
		await clearGuestIdentityRestriction(db, guestKeyHash, nowMs);
		return;
	}
	const retryAfterSeconds = Math.max(1, Math.ceil((restrictedUntilMs - nowMs) / 1000));
	throw new ApiProblem(429, API_ERROR_CODES.RATE_LIMITED, {
		params: { retryAfter: retryAfterSeconds },
		headers: { 'Retry-After': String(retryAfterSeconds) },
	});
}

export async function clearGuestIdentityRestriction(
	db: D1Database,
	guestKeyHash: string,
	nowMs = Date.now(),
): Promise<void> {
	await db
		.prepare(
			`UPDATE guest_identity_registry
			 SET restricted_until = NULL, last_seen_at = ?
			 WHERE guest_key_hash = ?`,
		)
		.bind(new Date(nowMs).toISOString(), guestKeyHash)
		.run();
}
