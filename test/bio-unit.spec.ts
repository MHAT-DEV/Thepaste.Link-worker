import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	ApiClientError,
	claimBioPage,
	createBioLink,
	createBioPage,
	deleteBioAvatar,
	deleteBioLink,
	deleteBioPage,
	fetchBioLinks,
	fetchMyBioPage,
	fetchPublicBio,
	updateBioLink,
	updateBioPage,
	uploadBioAvatar,
} from '../src/lib/api';
import {
	BIO_FORM_CODES,
	bioPaletteClasses,
	buildPublicBioPreview,
	canAddMoreBioLinks,
	checkAvatarFile,
	moveBioLink,
	safeBioHost,
	sortedBioLinks,
	themePresetConfig,
	validateBioLinkDraft,
	validateBioPageDraft,
	validateBioUsernameDraft,
	withThemePreset,
} from '../src/lib/bio';
import { AUTH_CSRF_HEADER } from '../src/shared/auth';
import { API_ERROR_CODES } from '../src/shared/api';
import {
	BIO_AVATAR_MAX_BYTES,
	BIO_AVATAR_TYPES,
	BIO_LINK_ICON_IDS,
	BIO_LINKS_MAX,
	BIO_PALETTES,
	BIO_THEME_IDS,
	BIO_THEMES,
	getPublicBioApiPath,
	isBioAccentColor,
	isBioBackgroundColor,
	isBioLinkIconId,
	isBioPageData,
	isBioTextColor,
	isBioThemeId,
	isBioUsername,
	normalizePublicBioDestination,
	type BioLinkData,
	type BioPageData,
	type PublicBioPageData,
} from '../src/shared/bio';
import {
	avatarContentTypeForKey,
	avatarExtensionForType,
	detectAvatarImageType,
} from '../worker/bio/avatar';
import { JPEG_BYTES, PNG_BYTES, WEBP_BYTES } from './helpers/bio';

const PAGE: BioPageData = {
	id: 'page-1',
	username: 'alice',
	profileUrl: 'https://thepaste.link/u/alice',
	avatarMode: 'custom',
	passwordProtected: false,
	title: 'Alice Studio',
	description: 'Notes and links',
	avatarUrl: '/api/bio/me/avatar?v=1',
	theme: 'minimal',
	background: '#fbf6ea',
	textColor: '#13241d',
	accentColor: '#b3265a',
	isPublished: true,
	createdAt: '2026-12-16T12:00:00.000Z',
	updatedAt: '2026-12-16T12:00:00.000Z',
};

const PUBLIC_PAGE: PublicBioPageData = {
	username: 'alice',
	title: 'Alice Studio',
	description: 'Notes and links',
	avatarUrl: 'https://thepaste.link/api/bio/avatar/alice',
	theme: themePresetConfig('minimal'),
	links: [{ title: 'Site', destinationUrl: 'https://example.com/', icon: 'globe' }],
};

function link(overrides: Partial<BioLinkData> = {}): BioLinkData {
	return {
		id: 'link-1',
		title: 'Site',
		destinationUrl: 'https://example.com/',
		icon: 'globe',
		sortOrder: 0,
		isActive: true,
		createdAt: '2026-12-16T12:00:00.000Z',
		updatedAt: '2026-12-16T12:00:00.000Z',
		...overrides,
	};
}

function jsonResponse(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json' },
	});
}

function success(data: unknown, status = 200): Response {
	return jsonResponse({ ok: true, data, meta: { requestId: 'req-bio' } }, status);
}

function failure(
	code: string,
	status: number,
	extra: Record<string, unknown> = {},
): Response {
	return jsonResponse(
		{ ok: false, error: { code, ...extra }, meta: { requestId: 'req-bio' } },
		status,
	);
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('bio shared contracts and validation', () => {
	it('exposes the five themes, curated palettes, icons, and strict guards', () => {
		expect(BIO_THEME_IDS).toEqual(['minimal', 'light', 'dark', 'gradient', 'editorial']);
		for (const id of BIO_THEME_IDS) {
			expect(isBioThemeId(id)).toBe(true);
			expect(BIO_THEMES[id].id).toBe(id);
			expect(isBioBackgroundColor(BIO_THEMES[id].background)).toBe(true);
			expect(isBioTextColor(BIO_THEMES[id].textColor)).toBe(true);
			expect(isBioAccentColor(BIO_THEMES[id].accentColor)).toBe(true);
		}
		expect(isBioThemeId('neon')).toBe(false);
		expect(isBioBackgroundColor('#000000')).toBe(false);
		expect(isBioTextColor('red')).toBe(false);
		expect(isBioAccentColor('url(javascript:alert(1))')).toBe(false);

		for (const icon of BIO_LINK_ICON_IDS) {
			expect(isBioLinkIconId(icon)).toBe(true);
		}
		expect(isBioLinkIconId('script')).toBe(false);

		expect(isBioUsername('alice_01')).toBe(true);
		expect(isBioUsername('Al')).toBe(false);
		expect(isBioUsername('ALICE')).toBe(false);
		expect(isBioUsername('bad name')).toBe(false);
		expect(isBioPageData(PAGE)).toBe(true);
		expect(isBioPageData({ ...PAGE, theme: 'neon' })).toBe(false);
		expect(isBioPageData({ ...PAGE, background: '#000000' })).toBe(false);
	});

	it('maps theme and palette values to fixed CSS classes without inline styles', () => {
		expect(bioPaletteClasses(themePresetConfig('minimal'))).toBe(
			'bio-theme-minimal bio-surface-cream bio-text-ink bio-accent-berry',
		);
		expect(themePresetConfig('dark')).toEqual({
			theme: 'dark',
			background: '#0e1814',
			textColor: '#fff8f5',
			accentColor: '#e9b949',
		});
		expect(withThemePreset('editorial')).toEqual(themePresetConfig('editorial'));
		expect(
			bioPaletteClasses({
				theme: 'gradient',
				background: 'not-safe',
				textColor: 'not-safe',
				accentColor: 'not-safe',
			}),
		).toBe('bio-theme-gradient bio-surface-cream bio-text-ink bio-accent-berry');

		expect(BIO_PALETTES.background.map((option) => option.value)).toContain('#2a1930');
	});

	it('validates bio page and link drafts before calling the API', () => {
		expect(
			validateBioPageDraft({
				title: '   ',
				description: '',
				...themePresetConfig('minimal'),
			}),
		).toEqual([{ path: 'title', code: BIO_FORM_CODES.REQUIRED }]);

		expect(
			validateBioPageDraft({
				title: 'x'.repeat(81),
				description: 'y'.repeat(281),
				...themePresetConfig('minimal'),
			}),
		).toEqual([
			{ path: 'title', code: BIO_FORM_CODES.TOO_LONG, params: { max: 80 } },
			{ path: 'description', code: BIO_FORM_CODES.TOO_LONG, params: { max: 280 } },
		]);

		expect(
			validateBioLinkDraft({
				title: '',
				destinationUrl: 'https://example.com',
				icon: 'link',
				isActive: true,
			}),
		).toEqual([{ path: 'title', code: BIO_FORM_CODES.REQUIRED }]);

		for (const unsafe of [
			'javascript:alert(1)',
			'data:text/html,<script>alert(1)</script>',
			'file:///etc/passwd',
		]) {
			expect(
				validateBioLinkDraft({
					title: 'Unsafe',
					destinationUrl: unsafe,
					icon: 'link',
					isActive: true,
				}),
			).toEqual([{ path: 'destinationUrl', code: BIO_FORM_CODES.UNSAFE_URL }]);
		}

		expect(
			validateBioLinkDraft({
				title: 'Bad',
				destinationUrl: 'not a url',
				icon: 'link',
				isActive: true,
			}),
		).toEqual([{ path: 'destinationUrl', code: BIO_FORM_CODES.INVALID_URL }]);
		expect(
			validateBioLinkDraft({
				title: 'Good',
				destinationUrl: 'https://example.com/path',
				icon: 'link',
				isActive: true,
			}),
		).toEqual([]);

		expect(BIO_LINKS_MAX).toBe(10);
		expect(validateBioUsernameDraft('')).toEqual([
			{ path: 'username', code: BIO_FORM_CODES.REQUIRED },
		]);
		expect(validateBioUsernameDraft('ab')).toEqual([
			{ path: 'username', code: BIO_FORM_CODES.TOO_SHORT, params: { min: 3 } },
		]);
		expect(validateBioUsernameDraft('a'.repeat(25))).toEqual([
			{ path: 'username', code: BIO_FORM_CODES.TOO_LONG, params: { max: 24 } },
		]);
		expect(validateBioUsernameDraft('not valid!')).toEqual([
			{ path: 'username', code: BIO_FORM_CODES.PATTERN },
		]);
		expect(validateBioUsernameDraft('  Guest_Name  ')).toEqual([]);
	});

	it('reorders links, normalizes sort order, and builds an active-only preview', () => {
		const first = link({ id: 'first', title: 'First', sortOrder: 0 });
		const second = link({ id: 'second', title: 'Second', sortOrder: 1, isActive: false });
		const third = link({ id: 'third', title: 'Third', sortOrder: 2 });

		const moved = moveBioLink([first, second, third], 'third', 'up');
		expect(moved?.map((entry) => entry.id)).toEqual(['first', 'third', 'second']);
		expect(moved?.map((entry) => entry.sortOrder)).toEqual([0, 1, 2]);
		expect(moveBioLink([first, second, third], 'first', 'up')).toBeNull();
		expect(moveBioLink([first, second, third], 'third', 'down')).toBeNull();
		expect(moveBioLink([first, second, third], 'missing', 'up')).toBeNull();

		const sorted = sortedBioLinks([
			link({ id: 'b', sortOrder: 1 }),
			link({ id: 'a', sortOrder: 0 }),
		]);
		expect(sorted.map((entry) => entry.id)).toEqual(['a', 'b']);

		const preview = buildPublicBioPreview(
			{
				username: 'alice',
				title: 'Alice Studio',
				description: 'Notes',
				avatarUrl: null,
				theme: 'minimal',
				background: '#fbf6ea',
				textColor: '#13241d',
				accentColor: '#b3265a',
			},
			[
				third,
				second,
				link({ id: 'unsafe', title: 'Bad', destinationUrl: 'javascript:alert(1)', sortOrder: 1.5 }),
				first,
			],
		);
		expect(preview.links).toEqual([
			{ title: 'First', destinationUrl: 'https://example.com/', icon: 'globe' },
			{ title: 'Third', destinationUrl: 'https://example.com/', icon: 'globe' },
		]);
		expect(preview.theme.theme).toBe('minimal');

		const many = Array.from({ length: BIO_LINKS_MAX }, () => link());
		expect(canAddMoreBioLinks([])).toBe(true);
		expect(canAddMoreBioLinks(many.slice(0, BIO_LINKS_MAX - 1))).toBe(true);
		expect(canAddMoreBioLinks(many)).toBe(false);
	});

	it('keeps display hosts and public destinations safe', () => {
		expect(safeBioHost('https://www.example.com/path')).toBe('example.com');
		expect(safeBioHost('http://sub.example.com')).toBe('sub.example.com');
		expect(safeBioHost('javascript:alert(1)')).toBe('');
		expect(safeBioHost('not a url')).toBe('');
		expect(normalizePublicBioDestination('https://example.com/a')).toBe(
			'https://example.com/a',
		);
		expect(normalizePublicBioDestination('javascript:alert(1)')).toBeNull();

		expect(checkAvatarFile({ type: 'image/png', size: 100 }, BIO_AVATAR_MAX_BYTES, BIO_AVATAR_TYPES)).toEqual(
			{ ok: true },
		);
		expect(checkAvatarFile({ type: 'image/svg+xml', size: 100 }, BIO_AVATAR_MAX_BYTES, BIO_AVATAR_TYPES)).toEqual(
			{ ok: false, kind: 'type' },
		);
		expect(
			checkAvatarFile({ type: 'image/png', size: BIO_AVATAR_MAX_BYTES + 1 }, BIO_AVATAR_MAX_BYTES, BIO_AVATAR_TYPES),
		).toEqual({ ok: false, kind: 'size', maxBytes: BIO_AVATAR_MAX_BYTES });
	});

	it('detects raster avatar types from magic bytes and maps extensions', () => {
		expect(detectAvatarImageType(PNG_BYTES)).toBe('image/png');
		expect(detectAvatarImageType(JPEG_BYTES)).toBe('image/jpeg');
		expect(detectAvatarImageType(WEBP_BYTES)).toBe('image/webp');
		expect(detectAvatarImageType(new TextEncoder().encode('<svg></svg>'))).toBeNull();
		expect(detectAvatarImageType(new TextEncoder().encode('<script>alert(1)</script>'))).toBeNull();
		expect(detectAvatarImageType(new Uint8Array())).toBeNull();

		expect(avatarExtensionForType('image/png')).toBe('png');
		expect(avatarExtensionForType('image/jpeg')).toBe('jpg');
		expect(avatarExtensionForType('image/webp')).toBe('webp');
		expect(avatarContentTypeForKey('bio-avatars/u/id.png')).toBe('image/png');
		expect(avatarContentTypeForKey('bio-avatars/u/id.jpg')).toBe('image/jpeg');
		expect(avatarContentTypeForKey('bio-avatars/u/id.webp')).toBe('image/webp');
		expect(avatarContentTypeForKey('bio-avatars/u/id.svg')).toBeNull();
	});

	it('chooses conflict-free public profile API paths', () => {
		expect(getPublicBioApiPath('alice')).toBe('/api/bio/alice');
		expect(getPublicBioApiPath('links')).toBe('/api/bio/profile/links');
		expect(getPublicBioApiPath('avatar')).toBe('/api/bio/profile/avatar');
		expect(getPublicBioApiPath('profile')).toBe('/api/bio/profile/profile');
		expect(getPublicBioApiPath('me')).toBe('/api/bio/profile/me');
		expect(getPublicBioApiPath('claim')).toBe('/api/bio/profile/claim');
	});
});

describe('bio browser API client', () => {
	function stubCsrf(): void {
		vi.stubGlobal('document', {
			cookie: `__Host-thepaste_csrf=csrf-bio`,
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

	it('fetches the member page and sends validated mutations with CSRF and JSON', async () => {
		stubCsrf();
		const { calls } = stubFetch(
			success(PAGE),
			success(PAGE, 201),
			success({ ...PAGE, title: 'Updated' }),
			success({ deleted: true }),
		);

		await fetchMyBioPage();
		expect(calls[0]?.url).toBe('/api/bio/me');
		expect(calls[0]?.init?.method).toBe('GET');

		await createBioPage({ title: 'Alice Studio' });
		expect(calls[1]?.url).toBe('/api/bio/pages');
		expect(calls[1]?.init?.method).toBe('POST');
		expect(calls[1]?.init?.body).toBe(JSON.stringify({ title: 'Alice Studio' }));
		expect(calls[1]?.init?.headers).toMatchObject({
			[AUTH_CSRF_HEADER]: 'csrf-bio',
			'Content-Type': 'application/json',
		});

		await updateBioPage('page id', { title: 'Updated', isPublished: true });
		expect(calls[2]?.url).toBe('/api/bio/pages/page%20id');
		expect(calls[2]?.init?.method).toBe('PATCH');
		expect(calls[2]?.init?.body).toBe(
			JSON.stringify({ title: 'Updated', isPublished: true }),
		);

		await deleteBioPage('page id');
		expect(calls[3]?.url).toBe('/api/bio/pages/page%20id');
		expect(calls[3]?.init?.method).toBe('DELETE');
		expect(calls[3]?.init?.body).toBeUndefined();
	});

	it('manages links and uploads avatar blobs with the file content type', async () => {
		stubCsrf();
		const created = link({ id: 'new-link' });
		const avatarBlob = new Blob([PNG_BYTES], { type: 'image/png' });
		const { calls } = stubFetch(
			success({ links: [created] }),
			success(created, 201),
			success({ ...created, title: 'Edited' }),
			success({ deleted: true, id: created.id }),
			success(PAGE),
			success({ ...PAGE, avatarUrl: null }),
		);

		const list = await fetchBioLinks('page id');
		expect(list.links).toHaveLength(1);
		expect(calls[0]?.url).toBe('/api/bio/pages/page%20id/links');

		await createBioLink('page id', {
			title: 'Site',
			destinationUrl: 'https://example.com/',
			icon: 'globe',
		});
		expect(calls[1]?.init?.method).toBe('POST');
		expect(calls[1]?.url).toBe('/api/bio/pages/page%20id/links');

		await updateBioLink('page id', 'new/link id', { title: 'Edited', sortOrder: 0 });
		expect(calls[2]?.url).toBe('/api/bio/pages/page%20id/links/new%2Flink%20id');
		expect(calls[2]?.init?.method).toBe('PATCH');

		await deleteBioLink('page id', created.id);
		expect(calls[3]?.init?.method).toBe('DELETE');

		await uploadBioAvatar('page id', avatarBlob);
		expect(calls[4]?.url).toBe('/api/bio/pages/page%20id/avatar');
		expect(calls[4]?.init?.method).toBe('PUT');
		expect(calls[4]?.init?.headers).toMatchObject({
			'Content-Type': 'image/png',
			[AUTH_CSRF_HEADER]: 'csrf-bio',
		});
		expect(calls[4]?.init?.body).toBe(avatarBlob);

		await deleteBioAvatar('page id');
		expect(calls[5]?.init?.method).toBe('DELETE');
	});

	it('claims the guest page through the explicit claim endpoint with CSRF', async () => {
		stubCsrf();
		const { calls } = stubFetch(success(PAGE));
		const claimed = await claimBioPage();
		expect(claimed.id).toBe(PAGE.id);
		expect(calls[0]?.url).toBe('/api/bio/claim');
		expect(calls[0]?.init?.method).toBe('POST');
		expect(calls[0]?.init?.body).toBeUndefined();
		expect(calls[0]?.init?.headers).toMatchObject({
			[AUTH_CSRF_HEADER]: 'csrf-bio',
		});
	});

	it('fetches public profiles through the collision-safe path and validates responses', async () => {
		const { calls } = stubFetch(
			success(PUBLIC_PAGE),
			success(PUBLIC_PAGE),
			failure(API_ERROR_CODES.BIO_NOT_FOUND, 404),
			success({ username: 'missing fields' }),
		);

		const page = await fetchPublicBio('links');
		expect(calls[0]?.url).toBe('/api/bio/profile/links');
		expect(page).toEqual(PUBLIC_PAGE);

		await fetchPublicBio('alice');
		expect(calls[1]?.url).toBe('/api/bio/alice');

		await expect(fetchPublicBio('nobody')).rejects.toMatchObject({
			name: 'ApiClientError',
			code: API_ERROR_CODES.BIO_NOT_FOUND,
			status: 404,
		});

		await expect(fetchPublicBio('alice')).rejects.toMatchObject({
			code: 'INVALID_RESPONSE',
		});
	});

	it('maps validation issues from bio mutations to ApiClientError', async () => {
		stubCsrf();
		stubFetch(
			failure(API_ERROR_CODES.VALIDATION_FAILED, 422, {
				issues: [{ path: 'destinationUrl', code: 'UNSAFE_URL' }],
			}),
		);

		const error = await createBioLink('page id', {
			title: 'Bad',
			destinationUrl: 'javascript:alert(1)',
		}).catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(ApiClientError);
		expect((error as ApiClientError).issues).toEqual([
			{ path: 'destinationUrl', code: 'UNSAFE_URL' },
		]);
	});
});
