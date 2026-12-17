import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CodeView } from '../src/components/pastes/CodeView';
import {
	MarkdownContent,
	normalizeSafeMarkdownHref,
} from '../src/components/pastes/MarkdownContent';
import { buildPasteDownloadFilename } from '../src/components/pastes/PasteDownloadButton';
import {
	ApiClientError,
	createPaste,
	deletePaste,
	fetchPaste,
	fetchPastes,
	updatePaste,
} from '../src/lib/api';
import {
	PASTE_FORM_CODES,
	detectPasteLanguage,
	getUtf8ByteLength,
	highlightCode,
	inferExpirationOption,
	resolvePasteExpiresAt,
	toDateTimeLocalValue,
	validatePasteDraft,
} from '../src/lib/paste';
import { AUTH_CSRF_HEADER } from '../src/shared/auth';
import { API_ERROR_CODES } from '../src/shared/api';
import { generatePasteId } from '../worker/pastes/ids';
import {
	PASTE_ID_PATTERN,
	PASTE_LIMITS,
	getPasteLimitBytes,
	getPastePublicPath,
	getPastePublicUrl,
	isDeletePasteData,
	isPasteContentType,
	isPasteData,
	isPasteExpirationOption,
	isPasteLanguageId,
	isPasteListData,
	isPasteSummary,
	isPasteVisibility,
	type PasteData,
	type PasteListData,
} from '../src/shared/pastes';

const NOW = Date.parse('2026-12-16T12:00:00.000Z');

const PASTE: PasteData = {
	id: 'AbCdEf1234',
	title: 'Release notes',
	content: 'hello world',
	contentType: 'plain',
	syntaxLanguage: 'plaintext',
	visibility: 'unlisted',
	createdAt: '2026-12-16T12:00:00.000Z',
	updatedAt: '2026-12-16T12:00:00.000Z',
	expiresAt: null,
	isOwner: true,
	passwordProtected: false,
};

const LIST: PasteListData = {
	accountType: 'guest',
	pastes: [
		{
			id: PASTE.id,
			title: PASTE.title,
			contentType: PASTE.contentType,
			syntaxLanguage: PASTE.syntaxLanguage,
			visibility: PASTE.visibility,
			createdAt: PASTE.createdAt,
			updatedAt: PASTE.updatedAt,
			expiresAt: null,
			isExpired: false,
			passwordProtected: false,
		},
	],
};

function jsonResponse(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json' },
	});
}

function success(data: unknown, status = 200): Response {
	return jsonResponse({ ok: true, data, meta: { requestId: 'req-paste' } }, status);
}

function failure(
	code: string,
	status: number,
	extra: Record<string, unknown> = {},
): Response {
	return jsonResponse(
		{ ok: false, error: { code, ...extra }, meta: { requestId: 'req-paste' } },
		status,
	);
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('paste shared contracts and limits', () => {
	it('exposes guest and member limits, public URLs, and strict response guards', () => {
		expect(PASTE_LIMITS.guestBytes).toBe(32 * 1024);
		expect(PASTE_LIMITS.memberBytes).toBe(256 * 1024);
		expect(getPasteLimitBytes('guest')).toBe(32 * 1024);
		expect(getPasteLimitBytes('member')).toBe(256 * 1024);
		expect(getPastePublicPath('AbCdEf1234')).toBe('/p/AbCdEf1234');
		expect(getPastePublicPath('a b/c')).toBe('/p/a%20b%2Fc');
		expect(getPastePublicUrl('AbCdEf1234')).toBe('https://thepaste.link/p/AbCdEf1234');

		expect(PASTE_ID_PATTERN.test('AbCdEf1234')).toBe(true);
		expect(PASTE_ID_PATTERN.test('short')).toBe(false);
		expect(PASTE_ID_PATTERN.test('A'.repeat(65))).toBe(false);

		expect(isPasteContentType('plain')).toBe(true);
		expect(isPasteContentType('code')).toBe(true);
		expect(isPasteContentType('markdown')).toBe(true);
		expect(isPasteContentType('html')).toBe(false);
		expect(isPasteVisibility('private')).toBe(true);
		expect(isPasteVisibility('secret')).toBe(false);
		expect(isPasteExpirationOption('30d')).toBe(true);
		expect(isPasteExpirationOption('2w')).toBe(false);
		expect(isPasteLanguageId('typescript')).toBe(true);
		expect(isPasteLanguageId('brainfuck')).toBe(false);

		expect(isPasteData(PASTE)).toBe(true);
		expect(isPasteData({ ...PASTE, isOwner: 'yes' })).toBe(false);
		expect(isPasteData({ ...PASTE, id: 'bad' })).toBe(false);
		expect(isPasteData({ ...PASTE, contentType: 'html' })).toBe(false);
		expect(isPasteData({ ...PASTE, expiresAt: 'not-a-date' })).toBe(false);
		expect(isPasteData(null)).toBe(false);

		expect(isPasteSummary(LIST.pastes[0])).toBe(true);
		expect(isPasteSummary({ ...LIST.pastes[0], isExpired: 'no' })).toBe(false);
		expect(isPasteListData(LIST)).toBe(true);
		expect(isPasteListData({ ...LIST, accountType: 'admin' })).toBe(false);
		expect(isPasteListData({ ...LIST, pastes: [{}] })).toBe(false);
		expect(isDeletePasteData({ deleted: true, id: PASTE.id })).toBe(true);
		expect(isDeletePasteData({ deleted: false, id: PASTE.id })).toBe(false);
	});

	it('generates unique URL-safe paste ids and clamps requested lengths to bounds', () => {
		const ids = new Set<string>();
		for (let index = 0; index < 100; index += 1) {
			const id = generatePasteId();
			expect(id).toHaveLength(PASTE_LIMITS.idLength);
			expect(PASTE_ID_PATTERN.test(id)).toBe(true);
			ids.add(id);
		}
		expect(ids.size).toBe(100);
		expect(generatePasteId(2)).toHaveLength(PASTE_LIMITS.idMinLength);
		expect(generatePasteId(200)).toHaveLength(PASTE_LIMITS.idMaxLength);
	});
});

describe('paste draft validation and expiration helpers', () => {
	it('computes UTF-8 byte lengths and resolves expiration presets and custom times', () => {
		expect(getUtf8ByteLength('abc')).toBe(3);
		expect(getUtf8ByteLength('ไทย')).toBe(9);
		expect(getUtf8ByteLength('😀')).toBe(4);

		expect(resolvePasteExpiresAt('never', '', NOW)).toBeNull();
		expect(resolvePasteExpiresAt('10m', '', NOW)).toBe('2026-12-16T12:10:00.000Z');
		expect(resolvePasteExpiresAt('1h', '', NOW)).toBe('2026-12-16T13:00:00.000Z');
		expect(resolvePasteExpiresAt('custom', '2026-12-17T12:00:00.000Z', NOW)).toBe(
			'2026-12-17T12:00:00.000Z',
		);
		expect(resolvePasteExpiresAt('custom', '', NOW)).toBeUndefined();
		expect(resolvePasteExpiresAt('custom', 'not-a-date', NOW)).toBeUndefined();
		expect(resolvePasteExpiresAt('custom', '2026-12-16T11:59:59.000Z', NOW)).toBeUndefined();
		expect(
			resolvePasteExpiresAt(
				'custom',
				new Date(NOW + (PASTE_LIMITS.customExpirationMaxDays + 1) * 86400000).toISOString(),
				NOW,
			),
		).toBeUndefined();

		expect(toDateTimeLocalValue(null)).toBe('');
		expect(toDateTimeLocalValue('not-a-date')).toBe('');
		expect(inferExpirationOption(null)).toBe('never');
		expect(inferExpirationOption('not-a-date')).toBe('never');
		expect(inferExpirationOption(new Date(NOW + 10 * 60000).toISOString(), NOW)).toBe('10m');
		expect(inferExpirationOption(new Date(NOW + 2 * 60000).toISOString(), NOW)).toBe('custom');
	});

	it('validates drafts with guest visibility and UTF-8 byte limits', () => {
		const base = {
			title: 'Title',
			content: 'hello',
			contentType: 'plain' as const,
			syntaxLanguage: 'plaintext' as const,
			visibility: 'unlisted' as const,
			expiration: 'never' as const,
			customExpiresAt: '',
		};
		expect(validatePasteDraft(base, 'guest', NOW)).toEqual([]);

		expect(
			validatePasteDraft({ ...base, title: 't'.repeat(121) }, 'guest', NOW),
		).toEqual([
			{
				path: 'title',
				code: PASTE_FORM_CODES.TOO_LONG,
				params: { max: PASTE_LIMITS.titleMaxLength },
			},
		]);
		expect(validatePasteDraft({ ...base, content: '' }, 'guest', NOW)).toEqual([
			{ path: 'content', code: PASTE_FORM_CODES.REQUIRED },
		]);
		expect(validatePasteDraft({ ...base, visibility: 'public' }, 'guest', NOW)).toEqual([
			{ path: 'visibility', code: PASTE_FORM_CODES.UNSUPPORTED_VISIBILITY },
		]);
		expect(validatePasteDraft({ ...base, visibility: 'private' }, 'member', NOW)).toEqual([]);
		expect(
			validatePasteDraft({ ...base, expiration: 'custom', customExpiresAt: '' }, 'guest', NOW),
		).toEqual([{ path: 'expiresAt', code: PASTE_FORM_CODES.INVALID_EXPIRATION }]);

		const overGuest = 'ก'.repeat(Math.floor(PASTE_LIMITS.guestBytes / 3) + 1);
		expect(validatePasteDraft({ ...base, content: overGuest }, 'guest', NOW)).toEqual([
			{
				path: 'content',
				code: PASTE_FORM_CODES.TOO_LARGE,
				params: {
					limitBytes: PASTE_LIMITS.guestBytes,
					maxBytes: PASTE_LIMITS.guestBytes,
					accountType: 'guest',
				},
			},
		]);
		expect(validatePasteDraft({ ...base, content: overGuest }, 'member', NOW)).toEqual([]);

		const overMember = 'ก'.repeat(Math.floor(PASTE_LIMITS.memberBytes / 3) + 1);
		expect(validatePasteDraft({ ...base, content: overMember }, 'member', NOW)).toEqual([
			{
				path: 'content',
				code: PASTE_FORM_CODES.TOO_LARGE,
				params: {
					limitBytes: PASTE_LIMITS.memberBytes,
					maxBytes: PASTE_LIMITS.memberBytes,
					accountType: 'member',
				},
			},
		]);
	});
});

describe('paste syntax highlighting and safe rendering', () => {
	it('detects languages conservatively and keeps highlighted tokens as text', () => {
		expect(detectPasteLanguage('{"ok":true}')).toBe('json');
		expect(detectPasteLanguage('def hello():\n    return 1')).toBe('python');
		expect(detectPasteLanguage('const x = 1;')).toBe('javascript');
		expect(detectPasteLanguage('<!doctype html><html></html>')).toBe('html');
		expect(detectPasteLanguage('just some words')).toBe('plaintext');

		const source = '<script>alert(1)</script>';
		const lines = highlightCode(source, 'html');
		expect(lines.length).toBe(1);
		expect(lines[0]?.tokens.map((token) => token.text).join('')).toBe(source);
		const html = renderToString(
			createElement(CodeView, { content: source, language: 'html', lineNumbers: false }),
		);
		expect(html).not.toContain('<script>alert(1)</script>');
		expect(html).not.toContain('<script');
		expect(html).toContain('&lt;');
		expect(html).toContain('&gt;');
		expect(html).toContain('script');
		expect(html).toContain('alert');
	});

	it('allows only safe markdown link protocols and renders raw HTML as escaped text', () => {
		expect(normalizeSafeMarkdownHref('https://example.com/a')).toBe('https://example.com/a');
		expect(normalizeSafeMarkdownHref('http://example.com')).toBe('http://example.com/');
		expect(normalizeSafeMarkdownHref('mailto:alice@example.com')).toBe(
			'mailto:alice@example.com',
		);
		for (const unsafe of [
			'javascript:alert(1)',
			'JaVaScRiPt:alert(1)',
			'data:text/html,<h1>x</h1>',
			'file:///etc/passwd',
			'//example.com',
			'/relative',
			'https://example.com/\nnext',
			'',
		]) {
			expect(normalizeSafeMarkdownHref(unsafe), unsafe).toBeNull();
		}

		const content = [
			'# Heading',
			'<script>alert(1)</script>',
			'<img src=x onerror=alert(1)>',
			'[unsafe](javascript:alert(1))',
			'[safe](https://example.com/path)',
			'![alt](https://evil.example/track.png)',
			'```html',
			'<b>fenced</b>',
			'```',
		].join('\n');
		const html = renderToString(createElement(MarkdownContent, { content }));
		expect(html).not.toContain('<script>alert(1)</script>');
		expect(html).not.toContain('<img src=x onerror=alert(1)>');
		expect(html).not.toContain('<b>fenced</b>');
		expect(html).not.toContain('href="javascript:');
		expect(html).not.toContain('<img');
		expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
		expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
		expect(html).toContain('href="https://example.com/path"');
		expect(html).toContain('rel="noopener noreferrer nofollow"');
		expect(html).toContain('target="_blank"');
		expect(html).toContain('alt');
	});

	it('builds safe download filenames from titles and paste ids', () => {
		expect(buildPasteDownloadFilename('Release Notes!', 'AbCdEf1234')).toBe(
			'release-notes.txt',
		);
		expect(buildPasteDownloadFilename('../../etc/passwd', 'AbCdEf1234')).toBe(
			'etc-passwd.txt',
		);
		expect(buildPasteDownloadFilename('ไทย  notes', 'AbCdEf1234')).toBe(
			'ไทย-notes.txt',
		);
		expect(buildPasteDownloadFilename('   ', 'AbCdEf1234')).toBe('paste-AbCdEf1234.txt');
	});
});

describe('paste browser API client', () => {
	function stubCsrf(): void {
		vi.stubGlobal('document', {
			cookie: '__Host-thepaste_csrf=csrf-paste',
		});
	}

	function stubFetch(...responses: Response[]) {
		const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
		const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
			calls.push({ url: String(input), init: init ?? undefined });
			const next = responses.shift();
			if (!next) throw new Error('Unexpected fetch call');
			return next;
		});
		vi.stubGlobal('fetch', fetchMock);
		return { calls, fetchMock };
	}

	it('fetches, searches, creates, updates, and deletes pastes with CSRF and JSON', async () => {
		stubCsrf();
		const { calls } = stubFetch(
			success(LIST),
			success(PASTE),
			success(PASTE, 201),
			success({ ...PASTE, title: 'Updated' }),
			success({ deleted: true, id: PASTE.id }),
		);

		const list = await fetchPastes({ search: '  hello world  ' });
		expect(list).toEqual(LIST);
		expect(calls[0]?.url).toBe('/api/pastes?q=hello%20world');
		expect(calls[0]?.init?.method).toBe('GET');

		await fetchPaste('a/b c');
		expect(calls[1]?.url).toBe('/api/pastes/a%2Fb%20c');
		expect(calls[1]?.init?.method).toBe('GET');

		await createPaste({ content: 'hello', visibility: 'unlisted' });
		expect(calls[2]?.url).toBe('/api/pastes');
		expect(calls[2]?.init?.method).toBe('POST');
		expect(calls[2]?.init?.body).toBe(
			JSON.stringify({ content: 'hello', visibility: 'unlisted' }),
		);
		expect(calls[2]?.init?.headers).toMatchObject({
			[AUTH_CSRF_HEADER]: 'csrf-paste',
			'Content-Type': 'application/json',
		});

		await updatePaste(PASTE.id, { title: 'Updated' });
		expect(calls[3]?.url).toBe(`/api/pastes/${PASTE.id}`);
		expect(calls[3]?.init?.method).toBe('PATCH');
		expect(calls[3]?.init?.body).toBe(JSON.stringify({ title: 'Updated' }));

		await deletePaste(PASTE.id);
		expect(calls[4]?.url).toBe(`/api/pastes/${PASTE.id}`);
		expect(calls[4]?.init?.method).toBe('DELETE');
		expect(calls[4]?.init?.body).toBeUndefined();
	});

	it('maps validation errors and rejects malformed responses', async () => {
		stubCsrf();
		stubFetch(
			failure(API_ERROR_CODES.VALIDATION_FAILED, 422, {
				issues: [{ path: 'content', code: 'REQUIRED' }],
			}),
			success({ ...PASTE, missing: true, isOwner: undefined }),
		);

		const error = await createPaste({ content: '' }).catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(ApiClientError);
		expect(error).toMatchObject({
			code: API_ERROR_CODES.VALIDATION_FAILED,
			status: 422,
		});
		expect((error as ApiClientError).issues).toEqual([
			{ path: 'content', code: 'REQUIRED' },
		]);

		await expect(fetchPaste(PASTE.id)).rejects.toMatchObject({
			code: 'INVALID_RESPONSE',
		});
	});
});
