import { createElement, type ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { DashboardLayout } from '../src/components/dashboard/DashboardLayout';
import { PermissionRoute } from '../src/components/dashboard/PermissionRoute';
import { createI18nInstance } from '../src/i18n/config';
import { AuthContext, type AuthContextValue } from '../src/lib/auth';
import { PERMISSIONS } from '../src/shared/permissions';
import type { MemberTier } from '../src/shared/membership';

function authFor(membership: MemberTier): AuthContextValue {
	return {
		status: 'authenticated',
		user: {
			id: `user-${membership}`,
			username: `${membership}_user`,
			email: `${membership}@example.com`,
			status: 'active',
			emailVerifiedAt: null,
			passwordChangedAt: null,
			mustChangePassword: false,
			membership,
			createdAt: '2026-01-01T00:00:00.000Z',
		},
		expiresAt: '2026-12-23T12:00:00.000Z',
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
	membership: MemberTier,
	language: 'en' | 'th' = 'en',
	path = '/dashboard',
): Promise<string> {
	const i18n = createI18nInstance({ lng: language });
	await i18n.changeLanguage(language);
	return renderToString(
		createElement(
			I18nextProvider,
			{ i18n },
			createElement(
				MemoryRouter,
				{ initialEntries: [path] },
				createElement(
					AuthContext.Provider,
					{ value: authFor(membership) },
					element,
				),
			),
		),
	);
}

function layout() {
	return createElement(
		Routes,
		null,
		createElement(
			Route,
			{ path: '/dashboard', element: createElement(DashboardLayout) },
			createElement(Route, { index: true, element: createElement('p', null, 'Overview outlet') }),
		),
	);
}

describe('unified dashboard role-aware navigation', () => {
	it('shows member sections to FREE without moderation or system groups', async () => {
		const html = await render(layout(), 'free');
		expect(html).toContain('Overview');
		expect(html).toContain('Usage &amp; Quotas');
		expect(html).toContain('Security &amp; Sessions');
		expect(html).not.toContain('>Moderation<');
		expect(html).not.toContain('System Management');
	});

	it('adds the moderation group for MOD but no system management', async () => {
		const html = await render(layout(), 'mod');
		expect(html).toContain('Moderation');
		expect(html).not.toContain('System Management');
	});

	it('adds the System Management group for ADMIN, localized in Thai', async () => {
		const html = await render(layout(), 'admin', 'th');
		expect(html).toContain('จัดการระบบ');
		expect(html).toContain('ผู้ใช้และบทบาท');
		expect(html).toContain('ความปลอดภัยและบันทึกตรวจสอบ');
	});

	it('renders a forbidden state for a direct URL without permission', async () => {
		const html = await render(
			createElement(
				Routes,
				null,
				createElement(
					Route,
					{
						path: '/dashboard/system',
						element: createElement(PermissionRoute, {
							permission: PERMISSIONS.systemRead,
							children: createElement('p', null, 'System content'),
						}),
					},
				),
			),
			'mod',
			'en',
			'/dashboard/system',
		);
		expect(html).toContain('Access denied');
		expect(html).not.toContain('System content');
	});

	it('allows ADMIN through the same direct URL guard', async () => {
		const html = await render(
			createElement(
				Routes,
				null,
				createElement(
					Route,
					{
						path: '/dashboard/system',
						element: createElement(PermissionRoute, {
							permission: PERMISSIONS.systemRead,
							children: createElement('p', null, 'System content'),
						}),
					},
				),
			),
			'admin',
			'en',
			'/dashboard/system',
		);
		expect(html).toContain('System content');
		expect(html).not.toContain('Access denied');
	});
});
