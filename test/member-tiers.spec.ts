import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { API_ERROR_CODES } from '../src/shared/api';
import { BIO_LINKS_MAX, getBioPageLimit } from '../src/shared/bio';
import {
	getMemberLinkDailyLimit,
	LINK_RATE_LIMITS,
	LINK_QUOTAS,
	type LinkQuotaData,
} from '../src/shared/links';
import {
	memberTierFromRole,
	scaleMemberLimit,
} from '../src/shared/membership';
import { getPasteLimitBytes, PASTE_LIMITS, PASTE_MAX_JSON_BYTES } from '../src/shared/pastes';
import {
	authFetch,
	createJar,
	expectApiSuccess,
	registerForTest,
	resetAuthData,
	setUserRole,
} from './helpers/auth';
import {
	createLinkForTest,
	createMember,
	expectFailure,
	expectSuccess,
	resetLinkData,
} from './helpers/links';
import {
	createBioPageForTest,
	expectBioFailure,
	resetBioData,
} from './helpers/bio';
import {
	createPasteForTest,
	createPasteMember,
	resetPasteData,
} from './helpers/pastes';

function createOk(jar: Map<string, string>, url: string) {
	return createLinkForTest(jar, { url }).then((result) => {
		if (result.response.status !== 201) {
			throw new Error(`Expected 201, got ${result.response.status}: ${result.text}`);
		}
		return result;
	});
}

async function readQuota(jar: Map<string, string>): Promise<LinkQuotaData> {
	return expectSuccess<LinkQuotaData>(
		await authFetch('/api/links/quota', { method: 'GET', jar }),
	);
}

async function memberWithRole(
	username: string,
	role: 'reviewer' | 'admin' | null,
): Promise<{ jar: Map<string, string>; userId: string }> {
	const jar = createJar();
	const { userId } = await createMember(jar, username);
	await setUserRole(userId, role);
	return { jar, userId };
}

describe('membership limit math', () => {
	it('keeps Free Member and guest limits unchanged', () => {
		expect(LINK_QUOTAS.guest.dailyLimit).toBe(5);
		expect(LINK_QUOTAS.member.dailyLimit).toBe(10);
		expect(getMemberLinkDailyLimit('free')).toBe(10);
		expect(getPasteLimitBytes('guest')).toBe(PASTE_LIMITS.guestBytes);
		expect(getPasteLimitBytes('member', 'free')).toBe(PASTE_LIMITS.memberBytes);
		expect(getBioPageLimit('guest')).toBe(1);
		expect(getBioPageLimit('member', 'free')).toBe(5);
	});

	it('gives Moderators exactly 2x every applicable member limit', () => {
		expect(getMemberLinkDailyLimit('mod')).toBe(LINK_QUOTAS.member.dailyLimit * 2);
		expect(getPasteLimitBytes('member', 'mod')).toBe(PASTE_LIMITS.memberBytes * 2);
		expect(getBioPageLimit('member', 'mod')).toBe(10);
		expect(scaleMemberLimit(7, 'mod')).toBe(14);
	});

	it('gives Administrators unlimited quotas without changing fixed safety caps', () => {
		expect(getMemberLinkDailyLimit('admin')).toBeNull();
		expect(getBioPageLimit('member', 'admin')).toBeNull();
		expect(scaleMemberLimit(7, 'admin')).toBeNull();
		expect(getPasteLimitBytes('member', 'admin')).toBe(PASTE_MAX_JSON_BYTES);
		expect(BIO_LINKS_MAX).toBe(10);
	});

	it('maps only server-side stored roles to tiers', () => {
		expect(memberTierFromRole(null)).toBe('free');
		expect(memberTierFromRole('reviewer')).toBe('mod');
		expect(memberTierFromRole('admin')).toBe('admin');
		expect(memberTierFromRole('moderator-from-cookie')).toBe('free');
	});
});

describe('role-based quotas and role management', () => {
	beforeEach(async () => {
		await resetAuthData();
		await resetLinkData();
	});

	it('applies Moderator and Administrator link quotas immediately after a role change', async () => {
		const { jar, userId } = await memberWithRole('role_target', null);
		expect(await readQuota(jar)).toMatchObject({
			membership: 'free',
			dailyLimit: 10,
			unlimited: false,
		});

		await setUserRole(userId, 'reviewer');
		expect(await readQuota(jar)).toMatchObject({
			membership: 'mod',
			dailyLimit: 20,
			unlimited: false,
		});

		await setUserRole(userId, 'admin');
		const adminQuota = await readQuota(jar);
		expect(adminQuota).toMatchObject({
			membership: 'admin',
			dailyLimit: null,
			remaining: null,
			unlimited: true,
		});
	});

	it('allows an Administrator to promote and demote, but never self-change or touch another admin', async () => {
		const admin = await memberWithRole('role_admin', 'admin');
		const otherAdmin = await memberWithRole('role_admin_two', 'admin');
		const target = await memberWithRole('role_member', null);

		const self = await authFetch(`/api/admin/users/${admin.userId}/membership`, {
			method: 'PATCH',
			jar: admin.jar,
			body: { action: 'demote' },
		});
		expectFailure(self, 403, API_ERROR_CODES.FORBIDDEN);

		const protectedAdmin = await authFetch(
			`/api/admin/users/${otherAdmin.userId}/membership`,
			{ method: 'PATCH', jar: admin.jar, body: { action: 'demote' } },
		);
		expectFailure(protectedAdmin, 403, API_ERROR_CODES.FORBIDDEN);

		const promoted = await authFetch(`/api/admin/users/${target.userId}/membership`, {
			method: 'PATCH',
			jar: admin.jar,
			body: { action: 'promote' },
		});
		expect(expectApiSuccess(promoted)).toMatchObject({ membership: 'mod', changed: true });
		expect(await readQuota(target.jar)).toMatchObject({ membership: 'mod', dailyLimit: 20 });
		const promoteAudit = await env.DB.prepare(
			`SELECT actor_user_id, target_user_id, details, created_at
			 FROM security_audit_events WHERE event_type = 'membership_promoted' LIMIT 1`,
		).first<{
			actor_user_id: string;
			target_user_id: string;
			details: string;
			created_at: string;
		}>();
		expect(promoteAudit?.actor_user_id).toBe(admin.userId);
		expect(promoteAudit?.target_user_id).toBe(target.userId);
		expect(JSON.parse(promoteAudit?.details ?? '{}')).toMatchObject({
			oldRole: 'free',
			newRole: 'mod',
		});
		expect(Number.isNaN(Date.parse(promoteAudit?.created_at ?? ''))).toBe(false);
		const auditList = await authFetch('/api/admin/audit', { method: 'GET', jar: admin.jar });
		const auditData = expectApiSuccess<{
			events: Array<{ eventType: string; actorUsername: string | null; targetUsername: string | null }>;
		}>(auditList);
		expect(auditData.events).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					eventType: 'membership_promoted',
					actorUsername: 'role_admin',
					targetUsername: 'role_member',
				}),
			]),
		);

		const demoted = await authFetch(`/api/admin/users/${target.userId}/membership`, {
			method: 'PATCH',
			jar: admin.jar,
			body: { action: 'demote' },
		});
		expect(expectApiSuccess(demoted)).toMatchObject({ membership: 'free', changed: true });
		expect(await readQuota(target.jar)).toMatchObject({ membership: 'free', dailyLimit: 10 });
		const demoteAudit = await env.DB.prepare(
			`SELECT details FROM security_audit_events WHERE event_type = 'membership_demoted' LIMIT 1`,
		).first<{ details: string }>();
		expect(JSON.parse(demoteAudit?.details ?? '{}')).toMatchObject({
			oldRole: 'mod',
			newRole: 'free',
		});
	});

	it('denies role management to Free Members and Moderators', async () => {
		const free = await memberWithRole('deny_free', null);
		const mod = await memberWithRole('deny_mod', 'reviewer');
		const target = await memberWithRole('deny_target', null);

		for (const jar of [free.jar, mod.jar]) {
			const list = await authFetch('/api/admin/users', { method: 'GET', jar });
			expectFailure(list, 403, API_ERROR_CODES.FORBIDDEN);
			const change = await authFetch(`/api/admin/users/${target.userId}/membership`, {
				method: 'PATCH',
				jar,
				body: { action: 'promote' },
			});
			expectFailure(change, 403, API_ERROR_CODES.FORBIDDEN);
		}
	});

	it('ignores client-supplied role values and rejects missing actions', async () => {
		const admin = await memberWithRole('body_admin', 'admin');
		const target = await memberWithRole('body_target', null);

		const result = await authFetch(`/api/admin/users/${target.userId}/membership`, {
			method: 'PATCH',
			jar: admin.jar,
			body: { action: 'promote', role: 'admin', membership: 'admin' },
		});
		expect(expectApiSuccess(result)).toMatchObject({ membership: 'mod' });
		const stored = await env.DB.prepare('SELECT role FROM user_roles WHERE user_id = ?')
			.bind(target.userId)
			.first<{ role: string }>();
		expect(stored?.role).toBe('reviewer');

		const missingAction = await authFetch(`/api/admin/users/${target.userId}/membership`, {
			method: 'PATCH',
			jar: admin.jar,
			body: { role: 'admin' },
		});
		expect(missingAction.response.status).toBe(422);
	});

	it('does not trust a forged membership cookie', async () => {
		const jar = createJar();
		await registerForTest(jar, { username: 'cookie_member', email: 'cookie@example.com' });
		jar.set('membership', 'admin');
		expect(await readQuota(jar)).toMatchObject({ membership: 'free', dailyLimit: 10 });
	});

	it('keeps Moderator quota atomic under parallel creation', async () => {
		const mod = await memberWithRole('parallel_mod', 'reviewer');
		const results = await Promise.all(
			Array.from({ length: 25 }, (_, index) =>
				createLinkForTest(mod.jar, { url: `https://example.com/mod/${index}` }),
			),
		);
		expect(results.filter((result) => result.response.status === 201)).toHaveLength(20);
		expect(results.filter((result) => result.response.status === 429)).toHaveLength(5);
		expect(await readQuota(mod.jar)).toMatchObject({ used: 20, remaining: 0 });
	});

	it('lets Administrators exceed the member quota but still enforces rate limits', async () => {
		const admin = await memberWithRole('unlimited_admin', 'admin');
		for (let index = 0; index < 12; index += 1) {
			await createOk(admin.jar, `https://example.com/admin/${index}`);
		}
		expect(await readQuota(admin.jar)).toMatchObject({
			used: 12,
			dailyLimit: null,
			unlimited: true,
		});

		const nowMs = Date.now();
		const nowSeconds = Math.floor(nowMs / 1000);
		await env.DB.prepare(
			`INSERT INTO auth_rate_limits (key, action, attempt_count, window_started_at, updated_at)
			 VALUES (?, 'link_create', ?, ?, ?)
			 ON CONFLICT(key) DO UPDATE SET
				attempt_count = excluded.attempt_count,
				window_started_at = excluded.window_started_at,
				updated_at = excluded.updated_at`,
		)
			.bind(
				`link_create:principal:member:${admin.userId}`,
				LINK_RATE_LIMITS.create.limit + 1,
				nowSeconds,
				new Date(nowMs).toISOString(),
			)
			.run();

		const limited = await createLinkForTest(admin.jar, {
			url: 'https://example.com/admin/rate-limited',
		});
		expectFailure(limited, 429, API_ERROR_CODES.RATE_LIMITED);
	});
});

describe('role-based resource limits', () => {
	beforeEach(async () => {
		await resetPasteData();
		await resetBioData();
		await resetAuthData();
	});

	it('doubles the text-share size for Moderators and keeps a request-size ceiling for Administrators', async () => {
		const modJar = createJar();
		const modId = await createPasteMember(modJar, 'mod_paste');
		await setUserRole(modId, 'reviewer');
		const modPaste = await createPasteForTest(modJar, {
			content: 'a'.repeat(PASTE_LIMITS.memberBytes + 1024),
		});
		expect(modPaste.response.status).toBe(201);

		const adminJar = createJar();
		const adminId = await createPasteMember(adminJar, 'admin_paste');
		await setUserRole(adminId, 'admin');
		const adminPaste = await createPasteForTest(adminJar, {
			content: 'a'.repeat(600 * 1024),
		});
		expect(adminPaste.response.status).toBe(201);

		const freeJar = createJar();
		await createPasteMember(freeJar, 'free_paste');
		const freePaste = await createPasteForTest(freeJar, {
			content: 'a'.repeat(PASTE_LIMITS.memberBytes + 1024),
		});
		expectFailure(freePaste, 413, API_ERROR_CODES.PASTE_TOO_LARGE);
	});

	it('allows 10 Moderator Bio pages and more than 10 for Administrators', async () => {
		const modJar = createJar();
		const { userId: modId } = await createMember(modJar, 'mod_bio');
		await setUserRole(modId, 'reviewer');
		for (let index = 0; index < 10; index += 1) {
			await createBioPageForTest(modJar, {
				title: `Moderator page ${index}`,
				username: `mod_bio_${index}`,
			});
		}
		const eleventh = await authFetch('/api/bio', {
			method: 'POST',
			jar: modJar,
			body: { title: 'Eleventh', username: 'mod_bio_10' },
		});
		expectBioFailure(eleventh, 409, API_ERROR_CODES.BIO_PAGE_LIMIT_REACHED);

		const adminJar = createJar();
		const { userId: adminId } = await createMember(adminJar, 'admin_bio');
		await setUserRole(adminId, 'admin');
		for (let index = 0; index < 11; index += 1) {
			await createBioPageForTest(adminJar, {
				title: `Administrator page ${index}`,
				username: `admin_bio_${index}`,
			});
		}
		const list = expectSuccess<{ used: number; limit: number | null }>(
			await authFetch('/api/bio/pages', { method: 'GET', jar: adminJar }),
		);
		expect(list.used).toBe(11);
		expect(list.limit).toBeNull();
	});
});
