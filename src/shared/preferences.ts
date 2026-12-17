/**
 * Shared preference contract for saved member language preference.
 */

export const PREFERENCE_LANGUAGES = ['en', 'th'] as const;
export type PreferenceLanguage = (typeof PREFERENCE_LANGUAGES)[number];

export function isPreferenceLanguage(value: unknown): value is PreferenceLanguage {
	return typeof value === 'string' && (PREFERENCE_LANGUAGES as readonly string[]).includes(value);
}

export interface LanguagePreferenceData {
	language: PreferenceLanguage | null;
}

export function isLanguagePreferenceData(value: unknown): value is LanguagePreferenceData {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const language = (value as Record<string, unknown>).language;
	return language === null || isPreferenceLanguage(language);
}

export const PREFERENCE_THEMES = ['light', 'dark', 'system'] as const;
export type PreferenceTheme = (typeof PREFERENCE_THEMES)[number];

export function isPreferenceTheme(value: unknown): value is PreferenceTheme {
	return typeof value === 'string' && (PREFERENCE_THEMES as readonly string[]).includes(value);
}

export interface ThemePreferenceData {
	theme: PreferenceTheme | null;
}

export function isThemePreferenceData(value: unknown): value is ThemePreferenceData {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const theme = (value as Record<string, unknown>).theme;
	return theme === null || isPreferenceTheme(theme);
}
