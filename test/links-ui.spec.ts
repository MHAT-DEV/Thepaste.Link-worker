import { createElement, type ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { LinkManager } from '../src/components/links/LinkManager';
import { QuotaIndicator } from '../src/components/links/QuotaIndicator';
import { ShortenForm } from '../src/components/links/ShortenForm';
import { translateApiError, translateValidationIssue } from '../src/i18n/apiErrors';
import { createI18nInstance } from '../src/i18n/config';
import { formatDateTime } from '../src/i18n/format';
import { API_ERROR_CODES } from '../src/shared/api';
import type { LinkQuotaData } from '../src/shared/links';

async function renderWithI18n(element: ReactNode, language: 'en' | 'th'): Promise<string> {
	const instance = createI18nInstance({ lng: language });
	await instance.changeLanguage(language);
	return renderToString(
		createElement(
			I18nextProvider,
			{ i18n: instance },
			createElement(MemoryRouter, null, element),
		),
	);
}

async function createI18n(language: 'en' | 'th') {
	const instance = createI18nInstance({ lng: language });
	await instance.changeLanguage(language);
	return instance;
}

describe('short-link UI in English and Thai', () => {
	it('renders the homepage shortener form in Thai and English', async () => {
		const thai = await renderWithI18n(createElement(ShortenForm), 'th');
		expect(thai).toContain('URL ปลายทาง');
		expect(thai).toContain('ชื่อย่อกำหนดเอง (ไม่บังคับ)');
		expect(thai).toContain('สร้างลิงก์สั้น');
		expect(thai).toContain('กำลังตรวจสอบโควตาลิงก์วันนี้');

		const english = await renderWithI18n(createElement(ShortenForm), 'en');
		expect(english).toContain('Destination URL');
		expect(english).toContain('Custom alias (optional)');
		expect(english).toContain('Create short link');
		expect(english).toContain('Checking today’s link quota');
	});

	it('renders member and guest link manager screens with translated copy', async () => {
		const thaiGuest = await renderWithI18n(createElement(LinkManager, { mode: 'auto' }), 'th');
		expect(thaiGuest).toContain('ลิงก์ผู้เยี่ยมชมของคุณ');
		expect(thaiGuest).toContain('กำลังโหลดลิงก์ของคุณ');

		const thaiMember = await renderWithI18n(createElement(LinkManager, { mode: 'member' }), 'th');
		expect(thaiMember).toContain('จัดการลิงก์ของคุณ');
		expect(thaiMember).toContain('กลับไปแดชบอร์ด');

		const englishMember = await renderWithI18n(
			createElement(LinkManager, { mode: 'member' }),
			'en',
		);
		expect(englishMember).toContain('Manage your links');
		expect(englishMember).toContain('Back to dashboard');
	});

	it('renders translated quota remaining, exhausted, and reset states', async () => {
		const thai = await createI18n('th');
		const baseQuota: LinkQuotaData = {
			accountType: 'guest',
			membership: null,
			dailyLimit: 5,
			used: 2,
			remaining: 3,
			unlimited: false,
			quotaDate: '2026-12-16',
			resetAt: '2026-12-16T17:00:00.000Z',
		};
		const remainingHtml = renderToString(
			createElement(
				I18nextProvider,
				{ i18n: thai },
				createElement(QuotaIndicator, {
					state: { status: 'ready', quota: baseQuota, errorCode: null },
					onRetry: () => undefined,
				}),
			),
		);
		expect(remainingHtml).toContain('วันนี้คุณสร้างลิงก์ได้อีก 3 จาก 5 ลิงก์');
		expect(remainingHtml).toContain('ผู้เยี่ยมชม');

		const exhaustedHtml = renderToString(
			createElement(
				I18nextProvider,
				{ i18n: thai },
				createElement(QuotaIndicator, {
					state: {
						status: 'ready',
						quota: { ...baseQuota, accountType: 'member', dailyLimit: 10, used: 10, remaining: 0 },
						errorCode: null,
					},
					onRetry: () => undefined,
				}),
			),
		);
		expect(exhaustedHtml).toContain('วันนี้คุณสร้างลิงก์ครบ 10 ลิงก์แล้ว');
		expect(exhaustedHtml).toContain('สมาชิก');

		const english = await createI18n('en');
		const englishHtml = renderToString(
			createElement(
				I18nextProvider,
				{ i18n: english },
				createElement(QuotaIndicator, {
					state: { status: 'ready', quota: baseQuota, errorCode: null },
					onRetry: () => undefined,
				}),
			),
		);
		expect(englishHtml).toContain('You can create 3 more of 5 links today.');
	});

	it('translates quota, alias, not-found, and validation errors', async () => {
		const thai = await createI18n('th');
		const resetAt = formatDateTime('2026-12-16T17:00:00.000Z', 'th', {
			dateStyle: 'medium',
			timeStyle: 'short',
		});
		const quotaError = translateApiError(thai.t, API_ERROR_CODES.DAILY_QUOTA_EXCEEDED, {
			used: 5,
			dailyLimit: 5,
			resetAt,
		});
		expect(quotaError).toContain('5');
		expect(quotaError).toContain(resetAt);
		expect(translateApiError(thai.t, API_ERROR_CODES.ALIAS_TAKEN)).toContain('ชื่อย่อ');
		expect(translateApiError(thai.t, API_ERROR_CODES.LINK_NOT_FOUND)).toContain('ลิงก์สั้น');
		expect(translateValidationIssue(thai.t, { path: 'url', code: 'UNSAFE_URL' })).toContain(
			'http://',
		);
		expect(translateValidationIssue(thai.t, { path: 'alias', code: 'RESERVED' })).toContain(
			'สงวน',
		);

		const english = await createI18n('en');
		expect(translateApiError(english.t, API_ERROR_CODES.DAILY_QUOTA_EXCEEDED, {
			used: 5,
			dailyLimit: 5,
			resetAt: 'reset soon',
		})).toContain('5/5');
		expect(translateApiError(english.t, API_ERROR_CODES.ALIAS_TAKEN)).toContain('alias');
		expect(translateValidationIssue(english.t, { path: 'url', code: 'INVALID_URL' })).toContain(
			'http://',
		);
	});
});
