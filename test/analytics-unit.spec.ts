import { describe, expect, it } from 'vitest';
import {
	ANALYTICS_DELAY_MS,
	bangkokDayKey,
	formatAnalyticsTimestamp,
	parseBangkokDateStart,
	resolveAnalyticsWindow,
	startOfBangkokDay,
	startOfBangkokMonth,
	startOfBangkokWeek,
} from '../src/shared/analytics';
import {
	classifyAnalyticsRequest,
	classifyBrowser,
	classifyDevice,
	classifyOperatingSystem,
	normalizeReferrer,
} from '../worker/analytics/userAgent';
import { isWithinAnalyticsDelay } from '../worker/analytics/service';

function request(headers: Record<string, string> = {}, method = 'GET'): Request {
	return new Request('https://thepaste.link/u/example', { method, headers });
}

describe('analytics window and 24-hour cutoff', () => {
	const now = Date.UTC(2026, 0, 15, 17, 30, 0); // 2026-01-16 00:30 Asia/Bangkok

	it('caps every preset period at exactly now - 24 hours', () => {
		for (const period of ['7d', '30d', '90d'] as const) {
			const result = resolveAnalyticsWindow({ period }, now);
			expect(result.ok).toBe(true);
			if (!result.ok) continue;
			expect(result.window.to).toBe(new Date(now - ANALYTICS_DELAY_MS).toISOString());
			expect(result.window.cutoff).toBe(result.window.to);
			expect(Date.parse(result.window.to)).toBe(now - ANALYTICS_DELAY_MS);
		}
	});

	it('treats the cutoff as inclusive and the next millisecond as excluded', () => {
		const cutoff = now - ANALYTICS_DELAY_MS;
		expect(isWithinAnalyticsDelay(cutoff, now)).toBe(false);
		expect(isWithinAnalyticsDelay(cutoff + 1, now)).toBe(true);
		expect(isWithinAnalyticsDelay(cutoff - 1, now)).toBe(false);
	});

	it('clamps custom ranges to the cutoff and never lets parameters override it', () => {
		const result = resolveAnalyticsWindow(
			{ period: 'custom', from: '2026-01-15', to: '2026-01-16' },
			now,
		);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.window.to).toBe(new Date(now - ANALYTICS_DELAY_MS).toISOString());

		// Extra parameters are not part of the contract and cannot move the cutoff.
		const overridden = resolveAnalyticsWindow(
			{
				period: '7d',
				from: '2000-01-01',
				to: '2000-01-02',
				...( { cutoff: '2999-01-01', now: '2999-01-01' } as object),
			},
			now,
		);
		expect(overridden).toEqual(resolveAnalyticsWindow({ period: '7d' }, now));
	});

	it('rejects invalid periods, invalid dates, and ranges longer than 90 days', () => {
		expect(resolveAnalyticsWindow({ period: '1y' }, now)).toMatchObject({ ok: false, code: 'INVALID_PERIOD' });
		expect(
			resolveAnalyticsWindow({ period: 'custom', from: '2026-02-31', to: '2026-03-02' }, now),
		).toMatchObject({ ok: false, code: 'INVALID_DATE_RANGE' });
		expect(
			resolveAnalyticsWindow({ period: 'custom', from: '2026-01-01', to: '2026-06-01' }, now),
		).toMatchObject({ ok: false, code: 'RANGE_TOO_LONG' });
	});

	it('marks a range that lies entirely inside the excluded 24 hours as empty', () => {
		const result = resolveAnalyticsWindow(
			{ period: 'custom', from: '2026-01-16', to: '2026-01-16' },
			now,
		);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.window.empty).toBe(true);
	});

	it('uses Bangkok calendar boundaries without daylight saving', () => {
		expect(bangkokDayKey(now)).toBe('2026-01-16');
		expect(startOfBangkokDay(now)).toBe(Date.UTC(2026, 0, 15, 17, 0, 0));
		expect(startOfBangkokMonth(now)).toBe(Date.UTC(2025, 11, 31, 17, 0, 0));
		// 2026-01-16 is a Friday, so the Monday-based week starts on 2026-01-12.
		expect(startOfBangkokWeek(now)).toBe(Date.UTC(2026, 0, 11, 17, 0, 0));
		expect(parseBangkokDateStart('2026-01-16')).toBe(Date.UTC(2026, 0, 15, 17, 0, 0));
		expect(parseBangkokDateStart('2026-13-01')).toBeNull();
	});

	it('formats timestamps in Asia/Bangkok', () => {
		const formatted = formatAnalyticsTimestamp('2026-01-15T17:30:00.000Z', 'en-GB', {
			dateStyle: 'short',
			timeStyle: 'short',
		});
		expect(formatted).toContain('16/01/2026');
	});
});

describe('analytics request classification', () => {
	it('accepts normal browser requests and buckets device, browser, and OS', () => {
		const desktop = classifyAnalyticsRequest(
			request({
				'user-agent':
					'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0',
			}),
		);
		expect(desktop).toMatchObject({
			eligible: true,
			device: 'desktop',
			browser: 'edge',
			os: 'windows',
		});

		const iphone = classifyAnalyticsRequest(
			request({
				'user-agent':
					'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
			}),
		);
		expect(iphone).toMatchObject({ eligible: true, device: 'mobile', browser: 'safari', os: 'ios' });

		const androidTablet = classifyAnalyticsRequest(
			request({
				'user-agent':
					'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
			}),
		);
		expect(androidTablet).toMatchObject({ eligible: true, device: 'tablet', browser: 'chrome', os: 'android' });

		expect(classifyDevice('')).toBe('other');
		expect(classifyBrowser('weird-agent')).toBe('other');
		expect(classifyOperatingSystem('weird-agent')).toBe('other');
	});

	it('excludes bots, crawlers, prefetches, and non-GET requests', () => {
		expect(
			classifyAnalyticsRequest(
				request({ 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' }),
			),
		).toMatchObject({ eligible: false, reason: 'bot' });
		expect(
			classifyAnalyticsRequest(
				request({ 'user-agent': 'Mozilla/5.0', 'sec-purpose': 'prefetch;prerender' }),
			),
		).toMatchObject({ eligible: false, reason: 'prefetch' });
		expect(
			classifyAnalyticsRequest(request({ 'user-agent': 'Mozilla/5.0' }, 'POST')),
		).toMatchObject({ eligible: false, reason: 'method' });
		expect(
			classifyAnalyticsRequest(
				request({ 'user-agent': 'WhatsApp/2.23 in-app browser Mozilla/5.0' }),
			).eligible,
		).toBe(true);
	});

	it('reduces referrers to bounded host buckets', () => {
		expect(normalizeReferrer(null)).toBe('direct');
		expect(normalizeReferrer('not a url')).toBe('direct');
		expect(normalizeReferrer('https://www.facebook.com/some/path?q=1')).toBe('facebook.com');
		expect(normalizeReferrer('http://Sub.Example.COM:8080/x')).toBe('sub.example.com');
		expect(normalizeReferrer('https://thepaste.link/dashboard', 'https://thepaste.link')).toBe(
			'internal',
		);
	});
});
