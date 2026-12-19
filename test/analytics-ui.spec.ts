import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { describe, expect, it } from 'vitest';
import {
	AnalyticsDelayNotice,
	AnalyticsReportView,
} from '../src/components/analytics/AnalyticsReportView';
import { createI18nInstance } from '../src/i18n/config';
import { formatAnalyticsTimestamp, type AnalyticsReport } from '../src/shared/analytics';
import analyticsPageSource from '../src/pages/DashboardAnalyticsPage.tsx?raw';
import adminAnalyticsPageSource from '../src/pages/DashboardSystemAnalyticsPage.tsx?raw';
import itemPanelSource from '../src/components/analytics/ItemAnalyticsPanel.tsx?raw';

const REPORT: AnalyticsReport = {
	generatedAt: '2026-12-19T09:00:00.000Z',
	cutoff: '2026-12-18T09:00:00.000Z',
	latestEventAt: '2026-12-18T08:30:00.000Z',
	period: '30d',
	range: {
		from: '2026-11-18T09:00:00.000Z',
		to: '2026-12-18T09:00:00.000Z',
		fromDay: '2026-11-18',
		toDay: '2026-12-18',
		timezone: 'Asia/Bangkok',
	},
	delayHours: 24,
	totals: {
		views: 42,
		uniqueVisitors: 17,
		shortLinkViews: 20,
		pasteViews: 12,
		bioViews: 10,
		bioLinkClicks: 5,
		viewsToday: 3,
		viewsThisWeek: 14,
		viewsThisMonth: 30,
	},
	timeseries: [
		{ day: '2026-12-16', views: 10, uniqueVisitors: 5 },
		{ day: '2026-12-17', views: 20, uniqueVisitors: 8 },
	],
	byContentType: [{ key: 'short_link', views: 20 }],
	devices: [{ key: 'desktop', views: 30 }],
	browsers: [{ key: 'chrome', views: 25 }],
	operatingSystems: [{ key: 'windows', views: 22 }],
	countries: [{ key: 'TH', views: 28 }],
	referrers: [{ key: 'direct', views: 15 }],
	topContent: [
		{ contentType: 'short_link', id: 'link-1', label: 'abc1234', views: 9 },
	],
	bioPerformance: [
		{ id: 'bio-1', username: 'alice', title: 'Studio', views: 8, linkClicks: 3 },
	],
};

async function renderReport(report: AnalyticsReport, language: 'en' | 'th' = 'en') {
	const i18n = createI18nInstance({ lng: language });
	await i18n.changeLanguage(language);
	return renderToString(
		createElement(I18nextProvider, { i18n }, createElement(AnalyticsReportView, { report })),
	);
}

describe('delayed analytics interface', () => {
	it('labels the report as delayed and shows the cutoff and selected period', async () => {
		const html = await renderReport(REPORT);
		expect(html).toContain('Statistics are delayed by 24 hours.');
		expect(html).toContain('Last 30 days');
		expect(html).toContain('2026-11-18 → 2026-12-18 (Asia/Bangkok)');
		expect(html).toContain(
			formatAnalyticsTimestamp(REPORT.cutoff, 'en', { dateStyle: 'medium', timeStyle: 'short' }),
		);
	});

	it('renders every required overview card', async () => {
		const html = await renderReport(REPORT);
		for (const label of [
			'Total views',
			'Approximate unique visitors',
			'Short URL views',
			'Text Sharing views',
			'Bio Page views',
			'Bio link clicks',
			'Views today',
			'Views this week',
			'Views this month',
		]) {
			expect(html).toContain(label);
		}
	});

	it('renders charts, top content, and bio performance from the report', async () => {
		const html = await renderReport(REPORT);
		expect(html).toContain('Views over time');
		expect(html).toContain('Unique visitors over time');
		expect(html).toContain('Traffic by content type');
		expect(html).toContain('Device distribution');
		expect(html).toContain('Referrer sources');
		expect(html).toContain('Country distribution');
		expect(html).toContain('abc1234');
		expect(html).toContain('@alice');
	});

	it('shows honest empty states instead of fabricated values', async () => {
		const empty: AnalyticsReport = {
			...REPORT,
			totals: {
				views: 0,
				uniqueVisitors: 0,
				shortLinkViews: 0,
				pasteViews: 0,
				bioViews: 0,
				bioLinkClicks: 0,
				viewsToday: 0,
				viewsThisWeek: 0,
				viewsThisMonth: 0,
			},
			timeseries: [],
			byContentType: [],
			devices: [],
			browsers: [],
			operatingSystems: [],
			countries: [],
			referrers: [],
			topContent: [],
			bioPerformance: [],
		};
		const html = await renderReport(empty);
		expect(html).toContain('No eligible data in this period yet.');
		expect(html).toContain('No eligible content in this period yet.');
		expect(html).not.toMatch(/\d+%/);
	});

	it('localizes the delay notice in Thai', async () => {
		const i18n = createI18nInstance({ lng: 'th' });
		await i18n.changeLanguage('th');
		const html = renderToString(
			createElement(
				I18nextProvider,
				{ i18n },
				createElement(AnalyticsDelayNotice, {
					cutoff: REPORT.cutoff,
					rangeLabel: '30 วันล่าสุด',
				}),
			),
		);
		expect(html).toContain('สถิติล่าช้า 24 ชั่วโมง');
	});

	it('contains no real-time or polling infrastructure', () => {
		for (const source of [analyticsPageSource, adminAnalyticsPageSource, itemPanelSource]) {
			expect(source).not.toMatch(/setInterval|setTimeout|EventSource|WebSocket|socket\.io/);
		}
	});
});
