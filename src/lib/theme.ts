import { useCallback, useEffect, useState } from 'react';
import {
	THEME_STORAGE_KEY,
	parseThemePreference,
	resolveThemePreference,
	type Theme,
	type ThemePreference,
} from '../shared/theme';

const THEME_CHANGED_EVENT = 'thepaste:theme-changed';

interface MediaQueryListLike {
	matches: boolean;
	addEventListener?: (type: string, listener: () => void) => void;
	removeEventListener?: (type: string, listener: () => void) => void;
}

interface ThemeWindowLike {
	localStorage?: {
		getItem(key: string): string | null;
		setItem(key: string, value: string): void;
	};
	matchMedia?: (query: string) => MediaQueryListLike;
	addEventListener?: (type: string, listener: () => void) => void;
	removeEventListener?: (type: string, listener: () => void) => void;
	dispatchEvent?: (event: unknown) => boolean;
	Event?: new (type: string) => unknown;
}

interface ThemeDocumentLike {
	documentElement: { dataset: Record<string, string | undefined> };
}

function getWindow(): ThemeWindowLike | undefined {
	return (globalThis as unknown as { window?: ThemeWindowLike }).window;
}

function getDocument(): ThemeDocumentLike | undefined {
	return (globalThis as unknown as { document?: ThemeDocumentLike }).document;
}

function matchDarkMedia(): MediaQueryListLike | undefined {
	return getWindow()?.matchMedia?.('(prefers-color-scheme: dark)');
}

export function readStoredThemePreference(): ThemePreference | null {
	try {
		const raw = getWindow()?.localStorage?.getItem(THEME_STORAGE_KEY) ?? null;
		return raw === null ? null : parseThemePreference(raw);
	} catch {
		return null;
	}
}

function readStoredPreference(): ThemePreference {
	return readStoredThemePreference() ?? 'system';
}

function prefersDark(): boolean {
	return matchDarkMedia()?.matches === true;
}

function applyPreference(preference: ThemePreference, systemPrefersDark: boolean): Theme {
	const theme = resolveThemePreference(preference, systemPrefersDark).theme;
	const root = getDocument()?.documentElement;
	if (root) {
		root.dataset.theme = theme;
		root.dataset.themePreference = preference;
	}
	return theme;
}

export interface ThemeController {
	preference: ThemePreference;
	theme: Theme;
	setPreference: (preference: ThemePreference) => void;
}

/**
 * Single source of truth for the theme in the browser. Every consumer shares
 * the same localStorage key and a window event, so a change in the header is
 * reflected in the settings page (and the whole document) immediately.
 */
export function useTheme(): ThemeController {
	const [preference, setPreferenceState] = useState<ThemePreference>(() =>
		getWindow() ? readStoredPreference() : 'system',
	);
	const [theme, setTheme] = useState<Theme>(() =>
		getDocument()?.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
	);

	useEffect(() => {
		const win = getWindow();
		const media = matchDarkMedia();
		const sync = () => {
			const nextPreference = readStoredPreference();
			setPreferenceState(nextPreference);
			setTheme(applyPreference(nextPreference, media?.matches === true));
		};
		sync();
		media?.addEventListener?.('change', sync);
		win?.addEventListener?.(THEME_CHANGED_EVENT, sync);
		win?.addEventListener?.('storage', sync);
		return () => {
			media?.removeEventListener?.('change', sync);
			win?.removeEventListener?.(THEME_CHANGED_EVENT, sync);
			win?.removeEventListener?.('storage', sync);
		};
	}, []);

	const setPreference = useCallback((next: ThemePreference) => {
		const win = getWindow();
		try {
			win?.localStorage?.setItem(THEME_STORAGE_KEY, next);
		} catch {
			// Storage can be unavailable in private or embedded contexts.
		}
		setPreferenceState(next);
		setTheme(applyPreference(next, prefersDark()));
		if (win?.dispatchEvent && win.Event) {
			win.dispatchEvent(new win.Event(THEME_CHANGED_EVENT));
		}
	}, []);

	return { preference, theme, setPreference };
}

/** Applies the stored/system theme and keeps it in sync with the OS. */
export function useThemeSync(): void {
	useTheme();
}
