export const THEME_STORAGE_KEY = 'thepaste:theme';

export const THEME_PREFERENCES = ['light', 'dark', 'system'] as const;
export type ThemePreference = (typeof THEME_PREFERENCES)[number];
export type Theme = 'light' | 'dark';

export function isThemePreference(value: unknown): value is ThemePreference {
	return typeof value === 'string' && (THEME_PREFERENCES as readonly string[]).includes(value);
}

export function parseThemePreference(stored: string | null): ThemePreference {
	return isThemePreference(stored) ? stored : 'system';
}

export function resolveThemePreference(
	stored: string | null,
	prefersDark: boolean,
): { preference: ThemePreference; theme: Theme } {
	const preference = parseThemePreference(stored);
	if (preference === 'system') return { preference, theme: prefersDark ? 'dark' : 'light' };
	return { preference, theme: preference };
}

/** Backward-compatible resolver used by tests and the boot script. */
export function resolveTheme(stored: string | null, prefersDark: boolean): Theme {
	return resolveThemePreference(stored, prefersDark).theme;
}
