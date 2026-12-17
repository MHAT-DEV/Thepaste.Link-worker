import { createElement, type ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { FeedbackForm } from '../src/components/feedback/FeedbackForm';
import { FeedbackSummaryCard } from '../src/components/feedback/FeedbackSummaryCard';
import { createI18nInstance } from '../src/i18n/config';
import { FeedbackDetailPage } from '../src/pages/feedback/FeedbackDetailPage';
import { FeedbackHomePage } from '../src/pages/feedback/FeedbackHomePage';
import { FeedbackMinePage } from '../src/pages/feedback/FeedbackMinePage';
import { FeedbackNewPage } from '../src/pages/feedback/FeedbackNewPage';
import type { FeedbackDetail, FeedbackListData, FeedbackMineData, FeedbackSummary } from '../src/shared/feedback';

async function render(
	element: ReactNode,
	language: 'en' | 'th' = 'en',
	path = '/feedback',
): Promise<string> {
	const instance = createI18nInstance({ lng: language });
	await instance.changeLanguage(language);
	return renderToString(
		createElement(
			I18nextProvider,
			{ i18n: instance },
			createElement(MemoryRouter, { initialEntries: [path] }, element),
		),
	);
}

const SUMMARY: FeedbackSummary = {
	reference: 'FB-ABCDEFGH12',
	title: 'Alpha public feedback title',
	category: 'BUG_REPORT',
	status: 'PLANNED',
	priority: 'HIGH',
	labels: ['text-sharing'],
	visibility: 'public',
	createdAt: '2026-12-17T00:00:00.000Z',
	updatedAt: '2026-12-17T01:00:00.000Z',
	helpfulCount: 3,
	commentCount: 2,
};

const LIST: FeedbackListData = {
	items: [SUMMARY],
	page: 1,
	pageSize: 20,
	total: 1,
	totalPages: 1,
	sort: 'newest',
};

const PUBLIC_DETAIL: FeedbackDetail = {
	...SUMMARY,
	description: 'Public **description** with <script>alert(1)</script> and [bad](javascript:alert(1)) [good](https://example.com).',
	reproductionSteps: '1. Open\n2. Click',
	expectedBehavior: 'Expected behavior',
	actualBehavior: 'Actual behavior',
	resolutionSummary: 'Planned resolution summary',
	hasVoted: false,
	isOwner: false,
	canModerate: false,
	comments: [
		{
			id: 'comment_12345678',
			parentCommentId: null,
			body: 'Comment with **markdown** and <img src=x onerror=alert(1)>',
			authorType: 'guest',
			isOwn: false,
			createdAt: '2026-12-17T02:00:00.000Z',
			updatedAt: '2026-12-17T02:00:00.000Z',
		},
		{
			id: 'comment_87654321',
			parentCommentId: 'comment_12345678',
			body: 'Reply comment',
			authorType: 'member',
			isOwn: false,
			createdAt: '2026-12-17T03:00:00.000Z',
			updatedAt: '2026-12-17T03:00:00.000Z',
		},
	],
	statusHistory: [
		{
			fromStatus: null,
			toStatus: 'OPEN',
			fromPriority: null,
			toPriority: 'NORMAL',
			createdAt: '2026-12-17T00:00:00.000Z',
		},
		{
			fromStatus: 'OPEN',
			toStatus: 'PLANNED',
			fromPriority: 'NORMAL',
			toPriority: 'HIGH',
			createdAt: '2026-12-17T01:00:00.000Z',
		},
	],
};

describe('Feedback Centre UI', () => {
	it('renders the public feedback overview, filters, cards, and private-data-safe summaries', async () => {
		const html = await render(createElement(FeedbackHomePage, { initialData: LIST }), 'en');
		expect(html).toContain('Feedback Centre');
		expect(html).toContain('Search feedback');
		expect(html).toContain('All categories');
		expect(html).toContain('All statuses');
		expect(html).toContain('All priorities');
		expect(html).toContain('Most discussed');
		expect(html).toContain('href="/feedback/new"');
		expect(html).toContain('href="/feedback/mine"');
		expect(html).toContain('Alpha public feedback title');
		expect(html).toContain('FB-ABCDEFGH12');
		expect(html).toContain('Planned');
		expect(html).toContain('High');
		expect(html).toContain('text-sharing');
		expect(html).toContain('Helpful: 3');
		expect(html).toContain('Comments: 2');
		expect(html).not.toContain('reporter@example.com');

		const thai = await render(createElement(FeedbackHomePage, { initialData: LIST }), 'th');
		expect(thai).toContain('ศูนย์ข้อเสนอแนะ');
		expect(thai).toContain('ค้นหาข้อเสนอแนะ');
		expect(thai).toContain('ส่งข้อเสนอแนะ');
		expect(thai).toContain('ข้อเสนอแนะของฉัน');
	});

	it('renders the submission form with conditional fields and no mandatory contact email', async () => {
		const bugForm = await render(createElement(FeedbackNewPage), 'en', '/feedback/new');
		expect(bugForm).toContain('Submit feedback');
		expect(bugForm).toContain('Do not include sensitive information');
		expect(bugForm).toContain('Never include passwords');
		expect(bugForm).toContain('Bug Report');
		expect(bugForm).toContain('Feature Request');
		expect(bugForm).toContain('Service Request');
		expect(bugForm).toContain('General Feedback');
		expect(bugForm).toContain('Reproduction steps (optional)');
		expect(bugForm).toContain('Expected behavior');
		expect(bugForm).toContain('Actual behavior');
		expect(bugForm).toContain('Browser');
		expect(bugForm).toContain('Operating system');
		expect(bugForm).toContain('Device');
		expect(bugForm).toContain('Evidence URLs (optional)');
		expect(bugForm).toContain('Contact email (optional)');
		expect(bugForm).not.toMatch(/id="[^"]*"[^>]*required[^>]*type="email"/);
		expect(bugForm).toContain('<option value="private" selected="">Private</option>');
		expect(bugForm).toContain('Markdown is rendered safely');

		const generalForm = await render(
			createElement(FeedbackForm, { initial: { category: 'GENERAL_FEEDBACK' } }),
			'en',
		);
		expect(generalForm).toContain('Detailed description');
		expect(generalForm).not.toContain('Reproduction steps (optional)');
		expect(generalForm).not.toContain('Browser');
		expect(generalForm).not.toContain('Operating system');

		const featureForm = await render(
			createElement(FeedbackForm, { initial: { category: 'FEATURE_REQUEST' } }),
			'en',
		);
		expect(featureForm).toContain('Expected behavior');
		expect(featureForm).not.toContain('Reproduction steps (optional)');
		expect(featureForm).not.toContain('Actual behavior');

		const thai = await render(createElement(FeedbackForm), 'th');
		expect(thai).toContain('ส่งข้อเสนอแนะ');
		expect(thai).toContain('อย่าใส่ข้อมูลอ่อนไหว');
		expect(thai).toContain('อีเมลติดต่อ (ไม่บังคับ)');
	});

	it('renders feedback details, status history, comments/replies, and safely escapes markdown content', async () => {
		const html = await render(
			createElement(
				Routes,
				null,
				createElement(Route, {
					path: '/feedback/:reference',
					element: createElement(FeedbackDetailPage, { initialDetail: PUBLIC_DETAIL }),
				}),
			),
			'en',
			`/feedback/${PUBLIC_DETAIL.reference}`,
		);
		expect(html).toContain('Alpha public feedback title');
		expect(html).toContain('FB-ABCDEFGH12');
		expect(html).toContain('Status history');
		expect(html).toContain('Status: Open → Planned');
		expect(html).toContain('Discussion');
		expect(html).toContain('Comment with <strong>markdown</strong>');
		expect(html).toContain('Reply comment');
		expect(html).toContain('aria-pressed="false"');
		expect(html).toContain('Planned resolution summary');
		expect(html).not.toContain('<script>alert(1)</script>');
		expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
		expect(html).not.toMatch(/href="javascript:/i);
		expect(html).toContain('href="https://example.com/"');
		expect(html).not.toContain('reporter@example.com');
		expect(html).not.toContain('https://example.com/evidence');
		expect(html).not.toContain('Firefox 128');

		const ownerDetail: FeedbackDetail = {
			...PUBLIC_DETAIL,
			isOwner: true,
			contactEmail: 'owner@example.com',
			evidenceUrls: ['https://example.com/evidence.png'],
			browserInfo: 'Firefox 128',
			osInfo: 'Linux',
			deviceInfo: 'Laptop',
			submitterType: 'member',
		};
		const ownerHtml = await render(
			createElement(
				Routes,
				null,
				createElement(Route, {
					path: '/feedback/:reference',
					element: createElement(FeedbackDetailPage, { initialDetail: ownerDetail }),
				}),
			),
			'en',
			`/feedback/${ownerDetail.reference}`,
		);
		expect(ownerHtml).toContain('owner@example.com');
		expect(ownerHtml).toContain('https://example.com/evidence.png');
		expect(ownerHtml).toContain('Firefox 128');
		expect(ownerHtml).toContain('Edit feedback');
		expect(ownerHtml).toContain('You are the submitter');
	});

	it('renders my feedback for guests and the no-identity state', async () => {
		const guestData: FeedbackMineData = {
			...LIST,
			accountType: 'guest',
			items: [{ ...SUMMARY, visibility: 'private', title: 'My private feedback' }],
		};
		const guestHtml = await render(createElement(FeedbackMinePage, { initialData: guestData }), 'en');
		expect(guestHtml).toContain('My feedback');
		expect(guestHtml).toContain('My private feedback');
		expect(guestHtml).toContain('Private');
		expect(guestHtml).toContain('Guest feedback is tied to this browser cookie.');

		const noneHtml = await render(
			createElement(FeedbackMinePage, {
				initialData: {
					items: [],
					page: 1,
					pageSize: 20,
					total: 0,
					totalPages: 0,
					sort: 'newest',
					accountType: 'none',
				},
			}),
			'en',
		);
		expect(noneHtml).toContain('No identity found');
		expect(noneHtml).toContain('Submit feedback');
	});

	it('renders summary cards with visibility and category metadata', async () => {
		const html = await render(
			createElement(FeedbackSummaryCard, { item: { ...SUMMARY, visibility: 'private' }, showVisibility: true }),
			'en',
		);
		expect(html).toContain('Bug Report');
		expect(html).toContain('Private');
		expect(html).toContain('Alpha public feedback title');
	});
});
