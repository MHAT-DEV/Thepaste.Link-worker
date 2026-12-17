import { describe, expect, it } from 'vitest';
import {
	collectNavigatorLanguages,
	resolveInitialLanguage,
	resolveLanguageChange,
} from '../src/i18n/languages';
import {
	parseThemePreference,
	resolveThemePreference,
} from '../src/shared/theme';

function withFakeBrowser<T>(
	options: {
		localStorage?: Record<string, string>;
		prefersDark?: boolean;
	},
	run: (storage: { getItem(key: string): string | null; setItem(key: string, value: string): void }) => T,
): T {
	const scope = globalThis as unknown as { window?: unknown; document?: unknown };
	const previousWindow = scope.window;
	const previousDocument = scope.document;
	const store = new Map(Object.entries(options.localStorage ?? {}));
	const storage = {
		getItem: (key: string) => store.get(key) ?? null,
		setItem: (key: string, value: string) => {
			store.set(key, value);
		},
	};
	scope.window = {
		localStorage: storage,
		matchMedia: () => ({ matches: options.prefersDark ?? false }),
	};
	scope.document = { documentElement: { dataset: {} as Record<string, string> } };
	try {
		return run(storage);
	} finally {
		scope.window = previousWindow;
		scope.document = previousDocument;
	}
}

describe('automatic language detection and manual override', () => {
	it('collects navigator.languages then navigator.language', () => {
		expect(collectNavigatorLanguages({ languages: ['en-US', 'th-TH'], language: 'th' })).toEqual([
			'en-US',
			'th-TH',
			'th',
		]);
		expect(collectNavigatorLanguages({ language: 'en-GB' })).toEqual(['en-GB']);
		expect(collectNavigatorLanguages(null)).toEqual([]);
	});

	it('follows browser preferences without a saved manual choice and falls back to Thai', () => {
		expect(resolveInitialLanguage({ navigatorLanguages: ['en-US'] })).toBe('en');
		expect(resolveInitialLanguage({ navigatorLanguages: ['th-TH', 'en-US'] })).toBe('th');
		expect(resolveInitialLanguage({ navigatorLanguages: ['de-DE'] })).toBe('th');
		expect(resolveInitialLanguage()).toBe('th');
	});

	it('manual selection overrides browser detection and never gets overwritten', () => {
		expect(
			resolveInitialLanguage({ stored: 'th', navigatorLanguages: ['en-US'] }),
		).toBe('th');
		expect(
			resolveInitialLanguage({ stored: 'en', navigatorLanguages: ['th-TH'] }),
		).toBe('en');
		expect(
			resolveLanguageChange({
				stored: 'th',
				navigatorLanguages: ['en-US'],
				current: 'th',
			}),
		).toBeNull();
		expect(
			resolveLanguageChange({
				stored: 'en',
				navigatorLanguages: ['th-TH'],
				current: 'en',
			}),
		).toBeNull();
	});

	it('follows browser language changes when no manual preference exists', () => {
		expect(
			resolveLanguageChange({
				stored: null,
				navigatorLanguages: ['en-US'],
				current: 'th',
			}),
		).toBe('en');
		expect(
			resolveLanguageChange({
				stored: null,
				navigatorLanguages: ['th-TH'],
				current: 'en',
			}),
		).toBe('th');
		expect(
			resolveLanguageChange({
				stored: null,
				navigatorLanguages: ['en-US'],
				current: 'en',
			}),
		).toBeNull();
	});
});

describe('theme preference detection and changes', () => {
	it('defaults to System and reacts to operating-system changes', () => {
		expect(parseThemePreference(null)).toBe('system');
		expect(resolveThemePreference(null, false)).toEqual({ preference: 'system', theme: 'light' });
		expect(resolveThemePreference(null, true)).toEqual({ preference: 'system', theme: 'dark' });
		expect(resolveThemePreference('system', true)).toEqual({ preference: 'system', theme: 'dark' });
		expect(resolveThemePreference('system', false)).toEqual({ preference: 'system', theme: 'light' });
	});

	it('manual Light and Dark override OS changes', () => {
		expect(resolveThemePreference('light', true)).toEqual({ preference: 'light', theme: 'light' });
		expect(resolveThemePreference('light', false)).toEqual({ preference: 'light', theme: 'light' });
		expect(resolveThemePreference('dark', false)).toEqual({ preference: 'dark', theme: 'dark' });
		expect(resolveThemePreference('dark', true)).toEqual({ preference: 'dark', theme: 'dark' });
	});

	it('reads a persisted guest theme preference from local storage', async () => {
		const { readStoredThemePreference } = await import('../src/lib/theme');
		withFakeBrowser({ localStorage: { 'thepaste:theme': 'dark' } }, () => {
			expect(readStoredThemePreference()).toBe('dark');
		});
		withFakeBrowser({ localStorage: {} }, () => {
			expect(readStoredThemePreference()).toBeNull();
		});
	});
});
