import { createElement, type ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { PasteComposer } from '../src/components/pastes/PasteComposer';
import { createI18nInstance } from '../src/i18n/config';
import { AuthContext, type AuthContextValue } from '../src/lib/auth';
import {
	readWorkspaceTabPreference,
	writeWorkspaceTabPreference,
	WORKSPACE_TAB_STORAGE_KEY,
} from '../src/lib/creation';
import { getUtf8ByteLength, isPasteLanguage, validatePasteDraft } from '../src/lib/paste';
import { HomePage } from '../src/pages/HomePage';
import {
	FEEDBACK_CATEGORIES,
	FEEDBACK_PRIORITIES,
	FEEDBACK_STATUSES,
	isFeedbackCategory,
} from '../src/shared/feedback';
import {
	PASTE_LANGUAGE_IDS,
	TEXT_SHARING_FORMATS,
	applyTextSharingFormat,
	resolveTextSharingFormat,
} from '../src/shared/pastes';
import { parseCreatePastePayload } from '../worker/pastes/validation';

function guestAuth(): AuthContextValue {
	return {
		status: 'guest',
		user: null,
		expiresAt: null,
		errorCode: null,
		retry: () => undefined,
		signIn: async () => {
			throw new Error('not used');
		},
		signUp: async () => {
			throw new Error('not used');
		},
		signOut: async () => undefined,
		changePassword: async () => {
			throw new Error('not used');
		},
	};
}

function withStorage<T>(values: Record<string, string>, action: () => T): T {
	const scope = globalThis as unknown as {
		localStorage?: { getItem(key: string): string | null; setItem(key: string, value: string): void };
	};
	const previous = scope.localStorage;
	const map = new Map(Object.entries(values));
	scope.localStorage = {
		getItem: (key) => map.get(key) ?? null,
		setItem: (key, value) => {
			map.set(key, value);
		},
	};
	try {
		return action();
	} finally {
		if (previous) scope.localStorage = previous;
		else delete scope.localStorage;
	}
}

async function renderHome(
	language: 'en' | 'th' = 'en',
	options: { localStorage?: Record<string, string> } = {},
): Promise<string> {
	const instance = createI18nInstance({ lng: language });
	await instance.changeLanguage(language);
	const render = () =>
		renderToString(
			createElement(
				I18nextProvider,
				{ i18n: instance },
				createElement(
					MemoryRouter,
					{ initialEntries: ['/'] },
					createElement(
						AuthContext.Provider,
						{ value: guestAuth() },
						createElement(HomePage),
					),
				),
			),
		);
	return options.localStorage ? withStorage(options.localStorage, render) : render();
}

async function renderElement(element: ReactNode, language: 'en' | 'th' = 'en'): Promise<string> {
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

describe('Smart Create Workspace', () => {
	it('defaults to Short URL, shows only the active form, and removes the promotional hero', async () => {
		const html = await renderHome('en', { localStorage: {} });
		expect(html).toContain('Smart Create Workspace');
		expect(html).toContain('role="tablist"');
		expect((html.match(/role="tab"/g) ?? []).length).toBe(3);
		expect((html.match(/role="tabpanel"/g) ?? []).length).toBe(1);
		expect((html.match(/aria-selected="true"/g) ?? []).length).toBe(1);
		expect(html).toContain('Short URL');
		expect(html).toContain('Text Sharing');
		expect(html).toContain('Link-in-Bio');
		expect(html).toContain('aria-label="Create a short link"');
		expect(html).toContain('href="/docs"');
		expect(html).toContain('href="/feedback"');
		expect(html).not.toContain('aria-label="Create a new text share"');
		// Promotional hero copy and typewriter decoration are gone.
		for (const phrase of [
			'thePaste.link brings three everyday sharing tools',
			'typewriter',
			'floating-symbol',
			'Paste a destination URL',
		]) {
			expect(html).not.toContain(phrase);
		}
		// Tabs are buttons, not navigation links, so switching does not navigate.
		const tablistMatch = /role="tablist"[\s\S]*?<\/div>/.exec(html);
		expect(tablistMatch).not.toBeNull();
		expect(tablistMatch?.[0]).not.toContain('<a ');
		expect((tablistMatch?.[0].match(/type="button"/g) ?? []).length).toBe(3);
	});

	it('uses a valid saved tab preference and ignores invalid values', async () => {
		const pastesHtml = await renderHome('en', {
			localStorage: { [WORKSPACE_TAB_STORAGE_KEY]: 'pastes' },
		});
		expect(pastesHtml).toContain('aria-label="Create a new text share"');
		expect(pastesHtml).toContain('Text Sharing');
		expect(pastesHtml).toContain('guest limit: 32,768 bytes');
		expect(pastesHtml).not.toContain('aria-label="Create a short link"');
		expect(pastesHtml).toContain('Formatted Text');
		expect(pastesHtml).toContain('Configuration Files');
		expect(pastesHtml).toContain('Terminal Output');

		const bioHtml = await renderHome('en', {
			localStorage: { [WORKSPACE_TAB_STORAGE_KEY]: 'bio' },
		});
		expect(bioHtml).toContain('Link-in-Bio');
		expect(bioHtml).toContain('aria-selected="true"');
		expect(bioHtml).not.toContain('aria-label="Create a short link"');
		expect(bioHtml).not.toContain('aria-label="Create a new text share"');

		const invalidHtml = await renderHome('en', {
			localStorage: { [WORKSPACE_TAB_STORAGE_KEY]: 'not-a-tab' },
		});
		expect(invalidHtml).toContain('aria-label="Create a short link"');
		expect(invalidHtml).not.toContain('aria-label="Create a new text share"');

		withStorage({}, () => {
			expect(readWorkspaceTabPreference()).toBeNull();
			writeWorkspaceTabPreference('pastes');
			expect(readWorkspaceTabPreference()).toBe('pastes');
			writeWorkspaceTabPreference('bio');
			expect(readWorkspaceTabPreference()).toBe('bio');
		});
	});

	it('renders the Thai Text Sharing label and controls', async () => {
		const html = await renderHome('th', {
			localStorage: { [WORKSPACE_TAB_STORAGE_KEY]: 'pastes' },
		});
		expect(html).toContain('แชร์ข้อความ');
		expect(html).toContain('พื้นที่สร้างอัจฉริยะ');
		expect(html).toContain('แชร์ข้อความบนกระดาน');
		expect(html).toContain('รูปแบบเนื้อหา');
		expect(html).toContain('ไฟล์กำหนดค่า');
	});

	it('keeps the three tabs grounded in the existing services and quota limits', async () => {
		const linksHtml = await renderHome('en', { localStorage: {} });
		expect(linksHtml).toContain('Create short link');
		expect(linksHtml).toContain('Destination URL');

		const pasteHtml = await renderElement(createElement(PasteComposer), 'en');
		expect(pasteHtml).toContain('guest limit: 32,768 bytes');
		expect(pasteHtml).toContain('Text Sharing');
		expect(pasteHtml).not.toContain('Pastebin');
		expect(pasteHtml).not.toContain('Drop a paste');
	});
});

describe('Text Sharing formats and UTF-8', () => {
	it('maps all supported content formats onto existing stored content types and accepted languages', () => {
		expect(TEXT_SHARING_FORMATS).toEqual([
			'plain',
			'formatted',
			'code',
			'config',
			'json',
			'xml',
			'yaml',
			'markdown',
			'log',
			'terminal',
			'sql',
			'other',
		]);
		for (const format of TEXT_SHARING_FORMATS) {
			const selection = applyTextSharingFormat(format, 'python');
			expect(['plain', 'code', 'markdown']).toContain(selection.contentType);
			expect(PASTE_LANGUAGE_IDS).toContain(selection.syntaxLanguage);
			expect(isPasteLanguage(selection.syntaxLanguage)).toBe(true);
			if (format !== 'formatted') {
				expect(resolveTextSharingFormat(selection.contentType, selection.syntaxLanguage)).toBe(
					format === 'code' ? 'code' : format,
				);
			}
		}
		expect(applyTextSharingFormat('json', 'python')).toEqual({
			contentType: 'code',
			syntaxLanguage: 'json',
		});
		expect(applyTextSharingFormat('config', 'python')).toEqual({
			contentType: 'code',
			syntaxLanguage: 'config',
		});
		expect(applyTextSharingFormat('log', 'python')).toEqual({
			contentType: 'code',
			syntaxLanguage: 'log',
		});
		expect(applyTextSharingFormat('terminal', 'python')).toEqual({
			contentType: 'code',
			syntaxLanguage: 'terminal',
		});
		expect(applyTextSharingFormat('code', 'rust')).toEqual({
			contentType: 'code',
			syntaxLanguage: 'rust',
		});
	});

	it('accepts new structured/configuration/log languages in server validation', () => {
		for (const language of ['json', 'xml', 'yaml', 'sql', 'config', 'log', 'terminal', 'other']) {
			const payload = parseCreatePastePayload(
				{ content: 'sample content', contentType: 'code', syntaxLanguage: language },
				{ accountType: 'member' },
			);
			expect(payload.contentType).toBe('code');
			expect(payload.syntaxLanguage).toBe(language);
		}
	});

	it('preserves UTF-8 content bytes, indentation, and whitespace in text sharing drafts', () => {
		const content = '  indented line\n\tline with tab\nสวัสดี UTF-8 🚀\n';
		expect(getUtf8ByteLength(content)).toBeGreaterThan(content.length);
		const issues = validatePasteDraft(
			{
				title: 'Structured output',
				content,
				contentType: 'code',
				syntaxLanguage: 'log',
				visibility: 'unlisted',
				expiration: 'never',
				customExpiresAt: '',
			},
			'guest',
		);
		expect(issues).toEqual([]);
	});

	it('renders all content formats in the Text Sharing composer', async () => {
		const html = await renderElement(createElement(PasteComposer), 'en');
		for (const label of [
			'Plain Text',
			'Formatted Text',
			'Source Code',
			'Configuration Files',
			'JSON',
			'XML',
			'YAML',
			'Markdown',
			'Logs',
			'Terminal Output',
			'SQL',
			'Other UTF-8 Text',
		]) {
			expect(html).toContain(label);
		}
	});

	it('keeps feedback enums consistent for UI and API', () => {
		expect(FEEDBACK_CATEGORIES).toEqual([
			'BUG_REPORT',
			'FEATURE_REQUEST',
			'SERVICE_REQUEST',
			'GENERAL_FEEDBACK',
		]);
		expect(FEEDBACK_STATUSES).toContain('NEED_MORE_INFO');
		expect(FEEDBACK_PRIORITIES).toEqual(['LOW', 'NORMAL', 'HIGH', 'CRITICAL']);
		expect(isFeedbackCategory('BUG_REPORT')).toBe(true);
		expect(isFeedbackCategory('UNKNOWN')).toBe(false);
	});
});
