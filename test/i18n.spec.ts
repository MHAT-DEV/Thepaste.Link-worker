import { describe, expect, it } from 'vitest';
import en from '../src/locales/en/common.json';
import th from '../src/locales/th/common.json';
import { API_ERROR_TRANSLATION_KEYS, translateApiError } from '../src/i18n/apiErrors';
import { createI18nInstance } from '../src/i18n/config';
import { formatDateTime, formatNumber } from '../src/i18n/format';
import {
	DEFAULT_LANGUAGE,
	normalizeLanguage,
	resolveInitialLanguage,
	SUPPORTED_LANGUAGES,
} from '../src/i18n/languages';
import {
	LANGUAGE_STORAGE_KEY,
	readStoredLanguage,
	writeStoredLanguage,
	type StorageLike,
} from '../src/i18n/storage';
import { API_ERROR_CODES, CLIENT_ERROR_CODES } from '../src/shared/api';

function flattenKeys(value: unknown, prefix = ''): string[] {
	if (typeof value === 'string') return [prefix];
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return [];
	return Object.entries(value).flatMap(([key, child]) =>
		flattenKeys(child, prefix ? `${prefix}.${key}` : key),
	);
}

function getValue(source: unknown, path: string): unknown {
	return path.split('.').reduce<unknown>((current, part) => {
		if (typeof current !== 'object' || current === null) return undefined;
		return (current as Record<string, unknown>)[part];
	}, source);
}

function createMemoryStorage(): StorageLike & { values: Map<string, string> } {
	const values = new Map<string, string>();
	return {
		values,
		getItem: (key) => values.get(key) ?? null,
		setItem: (key, value) => {
			values.set(key, value);
		},
	};
}

describe('i18n foundation', () => {
	it('ships Thai as the default locale and English as a fully supported locale', () => {
		expect(DEFAULT_LANGUAGE).toBe('th');
		expect(SUPPORTED_LANGUAGES.map((language) => language.code)).toEqual(['en', 'th']);
		expect(SUPPORTED_LANGUAGES.map((language) => language.nativeName)).toEqual(['English', 'ไทย']);
	});

	it('keeps English and Thai locale keys in sync with no empty strings', () => {
		const enKeys = flattenKeys(en).sort();
		const thKeys = flattenKeys(th).sort();
		expect(thKeys).toEqual(enKeys);
		for (const key of enKeys) {
			expect(getValue(en, key)).not.toBe('');
			expect(getValue(th, key)).not.toBe('');
		}
	});

	it('translates every server and client error code in both languages', () => {
		const codes = [...Object.values(API_ERROR_CODES), ...Object.values(CLIENT_ERROR_CODES)];
		for (const code of codes) {
			const key = API_ERROR_TRANSLATION_KEYS[code as keyof typeof API_ERROR_TRANSLATION_KEYS];
			expect(key).toBeTruthy();
			expect(typeof getValue(en, key)).toBe('string');
			expect(typeof getValue(th, key)).toBe('string');
		}
	});

	it('normalizes browser language tags to supported base codes', () => {
		expect(normalizeLanguage('th-TH')).toBe('th');
		expect(normalizeLanguage('EN_us')).toBe('en');
		expect(normalizeLanguage('fr-FR')).toBeUndefined();
		expect(normalizeLanguage(null)).toBeUndefined();
		expect(normalizeLanguage('')).toBeUndefined();
	});

	it('resolves saved preference first, then browser languages, then Thai', () => {
		expect(resolveInitialLanguage({ stored: 'en', navigatorLanguages: ['th-TH'] })).toBe('en');
		expect(resolveInitialLanguage({ stored: 'th', navigatorLanguages: ['en-US'] })).toBe('th');
		expect(resolveInitialLanguage({ stored: 'fr', navigatorLanguages: ['en-GB'] })).toBe('en');
		expect(resolveInitialLanguage({ stored: null, navigatorLanguages: ['en-GB', 'th'] })).toBe('en');
		expect(resolveInitialLanguage({ navigatorLanguages: ['th-TH', 'en-US'] })).toBe('th');
		expect(resolveInitialLanguage({ navigatorLanguages: ['en-US'] })).toBe('en');
		expect(resolveInitialLanguage()).toBe('th');
	});

	it('reads and writes the persisted language preference safely', () => {
		const storage = createMemoryStorage();
		expect(readStoredLanguage(storage)).toBeUndefined();

		expect(writeStoredLanguage(storage, 'th')).toBe(true);
		expect(storage.values.get(LANGUAGE_STORAGE_KEY)).toBe('th');
		expect(readStoredLanguage(storage)).toBe('th');

		storage.setItem(LANGUAGE_STORAGE_KEY, 'fr');
		expect(readStoredLanguage(storage)).toBeUndefined();

		const throwingStorage: StorageLike = {
			getItem: () => {
				throw new Error('storage unavailable');
			},
			setItem: () => {
				throw new Error('storage unavailable');
			},
		};
		expect(readStoredLanguage(throwingStorage)).toBeUndefined();
		expect(writeStoredLanguage(throwingStorage, 'en')).toBe(false);
		expect(readStoredLanguage(null)).toBeUndefined();
		expect(writeStoredLanguage(undefined, 'en')).toBe(false);
	});

	it('initializes with Thai by default and falls back to English for missing keys', async () => {
		const defaultInstance = createI18nInstance();
		await defaultInstance.changeLanguage();
		expect(defaultInstance.language).toBe('th');
		const instance = createI18nInstance({ lng: 'th' });
		await instance.changeLanguage('th');
		expect(instance.t('navigation.status')).toBe('สถานะระบบ');

		const incompleteThai = JSON.parse(JSON.stringify(th)) as {
			navigation: Record<string, unknown>;
		};
		delete incompleteThai.navigation.status;

		const fallbackInstance = createI18nInstance({
			lng: 'th',
			resources: {
				en: { common: en },
				th: { common: incompleteThai },
			},
		});
		await fallbackInstance.changeLanguage('th');
		expect(fallbackInstance.t('navigation.status')).toBe('System status');

		await instance.changeLanguage('en');
		expect(instance.t('navigation.status')).toBe('System status');
	});

	it('translates stable API error codes with params and unknown fallback', async () => {
		const instance = createI18nInstance({ lng: 'en' });
		await instance.changeLanguage('en');
		expect(translateApiError(instance.t, 'API_NOT_FOUND')).toBe('The API route could not be found.');
		expect(translateApiError(instance.t, 'METHOD_NOT_ALLOWED')).toBe(
			'That action is not allowed on this endpoint.',
		);
		expect(translateApiError(instance.t, 'PAYLOAD_TOO_LARGE', { maxBytes: 64 })).toContain('64');
		expect(translateApiError(instance.t, 'FUTURE_UNKNOWN_CODE')).toBe(
			'Something went wrong. Try again in a moment.',
		);

		await instance.changeLanguage('th');
		expect(translateApiError(instance.t, 'API_NOT_FOUND')).toBe('ไม่พบเส้นทาง API ที่ร้องขอ');
	});

	it('formats dates and numbers with the active locale', () => {
		expect(formatDateTime('not-a-date', 'en')).toBe('');
		expect(
			formatDateTime('2026-12-16T12:00:00.000Z', 'en', {
				dateStyle: 'medium',
				timeStyle: 'short',
				timeZone: 'UTC',
			}),
		).toContain('2026');
		expect(formatNumber(1234.5, 'en')).toBe('1,234.5');
	});
});
