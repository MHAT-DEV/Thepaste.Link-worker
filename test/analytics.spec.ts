import { SELF, env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import {
	bangkokDayKey,
	resolveAnalyticsWindow,
	type AnalyticsReport,
	type AdminAnalyticsData,
	type AnalyticsItemReport,
	type AnalyticsWindow,
} from '../src/shared/analytics';
import type { ShortLinkData } from '../src/shared/links';
import { queryAnalyticsReport } from '../worker/analytics/query';
import { recordAnalyticsEvent, runAnalyticsMaintenance, runAnalyticsMaintenanceIfDue } from '../worker/analytics/service';
import { sha256Hex } from '../worker/auth/tokens';
import {
	BASE_URL,
	authFetch,
	createJar,
	DEFAULT_TEST_IP,
	setUserRole,
} from './helpers/auth';
import {
	createLinkForTest,
	createMember,
	expectFailure,
	expectSuccess,
	guestCookieValue,
	initGuest,
	resetLinkData,
} from './helpers/links';
import { createPasteForTest, pasteDataFrom } from './helpers/pastes';
import {
	createBioLinkForTest,
	createBioPageForTest,
	fetchPublicBioForTest,
	publishBioPage,
} from './helpers/bio';
import type { PublicBioPageData } from '../src/shared/bio';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NORMAL_UA =
	'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

let visitorCounter = 0;
function visitorKey(): string {
	visitorCounter += 1;
	return visitorCounter.toString(16).padStart(64, '0');
}

interface SeedOptions {
	contentId: string;
	ownerUserId?: string | null;
	guestKeyHash?: string | null;
	createdAt: number | string;
	contentType?: 'short_link' | 'paste' | 'bio';
	eventType?: 'view' | 'bio_link_click';
	bioLinkId?: string | null;
	visitor?: string;
	device?: 'desktop' | 'mobile' | 'tablet' | 'other';
	browser?: 'chrome' | 'safari' | 'firefox' | 'edge' | 'other';
	os?: 'windows' | 'macos' | 'ios' | 'android' | 'linux' | 'other';
	country?: string | null;
	referrer?: string;
}

async function seedEvent(options: SeedOptions): Promise<string> {
	const createdAt =
		typeof options.createdAt === 'number'
			? new Date(options.createdAt).toISOString()
			: options.createdAt;
	await env.DB.prepare(
		`INSERT INTO analytics_events (
			event_type, content_type, content_id, bio_link_id,
			owner_user_id, guest_key_hash, visitor_key, day_key,
			country, device, browser, os, referrer, created_at
		 ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
	)
		.bind(
			options.eventType ?? 'view',
			options.contentType ?? 'short_link',
			options.contentId,
			options.bioLinkId ?? null,
			'ownerUserId' in options ? (options.ownerUserId ?? null) : 'seed-owner',
			options.guestKeyHash ?? null,
			options.visitor ?? visitorKey(),
			createdAt.slice(0, 10),
			options.country === undefined ? null : options.country,
			options.device ?? 'desktop',
			options.browser ?? 'chrome',
			options.os ?? 'windows',
			options.referrer ?? 'direct',
			createdAt,
		)
		.run();
	return createdAt;
}

async function resetAnalyticsData(): Promise<void> {
	await resetLinkData();
	await env.DB.batch([
		env.DB.prepare('DELETE FROM analytics_events'),
		env.DB.prepare('DELETE FROM analytics_daily'),
		env.DB.prepare('DELETE FROM analytics_rejections'),
	]);
}

function fixedWindow(nowMs: number): AnalyticsWindow {
	const result = resolveAnalyticsWindow({ period: '30d' }, nowMs);
	if (!result.ok) throw new Error('Expected a valid analytics window');
	return result.window;
}

describe('delayed first-party analytics', () => {
	beforeEach(async () => {
		await resetAnalyticsData();
	});

	it('includes an event exactly 24 hours old, excludes newer, and keeps older events', async () => {
		const jar = createJar();
		const { userId } = await createMember(jar, 'ana_boundary');
		const now = Date.now();
		const window = fixedWindow(now);
		const cutoffMs = Date.parse(window.cutoff);

		await seedEvent({ contentId: 'boundary', ownerUserId: userId, createdAt: cutoffMs });
		await seedEvent({ contentId: 'boundary', ownerUserId: userId, createdAt: cutoffMs + 1 });
		await seedEvent({ contentId: 'boundary', ownerUserId: userId, createdAt: cutoffMs - 1 });

		const report = await queryAnalyticsReport(
			env.DB,
			{ ownerUserId: userId, guestKeyHash: null },
			window,
		);
		expect(report.totals.views).toBe(2);
		expect(report.latestEventAt).toBe(window.cutoff);
	});

	it('applies the same cutoff to every dashboard metric and content type', async () => {
		const jar = createJar();
		const { userId } = await createMember(jar, 'ana_metrics');
		const link = expectSuccess<ShortLinkData>(
			await createLinkForTest(jar, { url: 'https://example.com/metrics', alias: 'anametric' }),
		);
		const paste = pasteDataFrom(
			await createPasteForTest(jar, { content: 'metric paste', visibility: 'public' }),
		);
		const now = Date.now();

		await seedEvent({
			contentType: 'short_link',
			contentId: link.id,
			ownerUserId: userId,
			createdAt: now - HOUR,
			device: 'mobile',
			country: 'US',
			referrer: 'recent.example',
		});
		await seedEvent({
			contentType: 'short_link',
			contentId: link.id,
			ownerUserId: userId,
			createdAt: now - 25 * HOUR,
			device: 'desktop',
			country: 'TH',
			referrer: 'old.example',
		});
		await seedEvent({
			contentType: 'paste',
			contentId: paste.id,
			ownerUserId: userId,
			createdAt: now - 26 * HOUR,
			device: 'tablet',
			country: 'TH',
			referrer: 'old.example',
			visitor: 'a'.repeat(64),
		});

		const res = await authFetch('/api/analytics/overview?period=30d', { jar });
		const report = expectSuccess<AnalyticsReport>(res);

		expect(report.delayHours).toBe(24);
		expect(report.totals.views).toBe(2);
		expect(report.totals.shortLinkViews).toBe(1);
		expect(report.totals.pasteViews).toBe(1);
		expect(report.totals.bioViews).toBe(0);
		expect(report.totals.bioLinkClicks).toBe(0);

		// Every breakdown excludes the recent event's dimensions.
		expect(report.devices).toHaveLength(2);
		expect(report.devices).toEqual(
			expect.arrayContaining([
				{ key: 'desktop', views: 1 },
				{ key: 'tablet', views: 1 },
			]),
		);
		expect(report.countries).toEqual([{ key: 'TH', views: 2 }]);
		expect(report.referrers).toEqual([{ key: 'old.example', views: 2 }]);
		expect(report.browsers).toEqual([{ key: 'chrome', views: 2 }]);
		expect(report.operatingSystems).toEqual([{ key: 'windows', views: 2 }]);
		expect(report.byContentType).toHaveLength(2);
		expect(report.byContentType).toEqual(
			expect.arrayContaining([
				{ key: 'short_link', views: 1 },
				{ key: 'paste', views: 1 },
			]),
		);
		expect(report.timeseries.reduce((sum, point) => sum + point.views, 0)).toBe(2);
		expect(report.topContent).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ contentType: 'short_link', id: link.id, views: 1 }),
			]),
		);
		expect(res.text).not.toContain('recent.example');
		expect(res.text).not.toContain('visitor_key');
	});

	it('never lets custom ranges or extra query parameters bypass the cutoff', async () => {
		const jar = createJar();
		const { userId } = await createMember(jar, 'ana_custom');
		const link = expectSuccess<ShortLinkData>(
			await createLinkForTest(jar, { url: 'https://example.com/custom', alias: 'anacustom' }),
		);
		const now = Date.now();
		await seedEvent({ contentId: link.id, ownerUserId: userId, createdAt: now - HOUR });
		await seedEvent({ contentId: link.id, ownerUserId: userId, createdAt: now - 25 * HOUR });

		const today = bangkokDayKey(now);
		const twoDaysAgo = bangkokDayKey(now - 2 * DAY);
		const tomorrow = bangkokDayKey(now + DAY);

		const custom = expectSuccess<AnalyticsReport>(
			await authFetch(
				`/api/analytics/overview?period=custom&from=${twoDaysAgo}&to=${today}`,
				{ jar },
			),
		);
		expect(custom.totals.views).toBe(1);

		const future = expectSuccess<AnalyticsReport>(
			await authFetch(
				`/api/analytics/overview?period=custom&from=${today}&to=${tomorrow}`,
				{ jar },
			),
		);
		expect(future.totals.views).toBe(0);

		const plain = expectSuccess<AnalyticsReport>(
			await authFetch('/api/analytics/overview?period=30d', { jar }),
		);
		const overridden = expectSuccess<AnalyticsReport>(
			await authFetch(
				`/api/analytics/overview?period=30d&cutoff=${encodeURIComponent(
					new Date(now + DAY).toISOString(),
				)}&now=${encodeURIComponent(new Date(now + DAY).toISOString())}&includeRecent=1`,
				{ jar },
			),
		);
		expect(overridden.totals).toEqual(plain.totals);
		expect(Date.parse(overridden.cutoff)).toBeLessThan(now);
		expect(Math.abs(Date.parse(overridden.cutoff) - Date.parse(plain.cutoff))).toBeLessThan(1000);
	});

	it('rejects custom ranges that are invalid or exceed the bounded maximum', async () => {
		const jar = createJar();
		await createMember(jar, 'ana_invalid');
		const tooLong = await authFetch(
			'/api/analytics/overview?period=custom&from=2026-01-01&to=2026-06-01',
			{ jar },
		);
		expectFailure(tooLong, 422, 'VALIDATION_FAILED');
		const invalid = await authFetch(
			'/api/analytics/overview?period=custom&from=2026-02-31&to=2026-03-02',
			{ jar },
		);
		expectFailure(invalid, 422, 'VALIDATION_FAILED');
	});

	it('never exposes another owner analytics to anonymous clients', async () => {
		const jar = createJar();
		const { userId } = await createMember(jar, 'ana_anon');
		await seedEvent({
			contentId: 'anon-content',
			ownerUserId: userId,
			createdAt: Date.now() - 25 * HOUR,
			country: 'TH',
			referrer: 'anon.example',
		});

		const report = expectSuccess<AnalyticsReport>(
			await authFetch('/api/analytics/overview', { method: 'GET', csrf: null }),
		);
		expect(report.totals.views).toBe(0);
		expect(report.totals.uniqueVisitors).toBe(0);
		expect(report.topContent).toEqual([]);
		expect(report.referrers).toEqual([]);
		expect(report.countries).toEqual([]);
		expect(report.timeseries).toEqual([]);
	});

	it('isolates per-item analytics between members and guests while allowing administrators', async () => {
		const ownerJar = createJar();
		const { userId: ownerId } = await createMember(ownerJar, 'ana_owner');
		const link = expectSuccess<ShortLinkData>(
			await createLinkForTest(ownerJar, {
				url: 'https://example.com/owned',
				alias: 'anaowned',
			}),
		);
		await seedEvent({ contentId: link.id, ownerUserId: ownerId, createdAt: Date.now() - 25 * HOUR });

		const ownerReport = expectSuccess<AnalyticsItemReport>(
			await authFetch(`/api/analytics/items/short_link/${link.id}`, { jar: ownerJar }),
		);
		expect(ownerReport.totals.views).toBe(1);
		expect(ownerReport.label).toBe('anaowned');

		const otherJar = createJar();
		const { userId: otherId } = await createMember(otherJar, 'ana_other');
		expectFailure(
			await authFetch(`/api/analytics/items/short_link/${link.id}`, { jar: otherJar }),
			404,
			'LINK_NOT_FOUND',
		);

		const guestJar = createJar();
		await initGuest(guestJar);
		expectFailure(
			await authFetch(`/api/analytics/items/short_link/${link.id}`, { jar: guestJar }),
			404,
			'LINK_NOT_FOUND',
		);

		await setUserRole(otherId, 'admin');
		expectSuccess<AnalyticsItemReport>(
			await authFetch(`/api/analytics/items/short_link/${link.id}`, { jar: otherJar }),
		);
	});

	it('authorizes guest-owned item reports by guest cookie only', async () => {
		const guestJar = createJar();
		await initGuest(guestJar);
		const link = expectSuccess<ShortLinkData>(
			await createLinkForTest(guestJar, {
				url: 'https://example.com/guest-owned',
				alias: 'anaguest',
			}),
		);
		const guestKeyHash = await sha256Hex(guestCookieValue(guestJar));
		await seedEvent({
			contentId: link.id,
			ownerUserId: null,
			guestKeyHash,
			createdAt: Date.now() - 25 * HOUR,
		});

		const report = expectSuccess<AnalyticsItemReport>(
			await authFetch(`/api/analytics/items/short_link/${link.id}`, { jar: guestJar }),
		);
		expect(report.totals.views).toBe(1);

		const strangerJar = createJar();
		await initGuest(strangerJar);
		expectFailure(
			await authFetch(`/api/analytics/items/short_link/${link.id}`, { jar: strangerJar }),
			404,
			'LINK_NOT_FOUND',
		);
	});

	it('serves administrator analytics only to administrators and keeps private content out', async () => {
		const memberJar = createJar();
		const { userId: memberId } = await createMember(memberJar, 'ana_admin_target');
		const publicLink = expectSuccess<ShortLinkData>(
			await createLinkForTest(memberJar, {
				url: 'https://example.com/public',
				alias: 'anapublic',
			}),
		);
		const privatePaste = pasteDataFrom(
			await createPasteForTest(memberJar, {
				title: 'PRIVATE-ANALYTICS-TITLE',
				content: 'private content',
				visibility: 'private',
			}),
		);
		await seedEvent({ contentId: publicLink.id, ownerUserId: memberId, createdAt: Date.now() - 25 * HOUR });
		await seedEvent({
			contentType: 'paste',
			contentId: privatePaste.id,
			ownerUserId: memberId,
			createdAt: Date.now() - 25 * HOUR,
		});
		// Recent events are stored but must never reach any analytics response.
		await seedEvent({ contentId: publicLink.id, ownerUserId: memberId, createdAt: Date.now() - HOUR });

		expectFailure(await authFetch('/api/admin/analytics', { jar: memberJar }), 403, 'FORBIDDEN');

		const adminJar = createJar();
		const { userId: adminId } = await createMember(adminJar, 'ana_admin');
		await setUserRole(adminId, 'admin');
		const res = await authFetch('/api/admin/analytics?period=30d', { jar: adminJar });
		const data = expectSuccess<AdminAnalyticsData>(res);
		expect(data.delayHours).toBe(24);
		expect(data.totals.views).toBe(2);
		expect(data.storage.rawEvents).toBe(3);
		expect(data.storage.newestEventAt).toBeNull();
		expect(data.storage.rawRetentionDays).toBe(92);
		expect(data.processing.acceptedEvents).toBe(data.totals.views + data.totals.bioLinkClicks);
		expect(res.text).not.toContain('PRIVATE-ANALYTICS-TITLE');
		expect(res.text).not.toContain('visitor_key');
		expect(data.topContent.some((row) => row.id === privatePaste.id)).toBe(false);
	});

	it('records bio link clicks and redirects only to the stored destination', async () => {
		const jar = createJar();
		await createMember(jar, 'ana_bioclick');
		const page = await createBioPageForTest(jar, {
			title: 'Click page',
			username: 'ana_bioclick',
		});
		const link = await createBioLinkForTest(jar, {
			title: 'Click me',
			destinationUrl: 'https://example.com/click-destination',
		});
		await publishBioPage(jar);

		const publicPage = expectSuccess<PublicBioPageData>(
			await fetchPublicBioForTest(page.username),
		);
		const clickPath = publicPage.links[0]?.clickUrl;
		expect(clickPath).toMatch(/^\/api\/bio\/click\//);
		// The public locator is an opaque token, never the raw link id.
		expect(clickPath).not.toContain(link.id);

		const clickUrl = `${BASE_URL}${clickPath}`;
		const first = await SELF.fetch(clickUrl, {
			redirect: 'manual',
			headers: { 'CF-Connecting-IP': DEFAULT_TEST_IP, 'User-Agent': NORMAL_UA },
		});
		expect(first.status).toBe(302);
		expect(first.headers.get('Location')).toBe('https://example.com/click-destination');

		const stored = await env.DB.prepare(
			`SELECT event_type, content_id, bio_link_id, owner_user_id
			 FROM analytics_events ORDER BY id DESC LIMIT 1`,
		).first<{
			event_type: string;
			content_id: string;
			bio_link_id: string;
			owner_user_id: string;
		}>();
		expect(stored).toMatchObject({
			event_type: 'bio_link_click',
			content_id: page.id,
			bio_link_id: link.id,
		});

		// Push the fixed window to its limit, then the next click is rejected.
		await env.DB.prepare(
			`UPDATE auth_rate_limits SET attempt_count = 120
			 WHERE action = 'analytics_bio_click'`,
		).run();
		const limited = await SELF.fetch(clickUrl, {
			redirect: 'manual',
			headers: { 'CF-Connecting-IP': DEFAULT_TEST_IP, 'User-Agent': NORMAL_UA },
		});
		expect(limited.status).toBe(429);
	});

	it('approximates unique visitors with one rotating key per visitor per day', async () => {
		const jar = createJar();
		const { userId } = await createMember(jar, 'ana_unique');
		const now = Date.now();
		const visitor = 'b'.repeat(64);
		await seedEvent({ contentId: 'unique', ownerUserId: userId, createdAt: now - 25 * HOUR, visitor });
		await seedEvent({ contentId: 'unique', ownerUserId: userId, createdAt: now - 26 * HOUR, visitor });
		await seedEvent({ contentId: 'unique', ownerUserId: userId, createdAt: now - 27 * HOUR });

		const report = await queryAnalyticsReport(
			env.DB,
			{ ownerUserId: userId, guestKeyHash: null },
			fixedWindow(now),
		);
		expect(report.totals.views).toBe(3);
		expect(report.totals.uniqueVisitors).toBe(2);
	});

	it('rolls raw events into daily aggregates before retention pruning', async () => {
		const now = Date.now();
		await seedEvent({ contentId: 'retention', createdAt: now - 100 * DAY, visitor: 'c'.repeat(64) });
		await seedEvent({ contentId: 'retention', createdAt: now - 100 * DAY + 1000, visitor: 'd'.repeat(64) });
		await seedEvent({ contentId: 'retention', createdAt: now - 10 * DAY });

		const first = await runAnalyticsMaintenance(env.DB, now);
		expect(first.deletedRawEvents).toBe(2);
		const daily = await env.DB.prepare(
			`SELECT views, unique_visitors FROM analytics_daily WHERE content_id = 'retention'`,
		).first<{ views: number; unique_visitors: number }>();
		expect(daily).toEqual({ views: 2, unique_visitors: 2 });

		const rawLeft = await env.DB.prepare(
			`SELECT COUNT(*) AS count FROM analytics_events WHERE content_id = 'retention'`,
		).first<{ count: number }>();
		expect(rawLeft?.count).toBe(1);

		// Re-running is idempotent and never double-counts.
		await runAnalyticsMaintenance(env.DB, now);
		const dailyAgain = await env.DB.prepare(
			`SELECT views FROM analytics_daily WHERE content_id = 'retention'`,
		).first<{ views: number }>();
		expect(dailyAgain?.views).toBe(2);

		await env.DB.prepare(
			`INSERT INTO analytics_daily (day_key, content_type, content_id, views, unique_visitors, bio_link_clicks, updated_at)
			 VALUES ('2000-01-01', 'paste', 'ancient', 1, 1, 0, ?)`,
		)
			.bind(new Date(now).toISOString())
			.run();
		await runAnalyticsMaintenance(env.DB, now);
		const ancient = await env.DB.prepare(
			`SELECT COUNT(*) AS count FROM analytics_daily WHERE content_id = 'ancient'`,
		).first<{ count: number }>();
		expect(ancient?.count).toBe(0);
	});

	it('runs retention at most once per day', async () => {
		const now = Date.now();
		await seedEvent({ contentId: 'due', createdAt: now - 100 * DAY });
		await env.DB.prepare(`DELETE FROM app_meta WHERE key = 'analytics_maintenance_at'`).run();

		const first = await runAnalyticsMaintenanceIfDue(env.DB, now);
		expect(first).not.toBeNull();
		const marker = await env.DB.prepare(
			`SELECT value FROM app_meta WHERE key = 'analytics_maintenance_at'`,
		).first<{ value: string }>();
		expect(marker?.value).toBe(new Date(now).toISOString());

		expect(await runAnalyticsMaintenanceIfDue(env.DB, now + 1000)).toBeNull();
		expect(await runAnalyticsMaintenanceIfDue(env.DB, now + DAY + 1000)).not.toBeNull();
	});

	it('rejects bot, prefetch, and malformed events without throwing', async () => {
		const normal = new Request('https://thepaste.link/abcd1234', {
			headers: { 'user-agent': NORMAL_UA },
		});
		const input = {
			eventType: 'view' as const,
			contentType: 'short_link' as const,
			contentId: 'isolation',
			ownerUserId: 'owner',
			guestKeyHash: null,
		};
		expect(await recordAnalyticsEvent(env.DB, env, normal, input)).toBe(true);

		const bot = new Request('https://thepaste.link/abcd1234', {
			headers: { 'user-agent': 'Googlebot/2.1 (+http://www.google.com/bot.html)' },
		});
		expect(await recordAnalyticsEvent(env.DB, env, bot, input)).toBe(false);

		const prefetch = new Request('https://thepaste.link/abcd1234', {
			headers: { 'user-agent': NORMAL_UA, 'sec-purpose': 'prefetch' },
		});
		expect(await recordAnalyticsEvent(env.DB, env, prefetch, input)).toBe(false);

		expect(
			await recordAnalyticsEvent(env.DB, env, normal, {
				...input,
				ownerUserId: null,
				guestKeyHash: null,
			}),
		).toBe(false);

		const click = await recordAnalyticsEvent(env.DB, env, bot, {
			...input,
			eventType: 'bio_link_click',
			contentType: 'bio',
			bioLinkId: 'link-1',
		});
		expect(click).toBe(false);
		const rejection = await env.DB.prepare(
			`SELECT rejected_count FROM analytics_rejections WHERE reason = 'bot'`,
		).first<{ rejected_count: number }>();
		expect(rejection?.rejected_count).toBe(1);

		const stored = await env.DB.prepare('SELECT COUNT(*) AS count FROM analytics_events').first<{
			count: number;
		}>();
		expect(stored?.count).toBe(1);
	});

	it('keeps content access and redirects working when analytics storage is unavailable', async () => {
		const jar = createJar();
		await createMember(jar, 'ana_isolation');
		const paste = pasteDataFrom(
			await createPasteForTest(jar, { content: 'still readable', visibility: 'public' }),
		);
		const link = expectSuccess<ShortLinkData>(
			await createLinkForTest(jar, {
				url: 'https://example.com/isolation',
				alias: 'anaisolation',
			}),
		);

		await env.DB.prepare('ALTER TABLE analytics_events RENAME TO analytics_events_backup').run();
		try {
			const view = await authFetch(`/api/pastes/${paste.id}`, {
				headers: { 'User-Agent': NORMAL_UA },
			});
			expect(view.response.status).toBe(200);

			const homepageStats = await authFetch('/api/public/stats', {
				method: 'GET',
				csrf: null,
			});
			expect(homepageStats.response.status).toBe(200);

			const redirect = await SELF.fetch(`${BASE_URL}/${link.code}/go`, {
				redirect: 'manual',
				headers: { 'User-Agent': NORMAL_UA, 'CF-Connecting-IP': DEFAULT_TEST_IP },
			});
			expect(redirect.status).toBe(302);
			expect(redirect.headers.get('Location')).toBe('https://example.com/isolation');

			// The operational click counter still works without analytics.
			const clicked = await env.DB.prepare(
				'SELECT click_count FROM short_links WHERE id = ?',
			)
				.bind(link.id)
				.first<{ click_count: number }>();
			expect(clicked?.click_count).toBe(1);
		} finally {
			await env.DB.prepare('ALTER TABLE analytics_events_backup RENAME TO analytics_events').run();
		}
	});
});
