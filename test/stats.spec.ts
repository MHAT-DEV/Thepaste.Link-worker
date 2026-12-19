import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import type { PlatformStatsData } from '../src/shared/stats';
import { authFetch, createJar } from './helpers/auth';
import { createBioPageForTest } from './helpers/bio';
import {
	createLinkForTest,
	createMember,
	expectSuccess,
	initGuest,
} from './helpers/links';
import { createPasteForTest, pasteDataFrom } from './helpers/pastes';

async function resetStatsTestData(): Promise<void> {
	await env.DB.batch([
		env.DB.prepare('DELETE FROM member_bio_links'),
		env.DB.prepare('DELETE FROM member_bio_pages'),
		env.DB.prepare('DELETE FROM bio_links'),
		env.DB.prepare('DELETE FROM bio_pages'),
		env.DB.prepare('DELETE FROM guest_bio_links'),
		env.DB.prepare('DELETE FROM guest_bio_pages'),
		env.DB.prepare('DELETE FROM bio_username_reservations'),
		env.DB.prepare('DELETE FROM short_links'),
		env.DB.prepare('DELETE FROM daily_link_quotas'),
		env.DB.prepare('DELETE FROM pastes'),
		env.DB.prepare('DELETE FROM sessions'),
		env.DB.prepare('DELETE FROM auth_rate_limits'),
		env.DB.prepare('DELETE FROM guest_identity_registry'),
		env.DB.prepare('DELETE FROM abuse_events'),
		env.DB.prepare('DELETE FROM admin_bootstrap'),
		env.DB.prepare('DELETE FROM security_audit_events'),
		env.DB.prepare('DELETE FROM user_preferences'),
		env.DB.prepare('DELETE FROM user_theme_preferences'),
		env.DB.prepare('DELETE FROM users'),
		env.DB.prepare(
			`UPDATE platform_stats
			 SET short_urls_total = 0, bio_profiles_total = 0, paste_shares_total = 0,
			     updated_at = '2026-01-01T00:00:00.000Z'
			 WHERE id = 1`,
		),
	]);
}

describe('public platform statistics', () => {
	beforeEach(async () => {
		await resetStatsTestData();
	});

	it('counts eligible short URLs, every Bio page, and all paste visibilities exactly once', async () => {
		const guestJar = createJar();
		await initGuest(guestJar);
		expectSuccess(await createLinkForTest(guestJar, { url: 'https://example.com/guest', alias: 'statsg1' }));
		await createBioPageForTest(guestJar, { title: 'Guest stat page', username: 'stats_guest' });
		await createPasteForTest(guestJar, {
			content: 'guest unlisted paste content',
			visibility: 'unlisted',
		});

		const memberJar = createJar();
		await createMember(memberJar, 'stats_member');
		expectSuccess(await createLinkForTest(memberJar, { url: 'https://example.com/member', alias: 'statsm1' }));
		await createBioPageForTest(memberJar, { title: 'Member stat one', username: 'stats_member_one' });
		await createBioPageForTest(memberJar, { title: 'Member stat two', username: 'stats_member_two' });
		await createPasteForTest(memberJar, { content: 'public paste content', visibility: 'public' });
		await createPasteForTest(memberJar, { content: 'private secret paste content', visibility: 'private' });

		const res = await authFetch('/api/public/stats', { method: 'GET', csrf: null });
		const stats = expectSuccess<PlatformStatsData>(res);
		expect(res.response.status).toBe(200);
		expect(stats).toMatchObject({
			short_urls_total: 2,
			bio_profiles_total: 3,
			paste_shares_total: 3,
			registered_members_total: 1,
		});
		expect(new Date(stats.updated_at).toString()).not.toBe('Invalid Date');
		expect(res.response.headers.get('Cache-Control')).toContain('max-age=30');

		// Response exposes only aggregate fields, never private content or identifiers.
		const keys = Object.keys((res.payload as { data: Record<string, unknown> }).data).sort();
		expect(keys).toEqual([
			'bio_profiles_total',
			'paste_shares_total',
			'registered_members_total',
			'short_urls_total',
			'updated_at',
		]);
		expect(res.text).not.toContain('private secret paste content');
		expect(res.text).not.toContain('stats_member');
		expect(res.text).not.toContain('statsg1');
		expect(res.text).not.toContain('guest unlisted paste content');
		expect(res.text).not.toContain('@');

		// Writes and deletes are reflected via maintained aggregates without scans.
		const single = await env.DB.prepare(
			'SELECT short_urls_total, bio_profiles_total, paste_shares_total FROM platform_stats WHERE id = 1',
		).first<{ short_urls_total: number; bio_profiles_total: number; paste_shares_total: number }>();
		expect(single).toEqual({
			short_urls_total: 2,
			bio_profiles_total: 3,
			paste_shares_total: 3,
		});
	});

	it('excludes deleted records and keeps other counts intact', async () => {
		const guestJar = createJar();
		await initGuest(guestJar);
		const link = expectSuccess<{ id: string }>(
			await createLinkForTest(guestJar, { url: 'https://example.com/delete-me', alias: 'statsdel' }),
		);
		const guestPage = await createBioPageForTest(guestJar, {
			title: 'Guest page',
			username: 'stats_delete_guest',
		});
		const paste = pasteDataFrom(
			await createPasteForTest(guestJar, {
				content: 'delete me',
				visibility: 'unlisted',
			}),
		);
		const memberJar = createJar();
		await createMember(memberJar, 'stats_delete_member');
		await createBioPageForTest(memberJar, { title: 'Member page', username: 'stats_delete_member_page' });

		expectSuccess(
			await authFetch(`/api/links/${link.id}`, { method: 'DELETE', jar: guestJar }),
		);
		const deletePage = await authFetch(`/api/bio/pages/${guestPage.id}`, {
			method: 'DELETE',
			jar: guestJar,
		});
		expect(deletePage.response.status).toBe(200);
		expectSuccess(
			await authFetch(`/api/pastes/${paste.id}`, { method: 'DELETE', jar: guestJar }),
		);

		const stats = expectSuccess<PlatformStatsData>(
			await authFetch('/api/public/stats', { method: 'GET', csrf: null }),
		);
		expect(stats).toMatchObject({
			short_urls_total: 0,
			bio_profiles_total: 1,
			paste_shares_total: 0,
			registered_members_total: 1,
		});
	});

	it('counts only active registered accounts, never guests, disabled or deleted users', async () => {
		const guestJar = createJar();
		await initGuest(guestJar);

		const activeJar = createJar();
		await createMember(activeJar, 'stats_active_member');
		const disabledJar = createJar();
		await createMember(disabledJar, 'stats_disabled_member');
		const deletedJar = createJar();
		await createMember(deletedJar, 'stats_deleted_member');

		await env.DB.prepare("UPDATE users SET status = 'disabled' WHERE username = 'stats_disabled_member'").run();
		await env.DB.prepare("DELETE FROM users WHERE username = 'stats_deleted_member'").run();

		const stats = expectSuccess<PlatformStatsData>(
			await authFetch('/api/public/stats', { method: 'GET', csrf: null }),
		);
		// Guest identities live outside `users`, so only the active member counts.
		expect(stats.registered_members_total).toBe(1);

		// The operational counter is independent of delayed analytics.
		await env.DB.prepare('DELETE FROM analytics_events').run();
		const afterAnalyticsReset = expectSuccess<PlatformStatsData>(
			await authFetch('/api/public/stats', { method: 'GET', csrf: null }),
		);
		expect(afterAnalyticsReset).toEqual(stats);
	});

	it('rejects unsupported methods while preserving /api/health', async () => {
		const statsPost = await authFetch('/api/public/stats', { method: 'POST', body: {} });
		expect(statsPost.response.status).toBe(405);
		const health = await authFetch('/api/health', { method: 'GET', csrf: null });
		expect(health.response.status).toBe(200);
		const healthData = health.payload;
		expect(healthData?.ok).toBe(true);
	});
});
