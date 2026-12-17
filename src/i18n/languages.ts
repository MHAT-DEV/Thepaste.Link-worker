/**
 * Shipped language codes. To add a language:
 * 1. Add its code below.
 * 2. Add `src/locales/<code>/common.json` and register the resource in `src/i18n/config.ts`.
 * 3. Add its metadata to `SUPPORTED_LANGUAGES` below.
 */
export const SUPPORTED_LANGUAGE_CODES = ['en', 'th'] as const;

export type SupportedLanguage = (typeof SUPPORTED_LANGUAGE_CODES)[number];

export interface LanguageDefinition {
	readonly code: SupportedLanguage;
	readonly nativeName: string;
	readonly dir: 'ltr' | 'rtl';
}

export const SUPPORTED_LANGUAGES = [
	{ code: 'en', nativeName: 'English', dir: 'ltr' },
	{ code: 'th', nativeName: 'ไทย', dir: 'ltr' },
] as const satisfies readonly LanguageDefinition[];

export const DEFAULT_LANGUAGE: SupportedLanguage = 'th';

export function isSupportedLanguage(value: string): value is SupportedLanguage {
	return (SUPPORTED_LANGUAGE_CODES as readonly string[]).includes(value);
}

export function normalizeLanguage(tag: string | null | undefined): SupportedLanguage | undefined {
	if (!tag) return undefined;
	const base = tag.trim().toLowerCase().split(/[-_]/)[0];
	return isSupportedLanguage(base) ? base : undefined;
}

export function getLanguageDefinition(code: SupportedLanguage): LanguageDefinition {
	const definition = SUPPORTED_LANGUAGES.find((language) => language.code === code);
	return definition ?? SUPPORTED_LANGUAGES[0];
}

export interface ResolveLanguageOptions {
	stored?: string | null;
	/** Usually `[...navigator.languages, navigator.language]`. */
	navigatorLanguages?: readonly string[];
	fallback?: SupportedLanguage;
}

export interface NavigatorLanguageLike {
	languages?: readonly string[];
	language?: string;
}

/** Collects browser language tags in preference order. */
export function collectNavigatorLanguages(nav?: NavigatorLanguageLike | null): string[] {
	if (!nav) return [];
	const tags = [...(Array.isArray(nav.languages) ? nav.languages : [])];
	if (typeof nav.language === 'string' && nav.language.length > 0) tags.push(nav.language);
	return tags;
}

/**
 * Resolves the initial UI language:
 * 1. a valid saved preference wins and is never overridden by the browser,
 * 2. otherwise the first supported browser language is used,
 * 3. otherwise the application default (Thai).
 */
export function resolveInitialLanguage(options: ResolveLanguageOptions = {}): SupportedLanguage {
	const fallback = options.fallback ?? DEFAULT_LANGUAGE;
	const normalizedStored = normalizeLanguage(options.stored);
	if (normalizedStored) return normalizedStored;
	for (const tag of options.navigatorLanguages ?? []) {
		const normalized = normalizeLanguage(tag);
		if (normalized) return normalized;
	}
	return fallback;
}

/**
 * Returns the language to adopt after a browser `languagechange` event, or
 * null when a manual preference exists or the detected language is unchanged.
 */
export function resolveLanguageChange(
	options: ResolveLanguageOptions & { current?: SupportedLanguage },
): SupportedLanguage | null {
	if (normalizeLanguage(options.stored)) return null;
	const next = resolveInitialLanguage({ ...options, stored: null });
	return options.current === next ? null : next;
}
