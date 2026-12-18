import { describe, expect, it } from 'vitest';
import {
	LINK_COUNTDOWN_SECONDS,
	SHORT_CODE_ALPHABET,
	SHORT_CODE_LENGTH,
	getQuotaWindow,
	isLinkQuotaData,
	isShortCodeCandidatePath,
	matchShortLinkRootPath,
	normalizeDestinationUrl,
	type LinkQuotaData,
} from '../src/shared/links';
import {
	validateAliasField,
	validateCreateLinkForm,
	validateDestinationField,
} from '../src/lib/linkForm';
import { generateShortCode } from '../worker/links/codes';

describe('short-link configuration and helpers', () => {
	it('uses the central daily quota limits of 5 for guests and 10 for members', async () => {
		const links = await import('../src/shared/links');
		expect(links.LINK_QUOTAS.guest.dailyLimit).toBe(5);
		expect(links.LINK_QUOTAS.member.dailyLimit).toBe(10);
		expect(links.QUOTA_TIMEZONE).toBe('Asia/Bangkok');
	});

	it('computes Bangkok quota days and reset instants across Thai midnight', () => {
		const beforeMidnight = Date.parse('2026-12-16T16:59:59.000Z');
		expect(getQuotaWindow(beforeMidnight)).toEqual({
			quotaDate: '2026-12-16',
			resetAt: '2026-12-16T17:00:00.000Z',
		});

		const atMidnight = Date.parse('2026-12-16T17:00:00.000Z');
		expect(getQuotaWindow(atMidnight)).toEqual({
			quotaDate: '2026-12-17',
			resetAt: '2026-12-17T17:00:00.000Z',
		});

		expect(getQuotaWindow(Date.parse('2026-12-31T17:00:00.000Z'))).toEqual({
			quotaDate: '2027-01-01',
			resetAt: '2027-01-01T17:00:00.000Z',
		});
	});

	it('validates only complete http and https destinations', () => {
		expect(normalizeDestinationUrl('https://example.com/path?x=1#top')).toEqual({
			ok: true,
			url: 'https://example.com/path?x=1#top',
		});
		expect(normalizeDestinationUrl('  http://example.com  ')).toEqual({
			ok: true,
			url: 'http://example.com/',
		});

		for (const unsafe of [
			'javascript:alert(1)',
			'JaVaScRiPt:alert(1)',
			'data:text/html,<h1>x</h1>',
			'file:///etc/passwd',
			'ftp://example.com/file',
			'mailto:alice@example.com',
			'blob:https://example.com/id',
		]) {
			expect(normalizeDestinationUrl(unsafe), unsafe).toEqual({
				ok: false,
				code: 'UNSAFE_URL',
			});
		}

		for (const invalid of ['', 'not a url', '//example.com', 'http://', 'https://']) {
			expect(normalizeDestinationUrl(invalid), invalid).toEqual({
				ok: false,
				code: 'INVALID_URL',
			});
		}
	});

	it('generates random short codes with the configured alphabet and length', () => {
		expect(SHORT_CODE_LENGTH).toBe(7);
		expect(SHORT_CODE_ALPHABET).toMatch(/^[a-z0-9]+$/);

		const codes = new Set<string>();
		for (let index = 0; index < 200; index += 1) {
			const code = generateShortCode();
			expect(code).toHaveLength(SHORT_CODE_LENGTH);
			expect(code).toMatch(/^[a-z0-9]{7}$/);
			codes.add(code);
		}
		expect(codes.size).toBe(200);
		expect(generateShortCode(12)).toMatch(/^[a-z0-9]{12}$/);
	});

	it('identifies root short-code candidates without touching reserved routes', () => {
		expect(isShortCodeCandidatePath('/abc1234')).toBe(true);
		expect(isShortCodeCandidatePath('/my-link')).toBe(true);
		expect(isShortCodeCandidatePath('/login')).toBe(false);
		expect(isShortCodeCandidatePath('/dashboard')).toBe(false);
		expect(isShortCodeCandidatePath('/links')).toBe(false);
		expect(isShortCodeCandidatePath('/p/abc1234')).toBe(false);
		expect(isShortCodeCandidatePath('/u/alice')).toBe(false);
		expect(isShortCodeCandidatePath('/@alice')).toBe(false);
		expect(isShortCodeCandidatePath('/abc1234/extra')).toBe(false);
		expect(isShortCodeCandidatePath('/favicon.svg')).toBe(false);
	});

	it('parses countdown and explicit go paths with server-side durations', () => {
		expect(LINK_COUNTDOWN_SECONDS).toEqual({ guest: 5, member: 3 });
		expect(matchShortLinkRootPath('/abc1234')).toEqual({
			action: 'countdown',
			code: 'abc1234',
		});
		expect(matchShortLinkRootPath('/abc1234/go')).toEqual({
			action: 'go',
			code: 'abc1234',
			path: '/abc1234/go',
		});
		expect(matchShortLinkRootPath('/login')).toBeNull();
		expect(matchShortLinkRootPath('/login/go')).toBeNull();
		expect(matchShortLinkRootPath('/links/go')).toBeNull();
		expect(matchShortLinkRootPath('/abc1234/go/extra')).toBeNull();
		expect(matchShortLinkRootPath('/favicon.svg')).toBeNull();
		expect(matchShortLinkRootPath('/@alice')).toBeNull();
	});

	it('validates shortener form URLs and aliases with shared rules', () => {
		expect(validateDestinationField('')).toEqual({ path: 'url', code: 'REQUIRED' });
		expect(validateDestinationField('javascript:alert(1)')).toEqual({
			path: 'url',
			code: 'UNSAFE_URL',
		});
		expect(validateDestinationField('not a url')).toEqual({
			path: 'url',
			code: 'INVALID_URL',
		});
		expect(validateDestinationField('https://example.com')).toBeNull();

		expect(validateAliasField('')).toBeNull();
		expect(validateAliasField('ab')).toEqual({
			path: 'alias',
			code: 'TOO_SHORT',
			params: { min: 3 },
		});
		expect(validateAliasField('a'.repeat(33))).toEqual({
			path: 'alias',
			code: 'TOO_LONG',
			params: { max: 32 },
		});
		expect(validateAliasField('-bad')).toEqual({ path: 'alias', code: 'PATTERN' });
		expect(validateAliasField('login')).toEqual({ path: 'alias', code: 'RESERVED' });
		expect(validateAliasField('links')).toEqual({ path: 'alias', code: 'RESERVED' });
		expect(validateAliasField('my-link_1')).toBeNull();

		expect(validateCreateLinkForm({ url: 'https://example.com', alias: 'my-link' })).toEqual([]);
		expect(
			validateCreateLinkForm({ url: '', alias: 'login' }).map((issue) => issue.code),
		).toEqual(['REQUIRED', 'RESERVED']);
	});

	it('guards quota response payloads', () => {
		const valid: LinkQuotaData = {
			accountType: 'guest',
			membership: null,
			dailyLimit: 5,
			used: 2,
			remaining: 3,
			unlimited: false,
			quotaDate: '2026-12-16',
			resetAt: '2026-12-16T17:00:00.000Z',
		};
		expect(isLinkQuotaData(valid)).toBe(true);
		expect(isLinkQuotaData({ ...valid, accountType: 'team' })).toBe(false);
		expect(isLinkQuotaData({ ...valid, remaining: '3' })).toBe(false);
		expect(isLinkQuotaData(null)).toBe(false);
	});
});
