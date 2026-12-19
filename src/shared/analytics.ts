/**
 * Shared analytics contract for the first-party, delayed statistics system.
 *
 * Rules encoded here are used by both the Worker and the browser client:
 * * Every user-facing query is capped at `now - 24 hours`. The cutoff is
 *   inclusive (`event_timestamp <= cutoff`) and is always computed on the
 *   server. Clients can only choose a reporting period or a custom range,
 *   never the cutoff itself.
 * * Event timestamps are stored in UTC. Reporting periods and date labels are
 *   presented in Asia/Bangkok (UTC+7, no daylight saving).
 * * Unique visitors are approximate: one HMAC visitor key per visitor per UTC
 *   day. A visitor active on several days can be counted once per day.
 */

import type { ValidationIssue } from './api';

export const ANALYTICS_DELAY_HOURS = 24;
export const ANALYTICS_DELAY_MS = ANALYTICS_DELAY_HOURS * 60 * 60 * 1000;
export const ANALYTICS_TIMEZONE = 'Asia/Bangkok';
export const ANALYTICS_TIMEZONE_OFFSET_MINUTES = 7 * 60;
const TIMEZONE_OFFSET_MS = ANALYTICS_TIMEZONE_OFFSET_MINUTES * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const ANALYTICS_PERIODS = ['7d', '30d', '90d', 'custom'] as const;
export type AnalyticsPeriod = (typeof ANALYTICS_PERIODS)[number];

export const ANALYTICS_PERIOD_DAYS = {
	'7d': 7,
	'30d': 30,
	'90d': 90,
} as const;

/** Custom ranges are bounded so a single query can never scan unbounded history. */
export const ANALYTICS_MAX_RANGE_DAYS = 90;

export const ANALYTICS_CONTENT_TYPES = ['short_link', 'paste', 'bio'] as const;
export type AnalyticsContentType = (typeof ANALYTICS_CONTENT_TYPES)[number];

export const ANALYTICS_DEVICE_BUCKETS = ['desktop', 'mobile', 'tablet', 'other'] as const;
export type AnalyticsDeviceBucket = (typeof ANALYTICS_DEVICE_BUCKETS)[number];

export const ANALYTICS_BROWSER_BUCKETS = ['chrome', 'safari', 'firefox', 'edge', 'other'] as const;
export type AnalyticsBrowserBucket = (typeof ANALYTICS_BROWSER_BUCKETS)[number];

export const ANALYTICS_OS_BUCKETS = ['windows', 'macos', 'ios', 'android', 'linux', 'other'] as const;
export type AnalyticsOsBucket = (typeof ANALYTICS_OS_BUCKETS)[number];

/** Retention is a policy constant; operators can change it in one place. */
export const ANALYTICS_RETENTION = {
	/** Raw events used by every dashboard report (90-day window + 24-hour delay + margin). */
	rawEventDays: 92,
	/** Daily aggregates kept after raw events are pruned. */
	dailyAggregateDays: 730,
	/** Coarse rejection counters. */
	rejectionDays: 180,
} as const;

export const ANALYTICS_LIMITS = {
	topContent: 10,
	referrers: 10,
	countries: 10,
	browsers: 6,
	operatingSystems: 6,
	devices: 4,
	timeseriesPoints: ANALYTICS_MAX_RANGE_DAYS + 1,
	/** Estimated bytes per raw event row for the admin storage estimate. */
	estimatedRawEventBytes: 320,
	estimatedDailyRowBytes: 160,
} as const;

/** Fixed-window limits for the only client-triggerable collection endpoint. */
export const ANALYTICS_RATE_LIMITS = {
	bioLinkClick: { limit: 120, windowSeconds: 60 },
} as const;

export interface AnalyticsWindow {
	period: AnalyticsPeriod;
	/** Inclusive upper bound: the newest timestamp a report may include. */
	cutoff: string;
	/** Inclusive lower bound. */
	from: string;
	/** Always equal to `cutoff`. */
	to: string;
	timezone: typeof ANALYTICS_TIMEZONE;
	/** Bangkok calendar labels for display. */
	fromDay: string;
	toDay: string;
	/** True when the requested range lies entirely inside the excluded 24 hours. */
	empty: boolean;
}

export type AnalyticsWindowFailureCode =
	| 'INVALID_PERIOD'
	| 'INVALID_DATE_RANGE'
	| 'RANGE_TOO_LONG';

export type AnalyticsWindowResult =
	| { ok: true; window: AnalyticsWindow }
	| { ok: false; code: AnalyticsWindowFailureCode; params?: Record<string, string | number> };

export interface AnalyticsWindowInput {
	period?: string | null;
	from?: string | null;
	to?: string | null;
}

interface BangkokParts {
	year: number;
	month: number; // 1-12
	day: number;
	weekday: number; // 0 = Sunday
}

function bangkokParts(instantMs: number): BangkokParts {
	const shifted = new Date(instantMs + TIMEZONE_OFFSET_MS);
	return {
		year: shifted.getUTCFullYear(),
		month: shifted.getUTCMonth() + 1,
		day: shifted.getUTCDate(),
		weekday: shifted.getUTCDay(),
	};
}

function pad2(value: number): string {
	return value < 10 ? `0${value}` : String(value);
}

/** Asia/Bangkok calendar day (`YYYY-MM-DD`) for an instant. */
export function bangkokDayKey(instantMs: number): string {
	const parts = bangkokParts(instantMs);
	return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`;
}

/** UTC instant of Bangkok midnight for the day containing `instantMs`. */
export function startOfBangkokDay(instantMs: number): number {
	const parts = bangkokParts(instantMs);
	return Date.UTC(parts.year, parts.month - 1, parts.day) - TIMEZONE_OFFSET_MS;
}

/** Monday-based week start in Bangkok. */
export function startOfBangkokWeek(instantMs: number): number {
	const dayStart = startOfBangkokDay(instantMs);
	const weekday = bangkokParts(instantMs).weekday;
	const sinceMonday = (weekday + 6) % 7;
	return dayStart - sinceMonday * DAY_MS;
}

export function startOfBangkokMonth(instantMs: number): number {
	const parts = bangkokParts(instantMs);
	return Date.UTC(parts.year, parts.month - 1, 1) - TIMEZONE_OFFSET_MS;
}

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Parses a Bangkok calendar date into the UTC instant of its midnight. */
export function parseBangkokDateStart(value: string): number | null {
	const match = DATE_ONLY.exec(value.trim());
	if (!match) return null;
	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	if (month < 1 || month > 12 || day < 1 || day > 31) return null;
	const utcMidnight = Date.UTC(year, month - 1, day);
	const check = new Date(utcMidnight);
	if (
		check.getUTCFullYear() !== year ||
		check.getUTCMonth() !== month - 1 ||
		check.getUTCDate() !== day
	) {
		return null;
	}
	return utcMidnight - TIMEZONE_OFFSET_MS;
}

/**
 * Resolves a reporting window. The returned `to`/`cutoff` can never exceed
 * `nowMs - 24h`, whatever the client sent.
 */
export function resolveAnalyticsWindow(
	input: AnalyticsWindowInput,
	nowMs = Date.now(),
): AnalyticsWindowResult {
	const cutoffMs = nowMs - ANALYTICS_DELAY_MS;
	const cutoff = new Date(cutoffMs).toISOString();
	const rawPeriod = (input.period ?? '30d').trim();
	const period = (ANALYTICS_PERIODS as readonly string[]).includes(rawPeriod)
		? (rawPeriod as AnalyticsPeriod)
		: null;
	if (!period) return { ok: false, code: 'INVALID_PERIOD' };

	if (period !== 'custom') {
		const fromMs = cutoffMs - ANALYTICS_PERIOD_DAYS[period] * DAY_MS;
		return {
			ok: true,
			window: {
				period,
				cutoff,
				from: new Date(fromMs).toISOString(),
				to: cutoff,
				timezone: ANALYTICS_TIMEZONE,
				fromDay: bangkokDayKey(fromMs),
				toDay: bangkokDayKey(cutoffMs),
				empty: false,
			},
		};
	}

	const fromDay = (input.from ?? '').trim();
	const toDay = (input.to ?? '').trim();
	const fromStart = parseBangkokDateStart(fromDay);
	const toStart = parseBangkokDateStart(toDay);
	if (fromStart === null || toStart === null || fromStart > toStart) {
		return { ok: false, code: 'INVALID_DATE_RANGE' };
	}
	const toEndExclusive = toStart + DAY_MS;
	if (toEndExclusive - fromStart > ANALYTICS_MAX_RANGE_DAYS * DAY_MS) {
		return {
			ok: false,
			code: 'RANGE_TOO_LONG',
			params: { maxDays: ANALYTICS_MAX_RANGE_DAYS },
		};
	}
	const effectiveToMs = Math.min(toEndExclusive - 1, cutoffMs);
	return {
		ok: true,
		window: {
			period,
			cutoff,
			from: new Date(fromStart).toISOString(),
			to: cutoff,
			timezone: ANALYTICS_TIMEZONE,
			fromDay,
			toDay,
			empty: fromStart > effectiveToMs,
		},
	};
}

/** Maps a window failure to the shared validation-issue shape. */
export function analyticsWindowIssues(
	result: Extract<AnalyticsWindowResult, { ok: false }>,
): ValidationIssue[] {
	if (result.code === 'INVALID_PERIOD') {
		return [{ path: 'period', code: 'UNSUPPORTED_PERIOD' }];
	}
	if (result.code === 'RANGE_TOO_LONG') {
		return [{ path: 'to', code: 'TOO_LONG', params: result.params }];
	}
	return [{ path: 'from', code: 'INVALID_DATE_RANGE' }];
}

// ---------------------------------------------------------------------------
// Report data shapes
// ---------------------------------------------------------------------------

export interface AnalyticsTotals {
	views: number;
	uniqueVisitors: number;
	shortLinkViews: number;
	pasteViews: number;
	bioViews: number;
	bioLinkClicks: number;
	viewsToday: number;
	viewsThisWeek: number;
	viewsThisMonth: number;
}

export interface AnalyticsTimePoint {
	/** Asia/Bangkok calendar day. */
	day: string;
	views: number;
	uniqueVisitors: number;
}

export interface AnalyticsBucket {
	key: string;
	views: number;
}

export interface AnalyticsTopContent {
	contentType: AnalyticsContentType;
	id: string;
	label: string;
	views: number;
}

export interface AnalyticsBioPerformance {
	id: string;
	username: string;
	title: string;
	views: number;
	linkClicks: number;
}

export interface AnalyticsRangeLabel {
	from: string;
	to: string;
	fromDay: string;
	toDay: string;
	timezone: typeof ANALYTICS_TIMEZONE;
}

export interface AnalyticsReport {
	generatedAt: string;
	/** Newest timestamp any metric in this report may include. */
	cutoff: string;
	/** Newest eligible stored event in range, or null when there is none. */
	latestEventAt: string | null;
	period: AnalyticsPeriod;
	range: AnalyticsRangeLabel;
	delayHours: typeof ANALYTICS_DELAY_HOURS;
	totals: AnalyticsTotals;
	timeseries: AnalyticsTimePoint[];
	byContentType: AnalyticsBucket[];
	devices: AnalyticsBucket[];
	browsers: AnalyticsBucket[];
	operatingSystems: AnalyticsBucket[];
	countries: AnalyticsBucket[];
	referrers: AnalyticsBucket[];
	topContent: AnalyticsTopContent[];
	bioPerformance: AnalyticsBioPerformance[];
}

export interface AnalyticsItemReport {
	generatedAt: string;
	cutoff: string;
	latestEventAt: string | null;
	period: AnalyticsPeriod;
	range: AnalyticsRangeLabel;
	delayHours: typeof ANALYTICS_DELAY_HOURS;
	contentType: AnalyticsContentType;
	id: string;
	label: string;
	totals: {
		views: number;
		uniqueVisitors: number;
		bioLinkClicks: number;
	};
	timeseries: AnalyticsTimePoint[];
	devices: AnalyticsBucket[];
	browsers: AnalyticsBucket[];
	operatingSystems: AnalyticsBucket[];
	countries: AnalyticsBucket[];
	referrers: AnalyticsBucket[];
	bioLinks: { id: string; title: string; clicks: number }[];
}

export interface AdminAnalyticsData extends AnalyticsReport {
	storage: {
		rawEvents: number;
		dailyRows: number;
		rejectionRows: number;
		estimatedBytes: number;
		oldestEventAt: string | null;
		newestEventAt: string | null;
		rawRetentionDays: number;
		dailyRetentionDays: number;
	};
	processing: {
		acceptedEvents: number;
		rejectedEvents: number;
		rejectionsByReason: AnalyticsBucket[];
	};
}

// ---------------------------------------------------------------------------
// Runtime validators (browser client)
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCount(value: unknown): value is number {
	return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isString(value: unknown): value is string {
	return typeof value === 'string';
}

function isTimePoint(value: unknown): value is AnalyticsTimePoint {
	return (
		isRecord(value) &&
		isString(value.day) &&
		isCount(value.views) &&
		isCount(value.uniqueVisitors)
	);
}

function isBucket(value: unknown): value is AnalyticsBucket {
	return isRecord(value) && isString(value.key) && isCount(value.views);
}

function isBucketList(value: unknown): value is AnalyticsBucket[] {
	return Array.isArray(value) && value.every(isBucket);
}

function isContentType(value: unknown): value is AnalyticsContentType {
	return (
		typeof value === 'string' &&
		(ANALYTICS_CONTENT_TYPES as readonly string[]).includes(value)
	);
}

function isPeriod(value: unknown): value is AnalyticsPeriod {
	return typeof value === 'string' && (ANALYTICS_PERIODS as readonly string[]).includes(value);
}

function isRange(value: unknown): value is AnalyticsRangeLabel {
	return (
		isRecord(value) &&
		isString(value.from) &&
		isString(value.to) &&
		isString(value.fromDay) &&
		isString(value.toDay) &&
		value.timezone === ANALYTICS_TIMEZONE
	);
}

function isTotals(value: unknown): value is AnalyticsTotals {
	if (!isRecord(value)) return false;
	return (
		isCount(value.views) &&
		isCount(value.uniqueVisitors) &&
		isCount(value.shortLinkViews) &&
		isCount(value.pasteViews) &&
		isCount(value.bioViews) &&
		isCount(value.bioLinkClicks) &&
		isCount(value.viewsToday) &&
		isCount(value.viewsThisWeek) &&
		isCount(value.viewsThisMonth)
	);
}

function isTopContent(value: unknown): value is AnalyticsTopContent {
	return (
		isRecord(value) &&
		isContentType(value.contentType) &&
		isString(value.id) &&
		isString(value.label) &&
		isCount(value.views)
	);
}

function isBioPerformance(value: unknown): value is AnalyticsBioPerformance {
	return (
		isRecord(value) &&
		isString(value.id) &&
		isString(value.username) &&
		isString(value.title) &&
		isCount(value.views) &&
		isCount(value.linkClicks)
	);
}

function isReportEnvelope(value: Record<string, unknown>): boolean {
	return (
		isString(value.generatedAt) &&
		isString(value.cutoff) &&
		(value.latestEventAt === null || isString(value.latestEventAt)) &&
		isPeriod(value.period) &&
		isRange(value.range) &&
		value.delayHours === ANALYTICS_DELAY_HOURS
	);
}

export function isAnalyticsReport(value: unknown): value is AnalyticsReport {
	if (!isRecord(value) || !isReportEnvelope(value)) return false;
	return (
		isTotals(value.totals) &&
		Array.isArray(value.timeseries) &&
		value.timeseries.every(isTimePoint) &&
		isBucketList(value.byContentType) &&
		isBucketList(value.devices) &&
		isBucketList(value.browsers) &&
		isBucketList(value.operatingSystems) &&
		isBucketList(value.countries) &&
		isBucketList(value.referrers) &&
		Array.isArray(value.topContent) &&
		value.topContent.every(isTopContent) &&
		Array.isArray(value.bioPerformance) &&
		value.bioPerformance.every(isBioPerformance)
	);
}

export function isAnalyticsItemReport(value: unknown): value is AnalyticsItemReport {
	if (!isRecord(value) || !isReportEnvelope(value)) return false;
	if (!isContentType(value.contentType) || !isString(value.id) || !isString(value.label)) {
		return false;
	}
	if (!isRecord(value.totals)) return false;
	return (
		isCount(value.totals.views) &&
		isCount(value.totals.uniqueVisitors) &&
		isCount(value.totals.bioLinkClicks) &&
		Array.isArray(value.timeseries) &&
		value.timeseries.every(isTimePoint) &&
		isBucketList(value.devices) &&
		isBucketList(value.browsers) &&
		isBucketList(value.operatingSystems) &&
		isBucketList(value.countries) &&
		isBucketList(value.referrers) &&
		Array.isArray(value.bioLinks) &&
		value.bioLinks.every(
			(link) =>
				isRecord(link) &&
				isString(link.id) &&
				isString(link.title) &&
				isCount(link.clicks),
		)
	);
}

export function isAdminAnalyticsData(value: unknown): value is AdminAnalyticsData {
	if (!isAnalyticsReport(value)) return false;
	const record = value as unknown as Record<string, unknown>;
	if (!isRecord(record.storage) || !isRecord(record.processing)) return false;
	return (
		isCount(record.storage.rawEvents) &&
		isCount(record.storage.dailyRows) &&
		isCount(record.storage.rejectionRows) &&
		isCount(record.storage.estimatedBytes) &&
		(record.storage.oldestEventAt === null || isString(record.storage.oldestEventAt)) &&
		(record.storage.newestEventAt === null || isString(record.storage.newestEventAt)) &&
		isCount(record.storage.rawRetentionDays) &&
		isCount(record.storage.dailyRetentionDays) &&
		isCount(record.processing.acceptedEvents) &&
		isCount(record.processing.rejectedEvents) &&
		isBucketList(record.processing.rejectionsByReason)
	);
}

// ---------------------------------------------------------------------------
// Presentation helpers
// ---------------------------------------------------------------------------

/** Formats an analytics instant as a Bangkok date and time. */
export function formatAnalyticsTimestamp(
	iso: string,
	locale: string,
	options: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' },
): string {
	const parsed = Date.parse(iso);
	if (Number.isNaN(parsed)) return iso;
	return new Intl.DateTimeFormat(locale, {
		...options,
		timeZone: ANALYTICS_TIMEZONE,
	}).format(parsed);
}
