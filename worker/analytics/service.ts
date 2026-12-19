import {
	ANALYTICS_CONTENT_TYPES,
	ANALYTICS_DELAY_MS,
	ANALYTICS_RETENTION,
	ANALYTICS_LIMITS,
	type AnalyticsContentType,
} from '../../src/shared/analytics';
import { GUEST_COOKIE_NAME, isGuestToken } from '../../src/shared/links';
import { abuseHmacSecret } from '../abuse/signals';
import { readCookie } from '../auth/cookies';
import { getClientAddress } from '../auth/rateLimit';
import { hmacSha256Hex } from '../auth/tokens';
import {
	classifyAnalyticsRequest,
	countryFromRequest,
	normalizeReferrer,
	type AnalyticsRejectionReason,
} from './userAgent';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface AnalyticsEventInput {
	eventType: 'view' | 'bio_link_click';
	contentType: AnalyticsContentType;
	contentId: string;
	bioLinkId?: string | null;
	ownerUserId: string | null;
	guestKeyHash: string | null;
	nowMs?: number;
}

export interface AnalyticsOwnerScope {
	ownerUserId: string | null;
	guestKeyHash: string | null;
}

export function utcDayKey(instantMs: number): string {
	return new Date(instantMs).toISOString().slice(0, 10);
}

/**
 * Daily-rotating visitor pseudonym. The raw seed (guest cookie or IP+UA) is
 * used in memory only; the stored value is a keyed HMAC that changes every
 * UTC day and cannot be reversed or linked across days.
 */
export async function deriveVisitorKey(
	secret: string,
	request: Request,
	dayKey: string,
): Promise<string> {
	const guestToken = readCookie(request, GUEST_COOKIE_NAME);
	const seed =
		guestToken !== null && isGuestToken(guestToken)
			? `guest:${guestToken}`
			: `network:${getClientAddress(request)}|ua:${request.headers.get('user-agent') ?? ''}`;
	return hmacSha256Hex(secret, `analytics:v1:${dayKey}:${seed}`);
}

async function recordRejection(
	db: D1Database,
	reason: AnalyticsRejectionReason,
	nowMs: number,
): Promise<void> {
	const dayKey = utcDayKey(nowMs);
	await db
		.prepare(
			`INSERT INTO analytics_rejections (day_key, reason, rejected_count, updated_at)
			 VALUES (?, ?, 1, ?)
			 ON CONFLICT(day_key, reason) DO UPDATE SET
				rejected_count = analytics_rejections.rejected_count + 1,
				updated_at = excluded.updated_at`,
		)
		.bind(dayKey, reason, new Date(nowMs).toISOString())
		.run();
}

function hasOwnerScope(input: AnalyticsEventInput): boolean {
	return (
		(input.ownerUserId !== null && input.guestKeyHash === null) ||
		(input.ownerUserId === null && input.guestKeyHash !== null)
	);
}

/**
 * Records one aggregate event. Never throws: analytics failures are logged and
 * ignored so redirects, page views, and link clicks keep working.
 */
export async function recordAnalyticsEvent(
	db: D1Database,
	env: Env,
	request: Request,
	input: AnalyticsEventInput,
): Promise<boolean> {
	const nowMs = input.nowMs ?? Date.now();
	try {
		if (
			!hasOwnerScope(input) ||
			input.contentId.length === 0 ||
			input.contentId.length > 128 ||
			!(ANALYTICS_CONTENT_TYPES as readonly string[]).includes(input.contentType)
		) {
			return false;
		}
		const classification = classifyAnalyticsRequest(request);
		if (!classification.eligible) {
			if (input.eventType === 'bio_link_click' && classification.reason) {
				await recordRejection(db, classification.reason, nowMs);
			}
			return false;
		}

		const dayKey = utcDayKey(nowMs);
		const visitorKey = await deriveVisitorKey(abuseHmacSecret(env), request, dayKey);
		await db
			.prepare(
				`INSERT INTO analytics_events (
					event_type, content_type, content_id, bio_link_id,
					owner_user_id, guest_key_hash, visitor_key, day_key,
					country, device, browser, os, referrer, created_at
				 ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			)
			.bind(
				input.eventType,
				input.contentType,
				input.contentId,
				input.bioLinkId ?? null,
				input.ownerUserId,
				input.guestKeyHash,
				visitorKey,
				dayKey,
				countryFromRequest(request),
				classification.device,
				classification.browser,
				classification.os,
				normalizeReferrer(request.headers.get('referer'), new URL(request.url).origin),
				new Date(nowMs).toISOString(),
			)
			.run();
		return true;
	} catch (error) {
		console.error(
			JSON.stringify({
				level: 'error',
				message: 'Failed to record analytics event',
				eventType: input.eventType,
				contentType: input.contentType,
				error: error instanceof Error ? error.message : String(error),
			}),
		);
		return false;
	}
}

export interface AnalyticsMaintenanceOptions {
	rawRetentionDays?: number;
	dailyRetentionDays?: number;
	rejectionDays?: number;
}

export interface AnalyticsMaintenanceResult {
	rolledUpRows: number;
	deletedRawEvents: number;
	deletedDailyRows: number;
	deletedRejectionRows: number;
}

/**
 * Lazy retention pass. Rolls raw events older than the raw retention window
 * into daily aggregates, then prunes them. Runs opportunistically from the
 * administrator analytics endpoint because the deployment has no Cron Trigger.
 * Every statement is idempotent and the batch is atomic.
 */
export async function runAnalyticsMaintenance(
	db: D1Database,
	nowMs = Date.now(),
	options: AnalyticsMaintenanceOptions = {},
): Promise<AnalyticsMaintenanceResult> {
	const rawDays = options.rawRetentionDays ?? ANALYTICS_RETENTION.rawEventDays;
	const dailyDays = options.dailyRetentionDays ?? ANALYTICS_RETENTION.dailyAggregateDays;
	const rejectionDays = options.rejectionDays ?? ANALYTICS_RETENTION.rejectionDays;
	const rawCutoff = new Date(nowMs - rawDays * DAY_MS).toISOString();
	const dailyCutoffDay = utcDayKey(nowMs - dailyDays * DAY_MS);
	const rejectionCutoffDay = utcDayKey(nowMs - rejectionDays * DAY_MS);
	const nowIso = new Date(nowMs).toISOString();

	const results = await db.batch([
		db
			.prepare(
				`INSERT INTO analytics_daily (
					day_key, content_type, content_id, views, unique_visitors,
					bio_link_clicks, updated_at
				 )
				 SELECT day_key, content_type, content_id,
					SUM(CASE WHEN event_type = 'view' THEN 1 ELSE 0 END),
					COUNT(DISTINCT visitor_key),
					SUM(CASE WHEN event_type = 'bio_link_click' THEN 1 ELSE 0 END),
					?
				 FROM analytics_events
				 WHERE created_at < ?
				 GROUP BY day_key, content_type, content_id
				 ON CONFLICT(day_key, content_type, content_id) DO UPDATE SET
					views = MAX(analytics_daily.views, excluded.views),
					unique_visitors = MAX(analytics_daily.unique_visitors, excluded.unique_visitors),
					bio_link_clicks = MAX(analytics_daily.bio_link_clicks, excluded.bio_link_clicks),
					updated_at = excluded.updated_at`,
			)
			.bind(nowIso, rawCutoff),
		db.prepare('DELETE FROM analytics_events WHERE created_at < ?').bind(rawCutoff),
		db.prepare('DELETE FROM analytics_daily WHERE day_key < ?').bind(dailyCutoffDay),
		db.prepare('DELETE FROM analytics_rejections WHERE day_key < ?').bind(rejectionCutoffDay),
	]);

	return {
		rolledUpRows: results[0]?.meta.changes ?? 0,
		deletedRawEvents: results[1]?.meta.changes ?? 0,
		deletedDailyRows: results[2]?.meta.changes ?? 0,
		deletedRejectionRows: results[3]?.meta.changes ?? 0,
	};
}

const MAINTENANCE_KEY = 'analytics_maintenance_at';

/**
 * Runs maintenance at most once per day across the deployment. The marker is
 * a single `app_meta` row; concurrent requests may both run the idempotent
 * batch, which is safe. Returns null when the pass is not due or fails.
 */
export async function runAnalyticsMaintenanceIfDue(
	db: D1Database,
	nowMs = Date.now(),
	options: AnalyticsMaintenanceOptions = {},
): Promise<AnalyticsMaintenanceResult | null> {
	try {
		const row = await db
			.prepare('SELECT value FROM app_meta WHERE key = ? LIMIT 1')
			.bind(MAINTENANCE_KEY)
			.first<{ value: string }>();
		const lastRunMs = row ? Date.parse(row.value) : Number.NaN;
		if (Number.isFinite(lastRunMs) && nowMs - lastRunMs < DAY_MS) return null;

		const result = await runAnalyticsMaintenance(db, nowMs, options);
		const nowIso = new Date(nowMs).toISOString();
		await db
			.prepare(
				`INSERT INTO app_meta (key, value, updated_at) VALUES (?, ?, ?)
				 ON CONFLICT(key) DO UPDATE SET
					value = excluded.value,
					updated_at = excluded.updated_at`,
			)
			.bind(MAINTENANCE_KEY, nowIso, nowIso)
			.run();
		return result;
	} catch (error) {
		console.error(
			JSON.stringify({
				level: 'error',
				message: 'Analytics maintenance check failed',
				error: error instanceof Error ? error.message : String(error),
			}),
		);
		return null;
	}
}

export interface AnalyticsStorageSummary {	rawEvents: number;
	dailyRows: number;
	rejectionRows: number;
	estimatedBytes: number;
	oldestEventAt: string | null;
	newestEventAt: string | null;
}

export async function getAnalyticsStorageSummary(
	db: D1Database,
): Promise<AnalyticsStorageSummary> {
	const [raw, daily, rejections, bounds] = await db.batch([
		db.prepare('SELECT COUNT(*) AS count FROM analytics_events'),
		db.prepare('SELECT COUNT(*) AS count FROM analytics_daily'),
		db.prepare('SELECT COUNT(*) AS count FROM analytics_rejections'),
		db.prepare(
			'SELECT MIN(created_at) AS oldest, MAX(created_at) AS newest FROM analytics_events',
		),
	]);
	const rawEvents = Number((raw.results?.[0] as { count?: number } | undefined)?.count ?? 0);
	const dailyRows = Number((daily.results?.[0] as { count?: number } | undefined)?.count ?? 0);
	const rejectionRows = Number(
		(rejections.results?.[0] as { count?: number } | undefined)?.count ?? 0,
	);
	const boundRow = bounds.results?.[0] as { oldest?: string | null; newest?: string | null } | undefined;
	return {
		rawEvents,
		dailyRows,
		rejectionRows,
		estimatedBytes:
			rawEvents * ANALYTICS_LIMITS.estimatedRawEventBytes +
			dailyRows * ANALYTICS_LIMITS.estimatedDailyRowBytes,
		oldestEventAt: boundRow?.oldest ?? null,
		newestEventAt: boundRow?.newest ?? null,
	};
}

/** True when an instant is inside the excluded most-recent 24 hours. */
export function isWithinAnalyticsDelay(instantMs: number, nowMs = Date.now()): boolean {
	return instantMs > nowMs - ANALYTICS_DELAY_MS;
}
