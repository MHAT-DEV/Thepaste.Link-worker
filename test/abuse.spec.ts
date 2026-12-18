import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { TURNSTILE_RESPONSE_HEADER } from '../src/shared/abuse';
import { API_ERROR_CODES } from '../src/shared/api';
import { PASTE_RATE_LIMITS } from '../src/shared/pastes';
import { deriveRequestSignals, normalizeNetworkAddress } from '../worker/abuse/signals';
import { verifyTurnstile } from '../worker/abuse/turnstile';
import { sha256Hex } from '../worker/auth/tokens';
import { GUEST_COOKIE_NAME, type LinkQuotaData } from '../src/shared/links';
import { authFetch, BASE_URL, createJar, DEFAULT_TEST_IP } from './helpers/auth';
import { createBioPageForTest, bioFetch, expectBioFailure } from './helpers/bio';
import {
	createLinkForTest,
	expectFailure,
	expectSuccess,
	initGuest,
	resetLinkData,
} from './helpers/links';
import { createPasteForTest } from './helpers/pastes';

const OTHER_IP = '198.51.100.20';

async function createGuestJar(ip = DEFAULT_TEST_IP): Promise<Map<string, string>> {
	const jar = createJar();
	await initGuest(jar, ip);
	return jar;
}

async function readQuota(jar: Map<string, string>, ip = DEFAULT_TEST_IP): Promise<LinkQuotaData> {
	const result = await authFetch('/api/links/quota', { method: 'GET', jar, ip });
	return expectSuccess<LinkQuotaData>(result);
}

async function createOk(jar: Map<string, string>, url: string, ip = DEFAULT_TEST_IP) {
	const result = await createLinkForTest(jar, { url }, { ip });
	const link = expectSuccess<{ id: string }>(result);
	expect(result.response.status).toBe(201);
	return link;
}

async function seedPasteIpLimit(ip: string): Promise<void> {
	const signals = await deriveRequestSignals(
		new Request(`${BASE_URL}/api/pastes`, { headers: { 'CF-Connecting-IP': ip } }),
		env,
	);
	const nowSeconds = Math.floor(Date.now() / 1000);
	await env.DB.prepare(
		`INSERT INTO auth_rate_limits (key, action, attempt_count, window_started_at, updated_at)
		 VALUES (?, 'paste_create', ?, ?, ?)
		 ON CONFLICT(key) DO UPDATE SET
			attempt_count = excluded.attempt_count,
			window_started_at = excluded.window_started_at,
			updated_at = excluded.updated_at`,
	)
		.bind(
			`paste_create:ip:${signals.ipKey}`,
			PASTE_RATE_LIMITS.create.limit,
			nowSeconds,
			new Date().toISOString(),
		)
		.run();
}

beforeEach(async () => {
	await resetLinkData();
	await env.DB.prepare('DELETE FROM pastes').run();
});

describe('guest identity reset resistance', () => {
	it('does not restore Short URL quota when the guest cookie is cleared', async () => {
		const first = await createGuestJar();
		for (let index = 0; index < 5; index += 1) {
			await createOk(first, `https://example.com/reset/${index}`);
		}

		// A new browser/incognito jar has no cookie but the same network.
		const second = await createGuestJar();
		expect(await readQuota(second)).toMatchObject({ used: 5, remaining: 0 });

		const rejected = await createLinkForTest(second, {
			url: 'https://example.com/reset/after-clear',
		});
		expectFailure(rejected, 429, API_ERROR_CODES.DAILY_QUOTA_EXCEEDED);
		const count = await env.DB.prepare('SELECT COUNT(*) AS count FROM short_links').first<{
			count: number;
		}>();
		expect(count?.count).toBe(5);
	});

	it('carries quota through repeated identity rotation without exceeding the daily limit', async () => {
		const first = await createGuestJar();
		await createOk(first, 'https://example.com/rotation/first');

		const second = await createGuestJar();
		const third = await createGuestJar();
		expect((await readQuota(second)).used).toBeGreaterThanOrEqual(1);
		expect((await readQuota(third)).used).toBeGreaterThanOrEqual(1);

		const registry = await env.DB.prepare(
			'SELECT guest_key_hash, ip_key, network_key, restricted_until FROM guest_identity_registry ORDER BY first_seen_at ASC',
		).all<{
			guest_key_hash: string;
			ip_key: string;
			network_key: string;
			restricted_until: string | null;
		}>();
		expect(registry.results).toHaveLength(3);
		for (const row of registry.results) {
			expect(row.guest_key_hash).toMatch(/^[0-9a-f]{64}$/);
			expect(row.ip_key).toMatch(/^[0-9a-f]{64}$/);
			expect(row.network_key).toMatch(/^[0-9a-f]{64}$/);
		}
		expect(registry.results.slice(1).every((row) => row.restricted_until !== null)).toBe(true);
	});

	it('keeps one identity quota when only the IP changes', async () => {
		const jar = await createGuestJar();
		await createOk(jar, 'https://example.com/ip-change/first');
		expect((await readQuota(jar, OTHER_IP)).used).toBe(1);

		// A truly different network is not merged into the first network's quota.
		const otherNetwork = await createGuestJar(OTHER_IP);
		expect((await readQuota(otherNetwork, OTHER_IP)).used).toBe(0);
	});

	it('does not penalize separate users who already hold cookies on a shared network', async () => {
		const first = await createGuestJar();
		const second = await createGuestJar();
		for (let index = 0; index < 5; index += 1) {
			await createOk(first, `https://example.com/shared/${index}`);
		}
		expect(await readQuota(second)).toMatchObject({ used: 0, remaining: 5 });
		await createOk(second, 'https://example.com/shared/second-user');
		expect((await readQuota(second)).used).toBe(1);
	});

	it('keeps quota consistent when reset identities are minted concurrently', async () => {
		const first = await createGuestJar();
		await createOk(first, 'https://example.com/concurrent/first');

		const second = createJar();
		const third = createJar();
		await Promise.all([initGuest(second), initGuest(third)]);
		expect((await readQuota(second)).used).toBeGreaterThanOrEqual(1);
		expect((await readQuota(third)).used).toBeGreaterThanOrEqual(1);
	});
});

describe('Bio and Text Sharing reset resistance', () => {
	it('blocks a new guest Bio identity after a recent guest page', async () => {
		const first = await createGuestJar();
		await createBioPageForTest(first, { title: 'First page', username: 'abuse_bio_one' });

		const second = await createGuestJar();
		const result = await bioFetch('/api/bio', {
			method: 'POST',
			jar: second,
			body: { title: 'Second page', username: 'abuse_bio_two' },
		});
		expectBioFailure(result, 429, API_ERROR_CODES.RATE_LIMITED);
		const count = await env.DB.prepare('SELECT COUNT(*) AS count FROM guest_bio_pages').first<{
			count: number;
		}>();
		expect(count?.count).toBe(1);
	});

	it('keeps the per-IP Text Sharing rate limit after a cookie reset', async () => {
		const first = await createGuestJar();
		await createPasteForTest(first, { content: 'first paste' });
		await seedPasteIpLimit(DEFAULT_TEST_IP);

		const second = await createGuestJar();
		const result = await createPasteForTest(second, { content: 'second paste' });
		expectFailure(result, 429, API_ERROR_CODES.RATE_LIMITED);
	});
});

describe('privacy-conscious abuse signals', () => {
	it('derives keyed HMAC pseudonyms instead of storing the raw address', async () => {
		const request = new Request(`${BASE_URL}/`, {
			headers: { 'CF-Connecting-IP': DEFAULT_TEST_IP },
		});
		const first = await deriveRequestSignals(request, env);
		const repeat = await deriveRequestSignals(request, env);
		const other = await deriveRequestSignals(
			new Request(`${BASE_URL}/`, { headers: { 'CF-Connecting-IP': OTHER_IP } }),
			env,
		);
		expect(first).toEqual(repeat);
		expect(first.ipKey).toMatch(/^[0-9a-f]{64}$/);
		expect(first.networkKey).toMatch(/^[0-9a-f]{64}$/);
		expect(first.ipKey).not.toContain(DEFAULT_TEST_IP);
		expect(first.networkKey).not.toContain(DEFAULT_TEST_IP);
		expect(other.ipKey).not.toBe(first.ipKey);
		expect(normalizeNetworkAddress(DEFAULT_TEST_IP)).toBe('203.0.113.0/24');
		expect(normalizeNetworkAddress('2001:db8:1234:5678::1')).toBe('2001:db8:1234:5678::/64');
	});

	it('logs reset reasons with HMAC-only fields and keeps the abuse indexes', async () => {
		const first = await createGuestJar();
		await createOk(first, 'https://example.com/logged/first');
		const second = await createGuestJar();
		const secondHash = await sha256Hex(second.get(GUEST_COOKIE_NAME) ?? '');

		const event = await env.DB.prepare(
			`SELECT event_type, ip_key, network_key, guest_key_hash, risk_score, details
			 FROM abuse_events WHERE guest_key_hash = ? LIMIT 1`,
		)
			.bind(secondHash)
			.first<{
				event_type: string;
				ip_key: string;
				network_key: string;
				guest_key_hash: string;
				risk_score: number;
				details: string;
			}>();
		expect(event?.event_type).toBe('guest_identity_reset_suspected');
		expect(event?.risk_score).toBeGreaterThanOrEqual(3);
		expect(event?.ip_key).not.toBe(DEFAULT_TEST_IP);
		expect(event?.details).not.toContain(DEFAULT_TEST_IP);
		expect(JSON.parse(event?.details ?? '{}')).toMatchObject({ carryoverUsed: 1 });

		const indexes = await env.DB.prepare(
			`SELECT name FROM sqlite_master
			 WHERE type = 'index' AND tbl_name IN ('guest_identity_registry', 'abuse_events')`,
		).all<{ name: string }>();
		const names = new Set((indexes.results ?? []).map((row) => row.name));
		expect(names).toContain('idx_guest_identity_registry_network_seen');
		expect(names).toContain('idx_guest_identity_registry_ip_seen');
		expect(names).toContain('idx_abuse_events_network_created');
		expect(names).toContain('idx_abuse_events_guest_created');
	});
});

describe('optional Turnstile verification', () => {
	it('stays disabled without a secret and verifies a token when configured', async () => {
		const request = new Request(`${BASE_URL}/api/bio`, {
			headers: {
				'CF-Connecting-IP': DEFAULT_TEST_IP,
				[TURNSTILE_RESPONSE_HEADER]: 'test-token',
			},
		});
		expect(await verifyTurnstile(request, env)).toBe(false);

		const originalFetch = globalThis.fetch;
		let called = false;
		globalThis.fetch = (async () => {
			called = true;
			return new Response(JSON.stringify({ success: true }), {
				status: 200,
				headers: { 'content-type': 'application/json' },
			});
		}) as typeof fetch;
		try {
			const configured = { TURNSTILE_SECRET_KEY: 'test-secret' } as unknown as Env;
			expect(await verifyTurnstile(request, configured)).toBe(true);
			expect(called).toBe(true);
		} finally {
			globalThis.fetch = originalFetch;
		}
	});
});
