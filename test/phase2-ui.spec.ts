import { createElement, type ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { DashboardLayout } from '../src/components/dashboard/DashboardLayout';
import { ThemeSelector } from '../src/components/ThemeSelector';
import { Typewriter } from '../src/components/Typewriter';
import { createI18nInstance } from '../src/i18n/config';
import { resolveInitialLanguage } from '../src/i18n/languages';
import { AuthContext, type AuthContextValue } from '../src/lib/auth';
import { HomePage } from '../src/pages/HomePage';
import { LinksPage } from '../src/pages/LinksPage';
import { PastesPage } from '../src/pages/PastesPage';
import {
	parseThemePreference,
	resolveTheme,
	resolveThemePreference,
} from '../src/shared/theme';
import en from '../src/locales/en/common.json';
import th from '../src/locales/th/common.json';

function createAuthValue(overrides: Partial<AuthContextValue> = {}): AuthContextValue {
	return {
		status: 'guest',
		user: null,
		expiresAt: null,
		errorCode: null,
		retry: () => undefined,
		signIn: async () => {
			throw new Error('not used in render tests');
		},
		signUp: async () => {
			throw new Error('not used in render tests');
		},
		signOut: async () => undefined,
		changePassword: async () => {
			throw new Error('not used in render tests');
		},
		...overrides,
	};
}

const FREE_MEMBER_AUTH = createAuthValue({
	status: 'authenticated',
	user: {
		id: 'user-1',
		username: 'alice',
		email: 'alice@example.com',
		status: 'active',
		emailVerifiedAt: null,
		passwordChangedAt: null,
		mustChangePassword: false,
		membership: 'free',
		createdAt: '2026-01-01T00:00:00.000Z',
	},
	expiresAt: '2026-12-23T12:00:00.000Z',
});

async function renderWithProviders(
	element: ReactNode,
	language: 'en' | 'th',
	initialEntries: string[] = ['/'],
	authValue: AuthContextValue = createAuthValue(),
): Promise<string> {
	const instance = createI18nInstance({ lng: language });
	await instance.changeLanguage(language);
	return renderToString(
		createElement(
			I18nextProvider,
			{ i18n: instance },
			createElement(
				MemoryRouter,
				{ initialEntries },
				createElement(
					AuthContext.Provider,
					{ value: authValue },
					element,
				),
			),
		),
	);
}

describe('unified workspace and dashboard UI', () => {
	it('renders three workspace tabs with only one active creation panel', async () => {
		const html = await renderWithProviders(createElement(HomePage), 'en');
		expect(html).toContain('role="tablist"');
		expect((html.match(/role="tab"/g) ?? []).length).toBe(3);
		expect((html.match(/aria-selected="true"/g) ?? []).length).toBe(1);
		expect((html.match(/role="tabpanel"/g) ?? []).length).toBe(1);
		expect(html).toContain('Short URL');
		expect(html).toContain('Text Sharing');
		expect(html).toContain('Link-in-Bio');
		expect(html).toContain('aria-label="Create a short link"');
		expect(html).not.toContain('aria-label="Create a new text share"');
	});

	it('renders the workspace in Thai', async () => {
		const html = await renderWithProviders(createElement(HomePage), 'th');
		expect(html).toContain(th.workspace.title);
		expect(html).toContain(th.workspace.tabs.links);
		expect(html).not.toContain(en.workspace.title);
	});

	it('renders unified dashboard navigation with active section state', async () => {
		const html = await renderWithProviders(
			createElement(
				Routes,
				null,
				createElement(
					Route,
					{ path: '/dashboard', element: createElement(DashboardLayout) },
					createElement(Route, {
						index: true,
						element: createElement('p', null, 'Overview outlet'),
					}),
					createElement(Route, {
						path: 'settings',
						element: createElement('p', null, 'Settings outlet'),
					}),
				),
			),
			'en',
			['/dashboard/settings'],
			FREE_MEMBER_AUTH,
		);
		expect(html).toContain('Overview');
		expect(html).toContain('Short URLs');
		expect(html).toContain('Text Sharing');
		expect(html).toContain('Settings');
		expect(html).toContain('Settings outlet');
		expect(html).toContain('aria-current="page"');
	});

	it('keeps legacy management pages rendering their existing managers', async () => {
		const linksHtml = await renderWithProviders(createElement(LinksPage), 'en', ['/links']);
		expect(linksHtml).toContain(en.links.manager.eyebrow);
		const pastesHtml = await renderWithProviders(createElement(PastesPage), 'en', ['/pastes']);
		expect(pastesHtml).toContain(en.pastes.manager.eyebrow);
	});

	it('renders the accessible theme selector with all three options', async () => {
		const html = await renderWithProviders(createElement(ThemeSelector), 'en');
		expect(html).toContain('Light');
		expect(html).toContain('Dark');
		expect(html).toContain('System');
		expect(html).toContain('type="radio"');
	});

	it('renders typewriter markup without throwing during server rendering', async () => {
		const reduced = createElement(Typewriter, { phrases: ['short links', 'pastes'] });
		const html = await renderWithProviders(reduced, 'en');
		expect(html).toContain('aria-live="off"');
		expect(html).toContain('typewriter-caret');
	});
});

describe('theme preference resolution', () => {
	it('defaults new users to System and follows prefers-color-scheme', () => {
		expect(parseThemePreference(null)).toBe('system');
		expect(parseThemePreference('bogus')).toBe('system');
		expect(resolveThemePreference(null, true)).toEqual({
			preference: 'system',
			theme: 'dark',
		});
		expect(resolveThemePreference(null, false)).toEqual({
			preference: 'system',
			theme: 'light',
		});
	});

	it('lets a saved manual preference override system detection', () => {
		expect(resolveThemePreference('light', true)).toEqual({
			preference: 'light',
			theme: 'light',
		});
		expect(resolveThemePreference('dark', false)).toEqual({
			preference: 'dark',
			theme: 'dark',
		});
		expect(resolveTheme('dark', false)).toBe('dark');
		expect(resolveTheme('light', true)).toBe('light');
	});
});

describe('language detection and translations', () => {
	it('prefers saved choice, then navigator languages, then Thai', () => {
		expect(resolveInitialLanguage({ stored: 'th', navigatorLanguages: ['en-US'] })).toBe('th');
		expect(resolveInitialLanguage({ stored: null, navigatorLanguages: ['en-US', 'th'] })).toBe(
			'en',
		);
		expect(resolveInitialLanguage({ navigatorLanguages: ['th-TH'] })).toBe('th');
		expect(resolveInitialLanguage({ navigatorLanguages: ['de-DE'] })).toBe('th');
	});

	it('has matching Phase 2 translation keys in Thai and English', () => {
		expect(en.workspace.title.length).toBeGreaterThan(0);
		expect(th.workspace.title.length).toBeGreaterThan(0);
		expect(en.dashboard.nav.settings.length).toBeGreaterThan(0);
		expect(th.dashboard.nav.settings.length).toBeGreaterThan(0);
		expect(en.theme.options.system.length).toBeGreaterThan(0);
		expect(th.theme.options.system.length).toBeGreaterThan(0);
		expect(en.passwordGate.pasteTitle.length).toBeGreaterThan(0);
		expect(th.passwordGate.pasteTitle.length).toBeGreaterThan(0);
		expect(en.errors.api.PASSWORD_REQUIRED.length).toBeGreaterThan(0);
		expect(th.errors.api.PASSWORD_REQUIRED.length).toBeGreaterThan(0);
	});
});
