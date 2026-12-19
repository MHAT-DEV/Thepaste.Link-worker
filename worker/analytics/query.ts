import {
	ANALYTICS_LIMITS,
	ANALYTICS_RETENTION,
	startOfBangkokDay,
	startOfBangkokMonth,
	startOfBangkokWeek,
	type AdminAnalyticsData,
	type AnalyticsBucket,
	type AnalyticsContentType,
	type AnalyticsItemReport,
	type AnalyticsPeriod,
	type AnalyticsReport,
	type AnalyticsTimePoint,
	type AnalyticsTopContent,
	type AnalyticsBioPerformance,
	type AnalyticsTotals,
	type AnalyticsWindow,
} from '../../src/shared/analytics';
import {
	getAnalyticsStorageSummary,
	utcDayKey,
	type AnalyticsOwnerScope,
} from './service';

const DAY_MS = 24 * 60 * 60 * 1000;

export type AnalyticsScope = AnalyticsOwnerScope & {
	/** Set only by the administrator platform report. */
	platform?: boolean;
};

interface Where {
	sql: string;
	binds: unknown[];
}

function scopeWhere(scope: AnalyticsScope): Where {
	if (scope.ownerUserId !== null) {
		return { sql: ' AND owner_user_id = ?', binds: [scope.ownerUserId] };
	}
	if (scope.guestKeyHash !== null) {
		return { sql: ' AND guest_key_hash = ?', binds: [scope.guestKeyHash] };
	}
	// Anonymous visitors and cookie-less requests match nothing. An empty
	// clause would mean "all rows" and leak every owner's data.
	if (scope.platform === true) return { sql: '', binds: [] };
	return { sql: ' AND 0 = 1', binds: [] };
}

function rangeWhere(window: AnalyticsWindow): Where {
	return {
		sql: ' AND created_at <= ? AND created_at >= ?',
		binds: [window.to, window.from],
	};
}

function combine(...clauses: Where[]): Where {
	return {
		sql: clauses.map((clause) => clause.sql).join(''),
		binds: clauses.flatMap((clause) => clause.binds),
	};
}

function rowsOf<T>(result: D1Result | undefined): T[] {
	return ((result?.results ?? []) as unknown) as T[];
}

function firstOf<T>(result: D1Result | undefined): T | undefined {
	return rowsOf<T>(result)[0];
}

function count(value: unknown): number {
	const parsed = typeof value === 'number' ? value : Number(value ?? 0);
	return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
}

function bucketsOf(result: D1Result | undefined, limit = Number.POSITIVE_INFINITY): AnalyticsBucket[] {
	return rowsOf<{ key: string | null; views: unknown }>(result)
		.map((row) => ({ key: row.key ?? 'unknown', views: count(row.views) }))
		.filter((row) => row.views > 0)
		.slice(0, limit);
}

function timeseriesOf(result: D1Result | undefined): AnalyticsTimePoint[] {
	return rowsOf<{ day: string; views: unknown; uniques: unknown }>(result)
		.map((row) => ({
			day: row.day,
			views: count(row.views),
			uniqueVisitors: count(row.uniques),
		}))
		.slice(0, ANALYTICS_LIMITS.timeseriesPoints);
}

function contentLabel(contentType: AnalyticsContentType, label: string | null): string {
	if (label && label.trim().length > 0) return label.trim();
	if (contentType === 'short_link') return 'Short link';
	if (contentType === 'paste') return 'Text share';
	return 'Bio page';
}

interface TopContentRow {
	content_type: AnalyticsContentType;
	content_id: string;
	views: unknown;
}

async function resolveTopContent(
	db: D1Database,
	rows: readonly TopContentRow[],
	publicOnly: boolean,
): Promise<AnalyticsTopContent[]> {
	if (rows.length === 0) return [];
	const idsByType: Record<AnalyticsContentType, string[]> = {
		short_link: [],
		paste: [],
		bio: [],
	};
	for (const row of rows) {
		if (row.content_id.length <= 128) idsByType[row.content_type].push(row.content_id);
	}
	const placeholders = (list: readonly string[]): string =>
		list.map(() => '?').join(', ');

	const statements: D1PreparedStatement[] = [];
	const order: AnalyticsContentType[] = [];
	if (idsByType.short_link.length > 0) {
		order.push('short_link');
		statements.push(
			db
				.prepare(
					`SELECT id, code AS label FROM short_links
					 WHERE id IN (${placeholders(idsByType.short_link)})
					 ${publicOnly ? "AND status = 'active' AND password_hash IS NULL" : ''}`,
				)
				.bind(...idsByType.short_link),
		);
	}
	if (idsByType.paste.length > 0) {
		order.push('paste');
		statements.push(
			db
				.prepare(
					`SELECT id, title AS label FROM pastes
					 WHERE id IN (${placeholders(idsByType.paste)})
					 ${publicOnly ? "AND visibility = 'public' AND password_hash IS NULL AND (expires_at IS NULL OR expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))" : ''}`,
				)
				.bind(...idsByType.paste),
		);
	}
	if (idsByType.bio.length > 0) {
		order.push('bio');
		const binds = [...idsByType.bio, ...idsByType.bio];
		statements.push(
			db
				.prepare(
					`SELECT id, '@' || username AS label FROM member_bio_pages
					 WHERE id IN (${placeholders(idsByType.bio)})
					 ${publicOnly ? 'AND is_published = 1 AND password_hash IS NULL' : ''}
					 UNION ALL
					 SELECT id, '@' || username AS label FROM guest_bio_pages
					 WHERE id IN (${placeholders(idsByType.bio)})
					 ${publicOnly ? 'AND is_published = 1 AND password_hash IS NULL' : ''}`,
				)
				.bind(...binds),
		);
	}

	const results =
		statements.length > 0 ? await db.batch(statements) : ([] as D1Result[]);
	const labels = new Map<string, string>();
	order.forEach((contentType, index) => {
		for (const row of rowsOf<{ id: string; label: string | null }>(results[index])) {
			labels.set(`${contentType}:${row.id}`, contentLabel(contentType, row.label));
		}
	});

	const resolved: AnalyticsTopContent[] = [];
	for (const row of rows) {
		const key = `${row.content_type}:${row.content_id}`;
		const label = labels.get(key);
		if (label === undefined) continue; // deleted or no longer public
		resolved.push({
			contentType: row.content_type,
			id: row.content_id,
			label,
			views: count(row.views),
		});
	}
	return resolved.slice(0, ANALYTICS_LIMITS.topContent);
}

interface BioPerformanceRow {
	content_id: string;
	views: unknown;
	clicks: unknown;
}

async function resolveBioPerformance(
	db: D1Database,
	rows: readonly BioPerformanceRow[],
	publicOnly: boolean,
): Promise<AnalyticsBioPerformance[]> {
	if (rows.length === 0) return [];
	const ids = rows.map((row) => row.content_id).filter((id) => id.length <= 128);
	if (ids.length === 0) return [];
	const placeholders = ids.map(() => '?').join(', ');
	const [member, guest] = await db.batch([
		db
			.prepare(
				`SELECT id, username, title FROM member_bio_pages
				 WHERE id IN (${placeholders})
				 ${publicOnly ? 'AND is_published = 1 AND password_hash IS NULL' : ''}`,
			)
			.bind(...ids),
		db
			.prepare(
				`SELECT id, username, title FROM guest_bio_pages
				 WHERE id IN (${placeholders})
				 ${publicOnly ? 'AND is_published = 1 AND password_hash IS NULL' : ''}`,
			)
			.bind(...ids),
	]);
	const pages = new Map<string, { username: string; title: string }>();
	for (const row of [
		...rowsOf<{ id: string; username: string; title: string }>(member),
		...rowsOf<{ id: string; username: string; title: string }>(guest),
	]) {
		pages.set(row.id, { username: row.username, title: row.title });
	}
	return rows
		.flatMap((row) => {
			const page = pages.get(row.content_id);
			if (!page) return [];
			return [
				{
					id: row.content_id,
					username: page.username,
					title: page.title,
					views: count(row.views),
					linkClicks: count(row.clicks),
				},
			];
		})
		.slice(0, ANALYTICS_LIMITS.topContent);
}

const TOTALS_SUM = `SUM(CASE WHEN event_type = 'view' THEN 1 ELSE 0 END) AS views,
	SUM(CASE WHEN event_type = 'bio_link_click' THEN 1 ELSE 0 END) AS clicks,
	COUNT(DISTINCT visitor_key) AS uniques`;

interface TotalsRow {
	content_type: AnalyticsContentType;
	views: unknown;
	clicks: unknown;
	uniques: unknown;
}

function sumTotals(
	rows: readonly TotalsRow[],
	overallUniques: number,
	windows: { today: number; week: number; month: number },
): AnalyticsTotals {
	const byType = (type: AnalyticsContentType): number =>
		count(rows.find((row) => row.content_type === type)?.views);
	const clicks = rows.reduce((total, row) => total + count(row.clicks), 0);
	return {
		views: rows.reduce((total, row) => total + count(row.views), 0),
		uniqueVisitors: overallUniques,
		shortLinkViews: byType('short_link'),
		pasteViews: byType('paste'),
		bioViews: byType('bio'),
		bioLinkClicks: clicks,
		viewsToday: windows.today,
		viewsThisWeek: windows.week,
		viewsThisMonth: windows.month,
	};
}

function rangeLabel(window: AnalyticsWindow): AnalyticsReport['range'] {
	return {
		from: window.from,
		to: window.to,
		fromDay: window.fromDay,
		toDay: window.toDay,
		timezone: window.timezone,
	};
}

/**
 * Builds the owner/admin overview. Every metric uses the same `window`
 * (already capped at the 24-hour cutoff); no caller can widen it.
 */
export async function queryAnalyticsReport(
	db: D1Database,
	scope: AnalyticsScope,
	window: AnalyticsWindow,
	options: { publicOnly?: boolean } = {},
): Promise<AnalyticsReport> {
	const where = combine(rangeWhere(window), scopeWhere(scope));
	const cutoffMs = Date.parse(window.cutoff);
	const todayStart = new Date(startOfBangkokDay(cutoffMs)).toISOString();
	const weekStart = new Date(startOfBangkokWeek(cutoffMs)).toISOString();
	const monthStart = new Date(startOfBangkokMonth(cutoffMs)).toISOString();

	const results = await db.batch([
		db
			.prepare(
				`SELECT content_type, ${TOTALS_SUM}
				 FROM analytics_events WHERE 1 = 1 ${where.sql}
				 GROUP BY content_type`,
			)
			.bind(...where.binds),
		db
			.prepare(
				`SELECT COUNT(DISTINCT visitor_key) AS uniques
				 FROM analytics_events WHERE 1 = 1 ${where.sql}`,
			)
			.bind(...where.binds),
		db
			.prepare(
				`SELECT date(created_at, '+7 hours') AS day,
					SUM(CASE WHEN event_type = 'view' THEN 1 ELSE 0 END) AS views,
					COUNT(DISTINCT visitor_key) AS uniques
				 FROM analytics_events WHERE 1 = 1 ${where.sql}
				 GROUP BY day ORDER BY day ASC`,
			)
			.bind(...where.binds),
		db
			.prepare(
				`SELECT device AS key, COUNT(*) AS views FROM analytics_events
				 WHERE event_type = 'view' ${where.sql}
				 GROUP BY device ORDER BY views DESC`,
			)
			.bind(...where.binds),
		db
			.prepare(
				`SELECT browser AS key, COUNT(*) AS views FROM analytics_events
				 WHERE event_type = 'view' ${where.sql}
				 GROUP BY browser ORDER BY views DESC`,
			)
			.bind(...where.binds),
		db
			.prepare(
				`SELECT os AS key, COUNT(*) AS views FROM analytics_events
				 WHERE event_type = 'view' ${where.sql}
				 GROUP BY os ORDER BY views DESC`,
			)
			.bind(...where.binds),
		db
			.prepare(
				`SELECT COALESCE(country, 'unknown') AS key, COUNT(*) AS views
				 FROM analytics_events WHERE event_type = 'view' ${where.sql}
				 GROUP BY key ORDER BY views DESC`,
			)
			.bind(...where.binds),
		db
			.prepare(
				`SELECT referrer AS key, COUNT(*) AS views FROM analytics_events
				 WHERE event_type = 'view' ${where.sql}
				 GROUP BY referrer ORDER BY views DESC`,
			)
			.bind(...where.binds),
		db
			.prepare(
				`SELECT
					SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS today,
					SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS week,
					SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS month
				 FROM analytics_events
				 WHERE event_type = 'view' ${where.sql}`,
			)
			.bind(todayStart, weekStart, monthStart, ...where.binds),
		db
			.prepare(
				`SELECT content_type, content_id, COUNT(*) AS views
				 FROM analytics_events WHERE event_type = 'view' ${where.sql}
				 GROUP BY content_type, content_id
				 ORDER BY views DESC, content_id ASC LIMIT ?`,
			)
			.bind(...where.binds, ANALYTICS_LIMITS.topContent),
		db
			.prepare(
				`SELECT content_id,
					SUM(CASE WHEN event_type = 'view' THEN 1 ELSE 0 END) AS views,
					SUM(CASE WHEN event_type = 'bio_link_click' THEN 1 ELSE 0 END) AS clicks
				 FROM analytics_events
				 WHERE content_type = 'bio' ${where.sql}
				 GROUP BY content_id ORDER BY views DESC, content_id ASC LIMIT ?`,
			)
			.bind(...where.binds, ANALYTICS_LIMITS.topContent),
		db
			.prepare(
				`SELECT MAX(created_at) AS latest FROM analytics_events
				 WHERE 1 = 1 ${where.sql}`,
			)
			.bind(...where.binds),
	]);

	const totalsRows = rowsOf<TotalsRow>(results[0]);
	const overallUniques = count(firstOf<{ uniques: unknown }>(results[1])?.uniques);
	const windowRow = firstOf<{ today: unknown; week: unknown; month: unknown }>(results[8]);
	const topRows = rowsOf<TopContentRow>(results[9]);
	const bioRows = rowsOf<BioPerformanceRow>(results[10]);

	const [topContent, bioPerformance] = await Promise.all([
		resolveTopContent(db, topRows, options.publicOnly === true),
		resolveBioPerformance(db, bioRows, options.publicOnly === true),
	]);

	return {
		generatedAt: new Date().toISOString(),
		cutoff: window.cutoff,
		latestEventAt: firstOf<{ latest: string | null }>(results[11])?.latest ?? null,
		period: window.period,
		range: rangeLabel(window),
		delayHours: 24,
		totals: sumTotals(totalsRows, overallUniques, {
			today: count(windowRow?.today),
			week: count(windowRow?.week),
			month: count(windowRow?.month),
		}),
		timeseries: timeseriesOf(results[2]),
		byContentType: totalsRows
			.map((row) => ({ key: row.content_type, views: count(row.views) }))
			.filter((bucket) => bucket.views > 0),
		devices: bucketsOf(results[3], ANALYTICS_LIMITS.devices),
		browsers: bucketsOf(results[4], ANALYTICS_LIMITS.browsers),
		operatingSystems: bucketsOf(results[5], ANALYTICS_LIMITS.operatingSystems),
		countries: bucketsOf(results[6], ANALYTICS_LIMITS.countries),
		referrers: bucketsOf(results[7], ANALYTICS_LIMITS.referrers),
		topContent,
		bioPerformance,
	};
}

export interface AnalyticsItemTarget {
	contentType: AnalyticsContentType;
	id: string;
	label: string;
}

/** Per-item report. Ownership/authorization is enforced by the route before this call. */
export async function queryAnalyticsItem(
	db: D1Database,
	target: AnalyticsItemTarget,
	window: AnalyticsWindow,
): Promise<AnalyticsItemReport> {
	const where = combine(
		rangeWhere(window),
		{ sql: ' AND content_type = ? AND content_id = ?', binds: [target.contentType, target.id] },
	);

	const results = await db.batch([
		db
			.prepare(
				`SELECT ${TOTALS_SUM} FROM analytics_events WHERE 1 = 1 ${where.sql}`,
			)
			.bind(...where.binds),
		db
			.prepare(
				`SELECT date(created_at, '+7 hours') AS day,
					SUM(CASE WHEN event_type = 'view' THEN 1 ELSE 0 END) AS views,
					COUNT(DISTINCT visitor_key) AS uniques
				 FROM analytics_events WHERE 1 = 1 ${where.sql}
				 GROUP BY day ORDER BY day ASC`,
			)
			.bind(...where.binds),
		db
			.prepare(
				`SELECT device AS key, COUNT(*) AS views FROM analytics_events
				 WHERE event_type = 'view' ${where.sql}
				 GROUP BY device ORDER BY views DESC`,
			)
			.bind(...where.binds),
		db
			.prepare(
				`SELECT browser AS key, COUNT(*) AS views FROM analytics_events
				 WHERE event_type = 'view' ${where.sql}
				 GROUP BY browser ORDER BY views DESC`,
			)
			.bind(...where.binds),
		db
			.prepare(
				`SELECT os AS key, COUNT(*) AS views FROM analytics_events
				 WHERE event_type = 'view' ${where.sql}
				 GROUP BY os ORDER BY views DESC`,
			)
			.bind(...where.binds),
		db
			.prepare(
				`SELECT COALESCE(country, 'unknown') AS key, COUNT(*) AS views
				 FROM analytics_events WHERE event_type = 'view' ${where.sql}
				 GROUP BY key ORDER BY views DESC`,
			)
			.bind(...where.binds),
		db
			.prepare(
				`SELECT referrer AS key, COUNT(*) AS views FROM analytics_events
				 WHERE event_type = 'view' ${where.sql}
				 GROUP BY referrer ORDER BY views DESC`,
			)
			.bind(...where.binds),
		db
			.prepare(
				`SELECT bio_link_id, COUNT(*) AS clicks FROM analytics_events
				 WHERE event_type = 'bio_link_click' ${where.sql}
				 GROUP BY bio_link_id ORDER BY clicks DESC LIMIT 50`,
			)
			.bind(...where.binds),
		db
			.prepare(
				`SELECT MAX(created_at) AS latest FROM analytics_events WHERE 1 = 1 ${where.sql}`,
			)
			.bind(...where.binds),
	]);

	const totalsRow = firstOf<{ views: unknown; clicks: unknown; uniques: unknown }>(results[0]);
	const linkClicks = rowsOf<{ bio_link_id: string | null; clicks: unknown }>(results[7]);
	let bioLinks: AnalyticsItemReport['bioLinks'] = [];
	if (target.contentType === 'bio' && linkClicks.length > 0) {
		const ids = linkClicks
			.map((row) => row.bio_link_id)
			.filter((id): id is string => typeof id === 'string' && id.length <= 128);
		if (ids.length > 0) {
			const placeholders = ids.map(() => '?').join(', ');
			const [member, guest] = await db.batch([
				db.prepare(`SELECT id, title FROM member_bio_links WHERE id IN (${placeholders})`).bind(...ids),
				db.prepare(`SELECT id, title FROM guest_bio_links WHERE id IN (${placeholders})`).bind(...ids),
			]);
			const titles = new Map<string, string>();
			for (const row of [
				...rowsOf<{ id: string; title: string }>(member),
				...rowsOf<{ id: string; title: string }>(guest),
			]) {
				titles.set(row.id, row.title);
			}
			bioLinks = linkClicks.flatMap((row) => {
				if (!row.bio_link_id) return [];
				const title = titles.get(row.bio_link_id);
				if (title === undefined) return [];
				return [{ id: row.bio_link_id, title, clicks: count(row.clicks) }];
			});
		}
	}

	return {
		generatedAt: new Date().toISOString(),
		cutoff: window.cutoff,
		latestEventAt: firstOf<{ latest: string | null }>(results[8])?.latest ?? null,
		period: window.period,
		range: rangeLabel(window),
		delayHours: 24,
		contentType: target.contentType,
		id: target.id,
		label: target.label,
		totals: {
			views: count(totalsRow?.views),
			uniqueVisitors: count(totalsRow?.uniques),
			bioLinkClicks: count(totalsRow?.clicks),
		},
		timeseries: timeseriesOf(results[1]),
		devices: bucketsOf(results[2], ANALYTICS_LIMITS.devices),
		browsers: bucketsOf(results[3], ANALYTICS_LIMITS.browsers),
		operatingSystems: bucketsOf(results[4], ANALYTICS_LIMITS.operatingSystems),
		countries: bucketsOf(results[5], ANALYTICS_LIMITS.countries),
		referrers: bucketsOf(results[6], ANALYTICS_LIMITS.referrers),
		bioLinks,
	};
}

/** Platform-wide administrator report, including storage and rejection counters. */
export async function queryAdminAnalytics(
	db: D1Database,
	window: AnalyticsWindow,
): Promise<AdminAnalyticsData> {
	const report = await queryAnalyticsReport(
		db,
		{ ownerUserId: null, guestKeyHash: null, platform: true },
		window,
		{ publicOnly: true },
	);
	const [storage, rejections] = await Promise.all([
		getAnalyticsStorageSummary(db),
		db
			.prepare(
				`SELECT reason AS key, SUM(rejected_count) AS views
				 FROM analytics_rejections
				 WHERE day_key >= ? AND day_key <= ?
				 GROUP BY reason ORDER BY views DESC`,
			)
			.bind(utcDayKey(Date.parse(window.from)), utcDayKey(Date.parse(window.cutoff)))
			.all<{ key: string; views: unknown }>(),
	]);
	const rejectionsByReason = bucketsOf(rejections);
	return {
		...report,
		storage: {
			...storage,
			// Never reveal that events exist inside the excluded 24 hours.
			newestEventAt:
				storage.newestEventAt !== null && storage.newestEventAt <= window.cutoff
					? storage.newestEventAt
					: null,
			rawRetentionDays: ANALYTICS_RETENTION.rawEventDays,
			dailyRetentionDays: ANALYTICS_RETENTION.dailyAggregateDays,
		},
		processing: {
			acceptedEvents:
				report.totals.views + report.totals.bioLinkClicks,
			rejectedEvents: rejectionsByReason.reduce((total, row) => total + row.views, 0),
			rejectionsByReason,
		},
	};
}

/** Days used by tests and documentation to describe the default windows. */
export function analyticsWindowDays(window: AnalyticsWindow): number {
	return Math.max(
		0,
		Math.round((Date.parse(window.to) - Date.parse(window.from)) / DAY_MS),
	);
}

export type { AnalyticsPeriod };
