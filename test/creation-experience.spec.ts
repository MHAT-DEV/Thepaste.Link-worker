import { createElement, type ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ShortenForm } from '../src/components/links/ShortenForm';
import { ShortenResult } from '../src/components/links/ShortenResult';
import { PasteComposer } from '../src/components/pastes/PasteComposer';
import { PasteResult } from '../src/components/pastes/PasteResult';
import { SharePanel } from '../src/components/share/SharePanel';
import { createI18nInstance } from '../src/i18n/config';
import { advanceCreationKey, workspaceTabFromHash } from '../src/lib/creation';
import {
	SHARE_PLATFORMS,
	buildShareTargets,
	buildShareUrl,
	invokeNativeShare,
	supportsNativeShare,
} from '../src/lib/share';
import { createSubmissionLock } from '../src/lib/submission';
import type { ShortLinkData } from '../src/shared/links';
import type { PasteData } from '../src/shared/pastes';

async function render(
	element: ReactNode,
	language: 'en' | 'th' = 'en',
): Promise<string> {
	const instance = createI18nInstance({ lng: language });
	await instance.changeLanguage(language);
	return renderToString(
		createElement(
			I18nextProvider,
			{ i18n: instance },
			createElement(MemoryRouter, { initialEntries: ['/'] }, element),
		),
	);
}

const LINK: ShortLinkData = {
	id: 'link-1',
	code: 'abc1234',
	shortUrl: 'https://thepaste.link/abc1234',
	originalUrl: 'https://example.com/private-destination?token=hidden',
	status: 'active',
	createdAt: '2026-12-17T00:00:00.000Z',
	updatedAt: '2026-12-17T00:00:00.000Z',
	expiresAt: null,
	clickCount: 0,
	passwordProtected: true,
};

const PASTE: PasteData = {
	id: 'paste-12345678',
	title: 'Public paste title',
	content: 'TOP-SECRET-PASTE-CONTENT',
	contentType: 'plain',
	syntaxLanguage: 'plaintext',
	visibility: 'unlisted',
	createdAt: '2026-12-17T00:00:00.000Z',
	updatedAt: '2026-12-17T00:00:00.000Z',
	expiresAt: null,
	isOwner: true,
	passwordProtected: false,
};

describe('social sharing helpers', () => {
	const url = 'https://thepaste.link/abc1234';
	const thaiText = 'ลองดูลิงก์สั้นนี้บน thePaste.link ต้องใช้รหัสผ่านเพื่อเปิด';
	const title = 'หัวข้อทดสอบ';

	it('builds URL-encoded platform-specific share destinations for all supported platforms', () => {
		expect(SHARE_PLATFORMS).toEqual([
			'facebook',
			'x',
			'line',
			'telegram',
			'whatsapp',
			'reddit',
			'email',
		]);
		const encodedUrl = encodeURIComponent(url);
		const encodedText = encodeURIComponent(thaiText);
		expect(buildShareUrl('facebook', { url, text: thaiText })).toBe(
			`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
		);
		expect(buildShareUrl('x', { url, text: thaiText })).toBe(
			`https://twitter.com/intent/tweet?url=${encodedUrl}&text=${encodedText}`,
		);
		expect(buildShareUrl('line', { url, text: thaiText })).toBe(
			`https://social-plugins.line.me/lineit/share?url=${encodedUrl}&text=${encodedText}`,
		);
		expect(buildShareUrl('telegram', { url, text: thaiText })).toBe(
			`https://t.me/share/url?url=${encodedUrl}&text=${encodedText}`,
		);
		expect(buildShareUrl('whatsapp', { url, text: thaiText })).toBe(
			`https://wa.me/?text=${encodeURIComponent(`${thaiText} ${url}`)}`,
		);
		expect(buildShareUrl('reddit', { url, text: thaiText, title })).toBe(
			`https://www.reddit.com/submit?url=${encodedUrl}&title=${encodeURIComponent(title)}`,
		);
		expect(buildShareUrl('email', { url, text: thaiText, title })).toBe(
			`mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(`${thaiText}\n${url}`)}`,
		);
		const targets = buildShareTargets({ url, text: thaiText, title });
		expect(targets.map((target) => target.platform)).toEqual(SHARE_PLATFORMS);
		for (const target of targets) {
			expect(target.href).not.toContain('ลองดู');
			expect(decodeURIComponent(target.href)).toContain(url);
		}
	});

	it('detects and invokes native Web Share with safe fallback outcomes', async () => {
		expect(supportsNativeShare(undefined)).toBe(false);
		expect(supportsNativeShare({})).toBe(false);
		expect(supportsNativeShare({ share: async () => undefined })).toBe(true);
		expect(await invokeNativeShare(undefined, { text: 'x', url })).toBe('unavailable');
		expect(await invokeNativeShare({}, { text: 'x', url })).toBe('unavailable');
		let payload: unknown = null;
		const outcome = await invokeNativeShare(
			{
				share: async (data) => {
					payload = data;
				},
			},
			{ title: 'Title', text: thaiText, url },
		);
		expect(outcome).toBe('shared');
		expect(payload).toEqual({ title: 'Title', text: thaiText, url });
		expect(
			await invokeNativeShare(
				{
					share: async () => {
						const error = new Error('cancelled');
						error.name = 'AbortError';
						throw error;
					},
				},
				{ text: 'x', url },
			),
		).toBe('cancelled');
		expect(
			await invokeNativeShare(
				{
					share: async () => {
						throw new Error('denied');
					},
				},
				{ text: 'x', url },
			),
		).toBe('failed');
	});
});

describe('inline creation experience', () => {
	it('renders the active creation form initially and preserves both creation tools', async () => {
		const linkHtml = await render(createElement(ShortenForm), 'en');
		expect(linkHtml).toContain('aria-label="Create a short link"');
		expect(linkHtml).not.toContain('data-creation-view="result"');
		expect(linkHtml).toContain('Create short link');

		const pasteHtml = await render(createElement(PasteComposer, { accountType: 'guest' }), 'en');
		expect(pasteHtml).toContain('aria-label="Create a new text share"');
		expect(pasteHtml).not.toContain('data-creation-view="result"');

		const switchedKeys = advanceCreationKey({ links: 0, pastes: 0 }, 'pastes');
		expect(switchedKeys).toEqual({ links: 0, pastes: 1 });
		expect(advanceCreationKey(switchedKeys, 'links')).toEqual({ links: 1, pastes: 1 });
	});

	it('maps cross-page workspace anchors to the tab that owns them', () => {
		expect(workspaceTabFromHash('#shortener')).toBe('links');
		expect(workspaceTabFromHash('#pastebin')).toBe('pastes');
		expect(workspaceTabFromHash('#bio')).toBe('bio');
		expect(workspaceTabFromHash('#unknown')).toBeNull();
	});

	it('shows only the short-link result with copy, share, privacy notice, and both next actions', async () => {
		const html = await render(
			createElement(ShortenResult, { link: LINK, onCreateAnother: () => undefined }),
			'en',
		);
		expect(html).toContain('data-creation-view="result"');
		expect(html).not.toContain('<form');
		expect(html).not.toContain('<input');
		expect(html).toContain(LINK.shortUrl);
		expect(html).toContain('Copy');
		expect(html).toContain('aria-label="Copy link"');
		expect(html).toContain('Share');
		expect(html).toContain('Shorten Another Link');
		expect(html).toContain('Share Another Text');
		expect(html).toContain('Recipients need the password');
		expect(html).not.toContain('type="password"');
		expect(html).not.toContain('abc1234/unlock');
	});

	it('shows only the paste result with copy, share, privacy notices, and both next actions', async () => {
		const html = await render(
			createElement(PasteResult, { paste: PASTE, onCreateAnother: () => undefined }),
			'en',
		);
		expect(html).toContain('data-creation-view="result"');
		expect(html).not.toContain('<form');
		expect(html).not.toContain('<input');
		expect(html).toContain('https://thepaste.link/p/paste-12345678');
		expect(html).toContain('Copy link');
		expect(html).toContain('Share');
		expect(html).toContain('Share Another Text');
		expect(html).toContain('Shorten Another Link');
		expect(html).not.toContain(PASTE.content);
		expect(html).not.toContain(PASTE.title);
	});

	it('keeps private and password-protected paste contents out of the result and share controls', async () => {
		const privatePaste: PasteData = {
			...PASTE,
			title: 'Private secret title',
			visibility: 'private',
			passwordProtected: true,
		};
		const html = await render(
			createElement(PasteResult, { paste: privatePaste, onCreateAnother: () => undefined }),
			'en',
		);
		expect(html).toContain('This text share is private');
		expect(html).toContain('Recipients need the password');
		expect(html).not.toContain(privatePaste.content);
		expect(html).not.toContain(privatePaste.title);
		const thai = await render(
			createElement(PasteResult, { paste: privatePaste, onCreateAnother: () => undefined }),
			'th',
		);
		expect(thai).toContain('ข้อความนี้เป็นแบบส่วนตัว');
		expect(thai).toContain('รหัสผ่าน');
		expect(thai).not.toContain(privatePaste.content);
	});

	it('renders the share trigger with accessible collapsed state and platform panel labels', async () => {
		const english = await render(
			createElement(SharePanel, {
				url: 'https://thepaste.link/abc1234',
				resourceType: 'link',
				requiresPassword: false,
			}),
		);
		expect(english).toContain('aria-label="Share this link"');
		expect(english).toContain('aria-expanded="false"');
		expect(english).toContain('aria-controls');
		expect(english).toContain('Share');
		const thai = await render(
			createElement(SharePanel, {
				url: 'https://thepaste.link/abc1234',
				resourceType: 'link',
				requiresPassword: true,
			}),
			'th',
		);
		expect(thai).toContain('aria-label="แชร์ลิงก์นี้"');
		expect(thai).toContain('aria-expanded="false"');
	});

	it('prevents duplicate submissions with a synchronous single-flight lock', () => {
		const lock = createSubmissionLock();
		expect(lock.isLocked()).toBe(false);
		expect(lock.tryAcquire()).toBe(true);
		expect(lock.isLocked()).toBe(true);
		expect(lock.tryAcquire()).toBe(false);
		expect(lock.tryAcquire()).toBe(false);
		lock.release();
		expect(lock.isLocked()).toBe(false);
		expect(lock.tryAcquire()).toBe(true);
		lock.release();
	});
});
