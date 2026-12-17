import { createElement, type ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { BioEditor } from '../src/components/bio/BioEditor';
import { BioPreview } from '../src/components/bio/BioPreview';
import { BioThemeControls } from '../src/components/bio/BioThemeControls';
import { translateApiError, translateValidationIssue } from '../src/i18n/apiErrors';
import { createI18nInstance } from '../src/i18n/config';
import { PublicBioPage } from '../src/pages/PublicBioPage';
import { API_ERROR_CODES } from '../src/shared/api';
import {
	BIO_PALETTES,
	type BioLinkData,
	type BioPageData,
	type PublicBioPageData,
} from '../src/shared/bio';
import { themePresetConfig } from '../src/lib/bio';

async function createI18n(language: 'en' | 'th') {
	const instance = createI18nInstance({ lng: language });
	await instance.changeLanguage(language);
	return instance;
}

async function renderWithI18n(element: ReactNode, language: 'en' | 'th'): Promise<string> {
	const instance = await createI18n(language);
	return renderToString(
		createElement(
			I18nextProvider,
			{ i18n: instance },
			createElement(MemoryRouter, null, element),
		),
	);
}

const PUBLIC_PAGE: PublicBioPageData = {
	username: 'alice',
	title: 'Alice Studio',
	description: 'Notes, releases, and links.',
	avatarUrl: null,
	theme: themePresetConfig('minimal'),
	links: [
		{ title: 'Homepage', destinationUrl: 'https://example.com/home', icon: 'globe' },
		{ title: 'Email', destinationUrl: 'https://example.com/contact', icon: 'mail' },
	],
};

const EDITOR_PAGE: BioPageData = {
	id: 'page-1',
	username: 'alice',
	profileUrl: 'https://thepaste.link/u/alice',
	avatarMode: 'custom',
	passwordProtected: false,
	title: 'Alice Studio',
	description: 'Draft description',
	avatarUrl: null,
	theme: 'dark',
	background: '#0e1814',
	textColor: '#fff8f5',
	accentColor: '#e9b949',
	isPublished: true,
	createdAt: '2026-12-16T12:00:00.000Z',
	updatedAt: '2026-12-16T12:00:00.000Z',
};

const EDITOR_LINKS: BioLinkData[] = [
	{
		id: 'link-1',
		title: 'Active Site',
		destinationUrl: 'https://example.com/active',
		icon: 'globe',
		sortOrder: 0,
		isActive: true,
		createdAt: '2026-12-16T12:00:00.000Z',
		updatedAt: '2026-12-16T12:00:00.000Z',
	},
	{
		id: 'link-2',
		title: 'Hidden Link',
		destinationUrl: 'https://example.com/hidden',
		icon: 'mail',
		sortOrder: 1,
		isActive: false,
		createdAt: '2026-12-16T12:00:00.000Z',
		updatedAt: '2026-12-16T12:00:00.000Z',
	},
];

function countOccurrences(haystack: string, needle: string): number {
	return haystack.split(needle).length - 1;
}

describe('public bio profile rendering', () => {
	it('renders profile metadata, avatar fallback, and safe external links', async () => {
		const english = await renderWithI18n(createElement(BioPreview, { page: PUBLIC_PAGE }), 'en');
		expect(english).toContain('@alice');
		expect(english).toContain('Alice Studio');
		expect(english).toContain('Notes, releases, and links.');
		expect(english).toContain('Homepage');
		expect(english).toContain('example.com');
		expect(english).toContain('aria-label="Profile page for @alice"');
		expect(english).toContain('target="_blank"');
		expect(english).toContain('rel="noopener noreferrer nofollow"');
		expect(english).toContain('bio-theme-minimal');
		expect(english).toContain('bio-surface-cream');
		expect(english).not.toMatch(/\sstyle=/);

		const thai = await renderWithI18n(createElement(BioPreview, { page: PUBLIC_PAGE }), 'th');
		expect(thai).toContain('หน้าโปรไฟล์ของ @alice');
		expect(thai).toContain('ลิงก์ในหน้าโปรไฟล์');
		expect(thai).toContain('หน้าโปรไฟล์');

		const empty = await renderWithI18n(
			createElement(BioPreview, {
				page: { ...PUBLIC_PAGE, links: [], title: '', description: '' },
			}),
			'en',
		);
		expect(empty).toContain('@alice');
		expect(empty).toContain('No links are published on this page yet.');
		expect(empty).toContain('aria-hidden="true">A</span>');
	});

	it('never renders user-supplied HTML and drops unsafe destinations even if passed directly', async () => {
		const malicious: PublicBioPageData = {
			username: 'alice',
			title: '<script>alert(1)</script>',
			description: '<img src=x onerror=alert(1)>',
			avatarUrl: null,
			theme: {
				theme: 'gradient',
				background: '#2a1930',
				textColor: '#fff8f5',
				accentColor: '#d9603b',
			},
			links: [
				{
					title: '<b>Unsafe</b>',
					destinationUrl: 'javascript:alert(1)',
					icon: 'link',
				},
				{
					title: 'Safe',
					destinationUrl: 'https://example.com/safe',
					icon: 'star',
				},
			],
		};
		const html = await renderWithI18n(createElement(BioPreview, { page: malicious }), 'en');
		expect(html).not.toContain('<script>alert(1)</script>');
		expect(html).not.toContain('<img src=x');
		expect(html).not.toContain('href="javascript:');
		expect(html).not.toContain('<b>Unsafe</b>');
		expect(html).not.toContain('Unsafe');
		expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
		expect(html).toContain('href="https://example.com/safe"');
		expect(html).toContain('bio-theme-gradient');
	});

	it('shows only the first five active links and an accessible More toggle only when more exist', async () => {
		const sevenLinks = Array.from({ length: 7 }, (_, index) => ({
			title: `Link ${index + 1}`,
			destinationUrl: `https://example.com/link-${index + 1}`,
			icon: 'link' as const,
		}));
		const page: PublicBioPageData = { ...PUBLIC_PAGE, links: sevenLinks };

		const english = await renderWithI18n(createElement(BioPreview, { page }), 'en');
		for (let index = 1; index <= 5; index += 1) {
			expect(english).toContain(`href="https://example.com/link-${index}"`);
		}
		expect(english).not.toContain('href="https://example.com/link-6"');
		expect(english).not.toContain('href="https://example.com/link-7"');
		expect(english).toContain('aria-expanded="false"');
		expect(english).toContain('aria-controls="bio-public-links"');
		expect(english).toContain('Show 2 more links');
		expect(english).toContain('More');

		const thai = await renderWithI18n(createElement(BioPreview, { page }), 'th');
		expect(thai).toContain('เพิ่มเติม');
		expect(thai).not.toContain('link-6');

		const exactlyFive = await renderWithI18n(
			createElement(BioPreview, {
				page: { ...PUBLIC_PAGE, links: sevenLinks.slice(0, 5) },
			}),
			'en',
		);
		expect(exactlyFive).toContain('href="https://example.com/link-5"');
		expect(exactlyFive).not.toContain('aria-expanded=');
		expect(exactlyFive).not.toContain('Show 0 more links');

		const withUnsafe = await renderWithI18n(
			createElement(BioPreview, {
				page: {
					...PUBLIC_PAGE,
					links: [
						...sevenLinks.slice(0, 5),
						{ title: 'Unsafe', destinationUrl: 'javascript:alert(1)', icon: 'link' },
						sevenLinks[5]!,
					],
				},
			}),
			'en',
		);
		expect(withUnsafe).toContain('href="https://example.com/link-5"');
		expect(withUnsafe).toContain('Show 1 more links');
		expect(withUnsafe).not.toContain('href="javascript:');
	});

	it('renders the public page route loading state in Thai and English', async () => {
		async function renderRoute(language: 'en' | 'th'): Promise<string> {
			const instance = await createI18n(language);
			return renderToString(
				createElement(
					I18nextProvider,
					{ i18n: instance },
					createElement(
						MemoryRouter,
						{ initialEntries: ['/u/alice'] },
						createElement(
							Routes,
							null,
							createElement(Route, {
								path: '/u/:username',
								element: createElement(PublicBioPage),
							}),
						),
					),
				),
			);
		}

		const thai = await renderRoute('th');
		expect(thai).toContain('กำลังเปิดหน้าโปรไฟล์…');
		expect(thai).toContain('alice');

		const english = await renderRoute('en');
		expect(english).toContain('Opening the profile page…');
		expect(english).toContain('role="status"');
	});
});

describe('bio editor and theme controls', () => {
	it('renders real profile data, link management controls, publish state, and live preview', async () => {
		const html = await renderWithI18n(
			createElement(BioEditor, {
				initialData: { page: EDITOR_PAGE, links: EDITOR_LINKS },
			}),
			'en',
		);

		expect(html).toContain('Your link-in-bio page');
		expect(html).toContain('Alice Studio');
		expect(html).toContain('Draft description');
		expect(html).toContain('value="Alice Studio"');
		expect(html).toContain('/u/alice');
		expect(html).toContain('Published');
		expect(html).toContain('Unpublish page');
		expect(html).toContain('Delete page');
		expect(html).toContain('Add a link');
		expect(html).toContain('Active Site');
		expect(html).toContain('Hidden Link');
		expect(html).toContain('Edit link');
		expect(html).toContain('Hide link');
		expect(html).toContain('Move Active Site down');
		expect(html).toContain('Delete link');

		// Live preview uses real draft data and only shows active links.
		expect(countOccurrences(html, 'Active Site')).toBeGreaterThanOrEqual(2);
		expect(html).toContain('Hidden Link');
		expect(html).toContain('href="https://example.com/active"');
		expect(html).not.toContain('href="https://example.com/hidden"');
		expect(html).toContain('Live preview');
		expect(html).toContain('All changes saved');
		expect(html).toContain('role="status"');
		expect(html).toContain('lg:grid-cols-');
		expect(html).not.toMatch(/\sstyle=/);

		const draftHtml = await renderWithI18n(
			createElement(BioEditor, {
				initialData: {
					page: { ...EDITOR_PAGE, isPublished: false },
					links: EDITOR_LINKS,
				},
			}),
			'en',
		);
		expect(draftHtml).toContain('Publish page');
		expect(draftHtml).toContain('Draft');
		expect(draftHtml).toContain('This page is still a draft.');
	});

	it('renders the editor loading state and Thai copy without hardcoded English labels', async () => {
		const loadingEn = await renderWithI18n(createElement(BioEditor), 'en');
		expect(loadingEn).toContain('Opening your bio page…');
		expect(loadingEn).toContain('Loading your page details and links…');

		const loadingTh = await renderWithI18n(createElement(BioEditor), 'th');
		expect(loadingTh).toContain('กำลังเปิดหน้าโปรไฟล์ของคุณ…');
		expect(loadingTh).toContain('กำลังโหลดรายละเอียดหน้าและลิงก์…');

		const editorTh = await renderWithI18n(
			createElement(BioEditor, {
				initialData: { page: EDITOR_PAGE, links: EDITOR_LINKS },
			}),
			'th',
		);
		expect(editorTh).toContain('หน้าโปรไฟล์รวมลิงก์ของคุณ');
		expect(editorTh).toContain('บันทึกการเปลี่ยนแปลง');
		expect(editorTh).toContain('ยกเลิกการเผยแพร่');
		expect(editorTh).toContain('ลบหน้า');
		expect(editorTh).toContain('เพิ่มลิงก์');
		expect(editorTh).toContain('ตัวอย่างแบบเรียลไทม์');
		expect(editorTh).toContain('เผยแพร่แล้ว');
		expect(editorTh).toContain('แก้ไขลิงก์');
		expect(editorTh).toContain('ซ่อนลิงก์');
	});
});

describe('bio theme selector', () => {
	it('renders all five themes, curated colour swatches, and the selected state', async () => {
		const html = await renderWithI18n(
			createElement(BioThemeControls, {
				...themePresetConfig('dark'),
				onThemeChange: () => undefined,
				onColorChange: () => undefined,
			}),
			'en',
		);

		for (const label of ['Minimal', 'Light', 'Dark', 'Gradient', 'Editorial']) {
			expect(html).toContain(label);
		}
		expect(html).toContain('aria-label="Use Dark theme"');
		expect(html).toContain('aria-pressed="true"');
		expect(html).toContain('Background');
		expect(html).toContain('Text');
		expect(html).toContain('Accent');
		expect(html).toContain('bio-surface-cream');
		expect(html).toContain('bio-text-ink');
		expect(html).toContain('bio-accent-berry');

		const swatchCount =
			BIO_PALETTES.background.length + BIO_PALETTES.text.length + BIO_PALETTES.accent.length;
		expect(countOccurrences(html, 'aria-pressed=')).toBeGreaterThanOrEqual(swatchCount);
		expect(html).not.toMatch(/\sstyle=/);

		const thai = await renderWithI18n(
			createElement(BioThemeControls, {
				...themePresetConfig('minimal'),
				disabled: true,
				onThemeChange: () => undefined,
				onColorChange: () => undefined,
			}),
			'th',
		);
		for (const label of ['มินิมอล', 'สว่าง', 'มืด', 'ไล่สี', 'เอดิโทเรียล']) {
			expect(thai).toContain(label);
		}
		expect(thai).toContain('พื้นหลัง');
		expect(thai).toContain('ตัวอักษร');
		expect(thai).toContain('สีเน้น');
		expect(thai).toContain('disabled');
	});
});

describe('bio error translations', () => {
	it('translates every new bio API and validation message in Thai and English', async () => {
		const thai = await createI18n('th');
		const english = await createI18n('en');

		expect(translateApiError(thai.t, API_ERROR_CODES.BIO_NOT_FOUND)).toContain('ไม่พบ');
		expect(translateApiError(thai.t, API_ERROR_CODES.BIO_LINK_NOT_FOUND)).toContain('ไม่พบ');
		expect(translateApiError(thai.t, API_ERROR_CODES.BIO_PAGE_EXISTS)).toContain('มีหน้าโปรไฟล์');
		expect(translateApiError(english.t, API_ERROR_CODES.BIO_NOT_FOUND)).toContain('bio page');
		expect(translateApiError(english.t, API_ERROR_CODES.BIO_LINK_NOT_FOUND)).toContain(
			'bio link',
		);
		expect(translateApiError(english.t, API_ERROR_CODES.BIO_PAGE_EXISTS)).toContain('already');

		expect(
			translateValidationIssue(thai.t, { path: 'theme', code: 'UNSUPPORTED_THEME' }),
		).toContain('ธีม');
		expect(
			translateValidationIssue(thai.t, { path: 'background', code: 'UNSUPPORTED_COLOR' }),
		).toContain('สี');
		expect(
			translateValidationIssue(thai.t, { path: 'icon', code: 'UNSUPPORTED_ICON' }),
		).toContain('ไอคอน');
		expect(
			translateValidationIssue(thai.t, { path: 'avatar', code: 'INVALID_IMAGE' }),
		).toContain('PNG');
		expect(
			translateValidationIssue(thai.t, {
				path: 'links',
				code: 'LIMIT_REACHED',
				params: { max: 50 },
			}),
		).toContain('50');
		expect(
			translateValidationIssue(thai.t, { path: 'sortOrder', code: 'OUT_OF_RANGE' }),
		).toContain('ช่วง');

		expect(
			translateValidationIssue(english.t, { path: 'theme', code: 'UNSUPPORTED_THEME' }),
		).toContain('themes');
		expect(
			translateValidationIssue(english.t, { path: 'destinationUrl', code: 'UNSAFE_URL' }),
		).toContain('http://');
	});
});
