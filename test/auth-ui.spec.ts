import { createElement, type ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ProtectedRoute } from '../src/components/auth/ProtectedRoute';
import { UserMenu } from '../src/components/auth/UserMenu';
import { translateApiError, translateValidationIssue } from '../src/i18n/apiErrors';
import { createI18nInstance } from '../src/i18n/config';
import { AuthContext, type AuthContextValue } from '../src/lib/auth';
import { DashboardPage } from '../src/pages/DashboardPage';
import { ChangePasswordPage } from '../src/pages/ChangePasswordPage';
import { LoginPage } from '../src/pages/LoginPage';
import { RegisterPage } from '../src/pages/RegisterPage';
import { API_ERROR_CODES } from '../src/shared/api';
import type { AuthUser } from '../src/shared/auth';

const TEST_USER: AuthUser = {
	id: 'user-1',
	username: 'alice',
	email: 'alice@example.com',
	status: 'active',
	emailVerifiedAt: null,
	passwordChangedAt: null,
	mustChangePassword: false,
	membership: 'free',
	createdAt: '2026-12-16T12:00:00.000Z',
};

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

async function createI18n(language: 'en' | 'th') {
	const instance = createI18nInstance({ lng: language });
	await instance.changeLanguage(language);
	return instance;
}

async function renderWithProviders(
	element: ReactNode,
	language: 'en' | 'th',
	authOverrides: Partial<AuthContextValue> = {},
): Promise<string> {
	const instance = await createI18n(language);
	return renderToString(
		createElement(
			I18nextProvider,
			{ i18n: instance },
			createElement(
				MemoryRouter,
				null,
				createElement(AuthContext.Provider, { value: createAuthValue(authOverrides) }, element),
			),
		),
	);
}

describe('auth UI in English and Thai', () => {
	it('renders login page copy, fields, and password toggle in English', async () => {
		const html = await renderWithProviders(createElement(LoginPage), 'en');
		expect(html).toContain('Welcome back to the board.');
		expect(html).toContain('Username or email');
		expect(html).toContain('Password');
		expect(html).toContain('Sign in');
		expect(html).toContain('Show password');
		expect(html).toContain('Create an account');
		expect(html).toContain('aria-label="Log in form"');
	});

	it('renders login page copy, fields, and password toggle in Thai', async () => {
		const html = await renderWithProviders(createElement(LoginPage), 'th');
		expect(html).toContain('ยินดีต้อนรับกลับสู่บอร์ด');
		expect(html).toContain('ชื่อผู้ใช้หรืออีเมล');
		expect(html).toContain('รหัสผ่าน');
		expect(html).toContain('เข้าสู่ระบบ');
		expect(html).toContain('แสดงรหัสผ่าน');
		expect(html).toContain('aria-label="แบบฟอร์มเข้าสู่ระบบ"');
		expect(html).not.toContain('Welcome back to the board.');
	});

	it('renders registration page with toggles for both password fields in both languages', async () => {
		const enHtml = await renderWithProviders(createElement(RegisterPage), 'en');
		expect(enHtml).toContain('Claim your spot on the board.');
		expect(enHtml).toContain('Create account');
		expect(enHtml).toContain('Confirm password');
		expect(enHtml).toContain('Email verification is not available yet');
		expect((enHtml.match(/aria-label="Show password"/g) ?? []).length).toBe(2);
		expect(enHtml).toContain('aria-label="Create account form"');

		const thHtml = await renderWithProviders(createElement(RegisterPage), 'th');
		expect(thHtml).toContain('จองที่ของคุณบนบอร์ด');
		expect(thHtml).toContain('สร้างบัญชี');
		expect(thHtml).toContain('ยืนยันรหัสผ่าน');
		expect(thHtml).toContain('ยังไม่มีการยืนยันอีเมล');
		expect((thHtml.match(/aria-label="แสดงรหัสผ่าน"/g) ?? []).length).toBe(2);
		expect(thHtml).toContain('aria-label="แบบฟอร์มสร้างบัญชี"');
		expect(thHtml).not.toContain('Claim your spot on the board.');
	});

	it('renders the mandatory initial-password warning in English and Thai', async () => {
		const authenticated = {
			status: 'authenticated' as const,
			user: { ...TEST_USER, mustChangePassword: true },
			expiresAt: '2026-12-23T12:00:00.000Z',
			errorCode: null,
		};
		const enHtml = await renderWithProviders(createElement(ChangePasswordPage), 'en', authenticated);
		expect(enHtml).toContain('Initial password still active');
		expect(enHtml).toContain('Current password');
		expect(enHtml).toContain('Confirm new password');
		expect(enHtml).toContain('Change password');

		const thHtml = await renderWithProviders(createElement(ChangePasswordPage), 'th', authenticated);
		expect(thHtml).toContain('รหัสผ่านเริ่มต้นยังใช้งานอยู่');
		expect(thHtml).toContain('รหัสผ่านปัจจุบัน');
		expect(thHtml).toContain('ยืนยันรหัสผ่านใหม่');
		expect(thHtml).toContain('เปลี่ยนรหัสผ่าน');
	});

	it('renders guest and authenticated account menus in English and Thai', async () => {
		const enGuest = await renderWithProviders(createElement(UserMenu), 'en');
		expect(enGuest).toContain('Log in');
		expect(enGuest).toContain('Create account');
		expect(enGuest).toContain('aria-label="Account"');

		const thGuest = await renderWithProviders(createElement(UserMenu), 'th');
		expect(thGuest).toContain('เข้าสู่ระบบ');
		expect(thGuest).toContain('สร้างบัญชี');
		expect(thGuest).toContain('aria-label="บัญชี"');

		const authenticated = {
			status: 'authenticated' as const,
			user: TEST_USER,
			expiresAt: '2026-12-23T12:00:00.000Z',
			errorCode: null,
		};
		const enMember = await renderWithProviders(createElement(UserMenu), 'en', authenticated);
		expect(enMember).toContain('@alice');
		expect(enMember).toContain('Sign out');
		expect(enMember).toContain('aria-label="Signed in as @alice"');

		const thMember = await renderWithProviders(createElement(UserMenu), 'th', authenticated);
		expect(thMember).toContain('@alice');
		expect(thMember).toContain('ออกจากระบบ');
		expect(thMember).toContain('aria-label="เข้าสู่ระบบในชื่อ @alice"');
		expect(thMember).not.toContain('Sign out');
	});

	it('renders the protected route loading state and authenticated dashboard in both languages', async () => {
		const enLoading = await renderWithProviders(
			createElement(ProtectedRoute, null, createElement('p', null, 'private')),
			'en',
			{ status: 'loading', errorCode: null },
		);
		expect(enLoading).toContain('Checking your session…');
		expect(enLoading).not.toContain('private');

		const thLoading = await renderWithProviders(
			createElement(ProtectedRoute, null, createElement('p', null, 'private')),
			'th',
			{ status: 'loading', errorCode: null },
		);
		expect(thLoading).toContain('กำลังตรวจสอบเซสชัน…');
		expect(thLoading).toContain('สถานะบัญชี');

		const enDashboard = await renderWithProviders(createElement(DashboardPage), 'en', {
			status: 'authenticated',
			user: TEST_USER,
			expiresAt: '2026-12-23T12:00:00.000Z',
			errorCode: null,
		});
		expect(enDashboard).toContain('Your account, alice.');
		expect(enDashboard).toContain('alice@example.com');
		expect(enDashboard).toContain('Not verified yet');
		expect(enDashboard).toContain('Change password');
		expect(enDashboard).toContain('aria-label="Change password form"');
		expect(enDashboard).toContain('Update password');

		const thDashboard = await renderWithProviders(createElement(DashboardPage), 'th', {
			status: 'authenticated',
			user: TEST_USER,
			expiresAt: '2026-12-23T12:00:00.000Z',
			errorCode: null,
		});
		expect(thDashboard).toContain('บัญชีของคุณ alice');
		expect(thDashboard).toContain('alice@example.com');
		expect(thDashboard).toContain('ยังไม่ยืนยัน');
		expect(thDashboard).toContain('เปลี่ยนรหัสผ่าน');
		expect(thDashboard).not.toContain('Your account, alice.');
	});

	it('translates auth API errors and validation issues in both languages', async () => {
		const en = createI18nInstance({ lng: 'en' });
		const th = createI18nInstance({ lng: 'th' });
		await en.changeLanguage('en');
		await th.changeLanguage('th');

		expect(translateApiError(en.t, API_ERROR_CODES.USERNAME_TAKEN)).toBe(
			'That username is already taken.',
		);
		expect(translateApiError(th.t, API_ERROR_CODES.USERNAME_TAKEN)).toBe(
			'ชื่อผู้ใช้นี้ถูกใช้แล้ว',
		);
		expect(translateApiError(en.t, API_ERROR_CODES.INVALID_CREDENTIALS)).toBe(
			'The username, email, or password is incorrect.',
		);
		expect(translateApiError(th.t, API_ERROR_CODES.INVALID_CREDENTIALS)).toBe(
			'ชื่อผู้ใช้ อีเมล หรือรหัสผ่านไม่ถูกต้อง',
		);
		expect(translateApiError(en.t, API_ERROR_CODES.CSRF_INVALID)).toContain('security token');
		expect(translateApiError(th.t, API_ERROR_CODES.CSRF_INVALID)).toContain('โทเคนความปลอดภัย');
		expect(translateApiError(en.t, API_ERROR_CODES.RATE_LIMITED, { retryAfter: 30 })).toContain(
			'30',
		);
		expect(translateApiError(th.t, API_ERROR_CODES.RATE_LIMITED, { retryAfter: 30 })).toContain(
			'30',
		);

		expect(
			translateValidationIssue(en.t, { path: 'password', code: 'TOO_SHORT', params: { min: 8 } }),
		).toBe('Must be at least 8 characters.');
		expect(
			translateValidationIssue(th.t, { path: 'password', code: 'TOO_SHORT', params: { min: 8 } }),
		).toBe('ต้องมีอย่างน้อย 8 ตัวอักษร');
		expect(translateValidationIssue(en.t, { path: 'newPassword', code: 'SAME_PASSWORD' })).toBe(
			'Choose a password different from your current one.',
		);
		expect(translateValidationIssue(th.t, { path: 'newPassword', code: 'SAME_PASSWORD' })).toBe(
			'เลือกรหัสผ่านที่ต่างจากรหัสผ่านปัจจุบัน',
		);
		expect(
			translateValidationIssue(en.t, { path: 'confirmPassword', code: 'PASSWORD_MISMATCH' }),
		).toBe('The passwords do not match.');
		expect(
			translateValidationIssue(th.t, { path: 'confirmPassword', code: 'PASSWORD_MISMATCH' }),
		).toBe('รหัสผ่านไม่ตรงกัน');
	});
});
