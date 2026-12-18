import { createElement, type ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { BioEditor } from '../src/components/bio/BioEditor';
import { SiteHeader } from '../src/components/SiteHeader';
import { ProtectedRoute } from '../src/components/auth/ProtectedRoute';
import { createI18nInstance } from '../src/i18n/config';
import { AuthContext, type AuthContextValue } from '../src/lib/auth';
import { GuestBioManagePage } from '../src/pages/GuestBioManagePage';
import { AppealDomainOwnerPage } from '../src/pages/appeals/AppealDomainOwnerPage';
import { AppealHomePage } from '../src/pages/appeals/AppealHomePage';
import { AppealStatusPage } from '../src/pages/appeals/AppealStatusPage';
import { AppealUserPage } from '../src/pages/appeals/AppealUserPage';
import type { AuthUser } from '../src/shared/auth';
import type { BioPageData } from '../src/shared/bio';

const USER: AuthUser = {
	id: 'user-1',
	username: 'member_user',
	email: 'member@example.com',
	status: 'active',
	emailVerifiedAt: null,
	passwordChangedAt: null,
	mustChangePassword: false,
	membership: 'free',
	createdAt: '2026-01-01T00:00:00.000Z',
};

const PAGE: BioPageData = {
	id: 'page-1',
	username: 'member_page',
	profileUrl: 'https://thepaste.link/u/member_page',
	title: 'Member page',
	description: '',
	avatarUrl: null,
	avatarMode: 'custom',
	theme: 'minimal',
	background: '#fbf6ea',
	textColor: '#13241d',
	accentColor: '#b3265a',
	isPublished: true,
	passwordProtected: false,
	createdAt: '2026-01-01T00:00:00.000Z',
	updatedAt: '2026-01-01T00:00:00.000Z',
};

function authValue(status: 'guest' | 'authenticated' | 'loading'): AuthContextValue {
	return {
		status,
		user: status === 'authenticated' ? USER : null,
		expiresAt: status === 'authenticated' ? '2026-12-31T00:00:00.000Z' : null,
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

async function render(
	element: ReactNode,
	options: {
		status?: 'guest' | 'authenticated' | 'loading';
		language?: 'en' | 'th';
		path?: string;
	} = {},
): Promise<string> {
	const instance = createI18nInstance({ lng: options.language ?? 'en' });
	await instance.changeLanguage(options.language ?? 'en');
	return renderToString(
		createElement(
			I18nextProvider,
			{ i18n: instance },
			createElement(
				MemoryRouter,
				{ initialEntries: [options.path ?? '/'] },
				createElement(
					AuthContext.Provider,
					{ value: authValue(options.status ?? 'guest') },
					element,
				),
			),
		),
	);
}

describe('member dashboard and guest management navigation', () => {
	it('shows guest Management menu with service submenus and no Dashboard for guests', async () => {
		const html = await render(createElement(SiteHeader), { status: 'guest' });
		expect(html).toContain('Management');
		expect(html).toContain('aria-haspopup="true"');
		expect(html).toContain('aria-expanded="false"');
		expect(html).not.toContain('>Dashboard<');
		expect(html).toContain('Short URL Management');
		expect(html).toContain('Text Sharing Management');
		expect(html).toContain('Bio Page Management');
		expect(html).toContain('hidden=""');
		expect(html).not.toContain('System status');
	});

	it('shows Thai Management label for guests', async () => {
		const html = await render(createElement(SiteHeader), { status: 'guest', language: 'th' });
		expect(html).toContain('การจัดการ');
		expect(html).not.toContain('แดชบอร์ด');
	});

	it('shows Dashboard and no Management menu for authenticated members', async () => {
		const html = await render(createElement(SiteHeader), { status: 'authenticated' });
		expect(html).toContain('Dashboard');
		expect(html).not.toContain('Management');
		expect(html).not.toContain('aria-haspopup="true"');
		expect(html).not.toContain('System status');
	});

	it('never renders both Dashboard and Management for loading auth state', async () => {
		const html = await render(createElement(SiteHeader), { status: 'loading' });
		expect(html).not.toContain('Management');
		expect(html).not.toContain('>Dashboard<');
	});

	it('redirects authenticated members away from the guest Bio management route', async () => {
		const html = await render(createElement(GuestBioManagePage), {
			status: 'authenticated',
			path: '/bio/manage',
		});
		expect(html).not.toContain('Guest Bio');
		expect(html).not.toContain('Create Bio Page');
	});

	it('allows guests to render Bio Page Management without registration', async () => {
		const html = await render(createElement(GuestBioManagePage), {
			status: 'guest',
			path: '/bio/manage',
		});
		expect(html.length).toBeGreaterThan(0);
		expect(html).not.toContain('Dashboard');
	});

	it('denies dashboard routes to guests through ProtectedRoute', async () => {
		const html = await render(
			createElement(ProtectedRoute, null, createElement('p', null, 'MEMBER-ONLY-CONTENT')),
			{ status: 'guest', path: '/dashboard' },
		);
		expect(html).not.toContain('MEMBER-ONLY-CONTENT');
		const memberHtml = await render(
			createElement(ProtectedRoute, null, createElement('p', null, 'MEMBER-ONLY-CONTENT')),
			{ status: 'authenticated', path: '/dashboard' },
		);
		expect(memberHtml).toContain('MEMBER-ONLY-CONTENT');
	});
});

describe('Bio page creation modal', () => {
	it('does not render the creation form or modal permanently in Bio management', async () => {
		const html = await render(
			createElement(BioEditor, {
				initialData: { page: PAGE, links: [] },
			}),
			{ status: 'authenticated', path: '/dashboard/pages' },
		);
		expect(html).toContain('New page');
		expect(html).not.toContain('role="dialog"');
		expect(html).not.toContain('aria-modal="true"');
		expect(html).not.toContain('Create your bio page');
		expect(html).not.toContain('bio-create-modal-title');
	});
});

describe('appeal pages render in both languages', () => {
	it('renders landing, user, domain-owner, and status pages', async () => {
		const enHome = await render(createElement(AppealHomePage), { language: 'en' });
		expect(enHome).toContain('Appeals');
		const enUser = await render(createElement(AppealUserPage), { language: 'en' });
		expect(enUser).toContain('Service user appeal');
		const enDomain = await render(createElement(AppealDomainOwnerPage), { language: 'en' });
		expect(enDomain).toContain('Domain owner appeal');
		const enStatus = await render(createElement(AppealStatusPage), { language: 'en' });
		expect(enStatus).toContain('Appeal status lookup');

		const thHome = await render(createElement(AppealHomePage), { language: 'th' });
		expect(thHome).toContain('การอุทธรณ์');
		const thUser = await render(createElement(AppealUserPage), { language: 'th' });
		expect(thUser).toContain('อุทธรณ์ของผู้ใช้บริการ');
		const thDomain = await render(createElement(AppealDomainOwnerPage), { language: 'th' });
		expect(thDomain).toContain('อุทธรณ์ของเจ้าของโดเมน');
		const thStatus = await render(createElement(AppealStatusPage), { language: 'th' });
		expect(thStatus).toContain('ตรวจสอบสถานะการอุทธรณ์');
	});
});
