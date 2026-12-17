import { createElement, type ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { PasteComposer } from '../src/components/pastes/PasteComposer';
import { PasteContent } from '../src/components/pastes/PasteContent';
import { PasteDetailView } from '../src/components/pastes/PasteDetailView';
import { PasteManager } from '../src/components/pastes/PasteManager';
import { translateApiError, translateValidationIssue } from '../src/i18n/apiErrors';
import { createI18nInstance } from '../src/i18n/config';
import { PublicPastePage } from '../src/pages/PublicPastePage';
import { API_ERROR_CODES } from '../src/shared/api';
import type { PasteData, PasteListData } from '../src/shared/pastes';

const CREATED_AT = '2026-12-16T12:00:00.000Z';

function paste(overrides: Partial<PasteData> = {}): PasteData {
	return {
		id: 'AbCdEf1234',
		title: 'Release notes',
		content: 'hello world',
		contentType: 'plain',
		syntaxLanguage: 'plaintext',
		visibility: 'unlisted',
		createdAt: CREATED_AT,
		updatedAt: CREATED_AT,
		expiresAt: null,
		isOwner: false,
		passwordProtected: false,
		...overrides,
	};
}

function summary(
	overrides: Partial<PasteListData['pastes'][number]> = {},
): PasteListData['pastes'][number] {
	return {
		id: 'AbCdEf1234',
		title: 'Release notes',
		contentType: 'plain',
		syntaxLanguage: 'plaintext',
		visibility: 'unlisted',
		createdAt: CREATED_AT,
		updatedAt: CREATED_AT,
		expiresAt: null,
		isExpired: false,
		passwordProtected: false,
		...overrides,
	};
}

async function renderWithI18n(
	element: ReactNode,
	language: 'en' | 'th',
	options: { path?: string; routePath?: string } = {},
): Promise<string> {
	const instance = createI18nInstance({ lng: language });
	await instance.changeLanguage(language);
	const routed = options.routePath
		? createElement(
				Routes,
				null,
				createElement(Route, { path: options.routePath, element }),
			)
		: element;
	return renderToString(
		createElement(
			I18nextProvider,
			{ i18n: instance },
			createElement(
				MemoryRouter,
				{ initialEntries: [options.path ?? '/'] },
				routed,
			),
		),
	);
}

describe('paste content rendering safety', () => {
	it('renders plain and code content as escaped text with no executable markup', async () => {
		const source = '<script>alert("xss")</script>\n<img src=x onerror=alert(1)>';
		const plain = await renderWithI18n(
			createElement(PasteContent, {
				content: source,
				contentType: 'plain',
				syntaxLanguage: 'plaintext',
			}),
			'en',
		);
		expect(plain).not.toContain('<script>alert');
		expect(plain).not.toContain('<img src=x');
		expect(plain).toContain('&lt;');
		expect(plain).toContain('script');
		expect(plain).toContain('alert');

		const code = await renderWithI18n(
			createElement(PasteContent, {
				content: 'const x = "<script>alert(1)</script>";',
				contentType: 'code',
				syntaxLanguage: 'typescript',
			}),
			'en',
		);
		expect(code).not.toContain('<script>');
		expect(code).toContain('paste-code-view');
		expect(code).toContain('paste-line-number');
		expect(code).toContain('aria-label="typescript"');
		expect(code).toContain('const');
	});

	it('renders Markdown with raw HTML disabled, images as text, and unsafe links blocked', async () => {
		const content = [
			'# Heading',
			'',
			'<script>alert(1)</script>',
			'<img src=x onerror=alert(1)>',
			'',
			'[unsafe](javascript:alert(1)) [blocked](/relative/path) [safe](https://example.com/path)',
			'',
			'![tracker](https://evil.example/pixel.png)',
			'',
			'```html',
			'<b>fenced</b>',
			'```',
		].join('\n');
		const html = await renderWithI18n(
			createElement(PasteContent, {
				content,
				contentType: 'markdown',
				syntaxLanguage: 'markdown',
			}),
			'en',
		);

		expect(html).not.toContain('<script>alert(1)</script>');
		expect(html).not.toContain('<img src=x');
		expect(html).not.toContain('href="javascript:');
		expect(html).not.toContain('<img');
		expect(html).not.toContain('<b>fenced</b>');
		expect(html).toContain('&lt;script&gt;');
		expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
		expect(html).toContain('paste-md-blocked-link');
		expect(html).toContain('href="https://example.com/path"');
		expect(html).toContain('target="_blank"');
		expect(html).toContain('rel="noopener noreferrer nofollow"');
		expect(html).toContain('paste-md-image-fallback');
		expect(html).toContain('tracker');
		expect(html).toContain('paste-md-h1');
	});
});

describe('paste detail and public paste pages', () => {
	it('renders owner private/expired paste metadata and hides owner management from visitors', async () => {
		const ownerHtml = await renderWithI18n(
			createElement(PasteDetailView, {
				paste: paste({
					title: 'Secret plan',
					content: 'classified',
					visibility: 'private',
					expiresAt: '2020-01-01T00:00:00.000Z',
					isOwner: true,
				}),
			}),
			'en',
		);
		expect(ownerHtml).toContain('Secret plan');
		expect(ownerHtml).toContain('https://thepaste.link/p/AbCdEf1234');
		expect(ownerHtml).toContain('Private');
		expect(ownerHtml).toContain('Manage my text shares');
		expect(ownerHtml).toContain(
			'Private text share — only the owner can open this link while signed in.',
		);
		expect(ownerHtml).toContain('Expired');
		expect(ownerHtml).toContain('classified');

		const visitorHtml = await renderWithI18n(
			createElement(PasteDetailView, { paste: paste({ isOwner: false }) }),
			'en',
		);
		expect(visitorHtml).not.toContain('Manage my text shares');
		expect(visitorHtml).not.toContain('Private text share — only the owner can open this link');

		const untitledHtml = await renderWithI18n(
			createElement(PasteDetailView, {
				paste: paste({ title: '   ', contentType: 'code', syntaxLanguage: 'python' }),
			}),
			'th',
		);
		expect(untitledHtml).toContain('ข้อความไม่มีชื่อ');
		expect(untitledHtml).toContain('Python');
		expect(untitledHtml).toContain('คัดลอกลิงก์');
	});

	it('renders Thai and English viewer states on the public paste page', async () => {
		const ready = await renderWithI18n(
			createElement(PublicPastePage, {
				initialPaste: paste({
					title: 'Shared note',
					content: '# สวัสดี',
					contentType: 'markdown',
					syntaxLanguage: 'markdown',
				}),
			}),
			'th',
			{ path: '/p/AbCdEf1234', routePath: '/p/:pasteId' },
		);
		expect(ready).toContain('Shared note');
		expect(ready).toContain('ข้อความ');
		expect(ready).toContain('Markdown');

		const loading = await renderWithI18n(
			createElement(PublicPastePage),
			'en',
			{ path: '/p/AbCdEf1234', routePath: '/p/:pasteId' },
		);
		expect(loading).toContain('Opening text share…');
		expect(loading).toContain('Loading content…');

		const notFound = await renderWithI18n(
			createElement(PublicPastePage, { initialStatus: 'notFound' }),
			'th',
			{ path: '/p/AbCdEf1234', routePath: '/p/:pasteId' },
		);
		expect(notFound).toContain('ไม่พบข้อความนี้');
		expect(notFound).toContain('กลับหน้าแรก');

		const expired = await renderWithI18n(
			createElement(PublicPastePage, { initialStatus: 'expired' }),
			'en',
			{ path: '/p/AbCdEf1234', routePath: '/p/:pasteId' },
		);
		expect(expired).toContain('This text share has expired.');
		expect(expired).toContain('Back to home');
		expect(expired).not.toContain('hello world');
	});
});

describe('paste composer and manager', () => {
	it('restricts guest visibility options while exposing all options and higher limits to members', async () => {
		const guestHtml = await renderWithI18n(createElement(PasteComposer), 'en');
		expect(guestHtml).toContain('Share text on the board.');
		expect(guestHtml).toContain('Share text');
		expect(guestHtml).toContain('guest limit: 32,768 bytes');
		expect(guestHtml).toContain('Guests can create unlisted text shares only.');
		expect(guestHtml).toContain('Want public or private text shares?');
		expect(guestHtml).toContain('Plain Text');
		expect(guestHtml).toContain('Formatted Text');
		expect(guestHtml).toContain('JSON');
		expect(guestHtml).toContain('Terminal Output');
		expect(guestHtml).toContain('value="unlisted"');
		expect(guestHtml).toContain('>Unlisted</option>');
		expect(guestHtml).not.toContain('value="public"');
		expect(guestHtml).not.toContain('value="private"');

		const memberHtml = await renderWithI18n(
			createElement(PasteComposer, { accountType: 'member' }),
			'en',
		);
		expect(memberHtml).toContain('Share text on the board.');
		expect(memberHtml).toContain('member limit: 262,144 bytes');
		expect(memberHtml).toContain('value="public"');
		expect(memberHtml).toContain('>Public</option>');
		expect(memberHtml).toContain('value="unlisted"');
		expect(memberHtml).toContain('value="private"');
		expect(memberHtml).toContain('>Private</option>');
		expect(memberHtml).not.toContain('Guests can create unlisted text shares only.');

		const thaiGuest = await renderWithI18n(createElement(PasteComposer), 'th');
		expect(thaiGuest).toContain('แชร์ข้อความบนกระดาน');
		expect(thaiGuest).toContain('แชร์ข้อความ');
		expect(thaiGuest).toContain('ผู้เยี่ยมชมสร้างได้เฉพาะข้อความแบบไม่แสดงในรายการ');
		expect(thaiGuest).toContain('>ไม่แสดงในรายการ</option>');
		expect(thaiGuest).not.toContain('value="private"');
	});

	it('renders guest and member paste manager lists, expired actions, and empty states', async () => {
		const guestData: PasteListData = {
			accountType: 'guest',
			pastes: [
				summary({ id: 'Active1234', title: 'Active note', visibility: 'unlisted' }),
				summary({
					id: 'Expired123',
					title: 'Old note',
					visibility: 'unlisted',
					expiresAt: '2020-01-01T00:00:00.000Z',
					isExpired: true,
				}),
			],
		};
		const guestHtml = await renderWithI18n(
			createElement(PasteManager, { initialData: guestData }),
			'en',
		);
		expect(guestHtml).toContain('Your guest text shares.');
		expect(guestHtml).toContain('Active note');
		expect(guestHtml).toContain('Old note');
		expect(guestHtml).toContain('Unlisted');
		expect(guestHtml).toContain('Expired');
		expect(guestHtml).toContain('href="/p/Active1234"');
		expect(guestHtml).not.toContain('href="/p/Expired123"');
		expect(guestHtml).toContain('Delete');
		expect(guestHtml).not.toContain('Back to dashboard');
		expect(guestHtml).not.toContain('Member text sharing manager');

		const thaiMemberData: PasteListData = {
			accountType: 'member',
			pastes: [
				summary({
					id: 'Member1234',
					title: 'Private snippet',
					contentType: 'code',
					syntaxLanguage: 'typescript',
					visibility: 'private',
				}),
			],
		};
		const thaiMemberHtml = await renderWithI18n(
			createElement(PasteManager, { mode: 'member', initialData: thaiMemberData }),
			'th',
		);
		expect(thaiMemberHtml).toContain('ข้อความที่คุณแชร์');
		expect(thaiMemberHtml).toContain('Private snippet');
		expect(thaiMemberHtml).toContain('โค้ดต้นฉบับ');
		expect(thaiMemberHtml).toContain('TypeScript');
		expect(thaiMemberHtml).toContain('ส่วนตัว');
		expect(thaiMemberHtml).toContain('กลับไปแดชบอร์ด');

		const emptyGuest = await renderWithI18n(
			createElement(PasteManager, {
				initialData: { accountType: 'guest', pastes: [] },
			}),
			'en',
		);
		expect(emptyGuest).toContain('No guest text shares yet.');

		const emptyMember = await renderWithI18n(
			createElement(PasteManager, {
				mode: 'member',
				initialData: { accountType: 'member', pastes: [] },
			}),
			'en',
		);
		expect(emptyMember).toContain('No text shares yet.');
		expect(emptyMember).toContain('Back to dashboard');
	});
});

describe('paste translation coverage', () => {
	it('translates paste API errors and validation issues in English and Thai', async () => {
		const en = createI18nInstance({ lng: 'en' });
		await en.changeLanguage('en');
		const th = createI18nInstance({ lng: 'th' });
		await th.changeLanguage('th');

		expect(translateApiError(en.t, API_ERROR_CODES.PASTE_NOT_FOUND)).toBe(
			'That shared text could not be found.',
		);
		expect(translateApiError(en.t, API_ERROR_CODES.PASTE_EXPIRED)).toBe(
			'This text share has expired.',
		);
		expect(
			translateApiError(en.t, API_ERROR_CODES.PASTE_TOO_LARGE, {
				accountType: 'guest',
				limitBytes: 32768,
			}),
		).toBe('The text share is too large. The guest limit is 32768 bytes.');
		expect(
			translateApiError(en.t, API_ERROR_CODES.PASTE_GUEST_VISIBILITY_FORBIDDEN),
		).toBe('Guests can create unlisted text shares only. Sign in to create public or private text shares.');
		expect(translateApiError(th.t, API_ERROR_CODES.PASTE_NOT_FOUND)).toBe(
			'ไม่พบข้อความที่แชร์นี้',
		);
		expect(translateApiError(th.t, API_ERROR_CODES.PASTE_EXPIRED)).toBe(
			'ข้อความนี้หมดอายุแล้ว',
		);
		expect(
			translateValidationIssue(en.t, {
				path: 'content',
				code: 'TOO_LARGE',
				params: { limitBytes: 32768 },
			}),
		).toBe('This content is larger than the 32768 byte limit.');
		expect(
			translateValidationIssue(en.t, { path: 'expiresAt', code: 'INVALID_EXPIRATION' }),
		).toBe('Choose a valid expiration option or a future date within the allowed range.');
		expect(
			translateValidationIssue(en.t, { path: 'visibility', code: 'UNSUPPORTED_VISIBILITY' }),
		).toBe('Choose public, unlisted, or private.');
		expect(
			translateValidationIssue(th.t, { path: 'expiresAt', code: 'MUST_BE_FUTURE' }),
		).toBe('เลือกวันและเวลาที่อยู่ในอนาคต');
		expect(
			translateValidationIssue(th.t, { path: 'title', code: 'TOO_LONG' }),
		).not.toBe('errors.validation.TOO_LONG');
	});
});
