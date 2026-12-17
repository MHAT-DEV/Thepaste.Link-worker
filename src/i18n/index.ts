import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { I18N_OPTIONS } from './config';
import {
	DEFAULT_LANGUAGE,
	collectNavigatorLanguages,
	getLanguageDefinition,
	normalizeLanguage,
	resolveInitialLanguage,
	resolveLanguageChange,
	type NavigatorLanguageLike,
	type SupportedLanguage,
} from './languages';
import { readStoredLanguage, writeStoredLanguage, type StorageLike } from './storage';

interface BrowserWindowLike {
	localStorage?: StorageLike;
	navigator?: NavigatorLanguageLike;
	addEventListener?: (type: string, listener: () => void) => void;
	removeEventListener?: (type: string, listener: () => void) => void;
}

interface BrowserDocumentLike {
	documentElement: { lang: string; dir: string };
}

function getWindow(): BrowserWindowLike | undefined {
	return (globalThis as unknown as { window?: BrowserWindowLike }).window;
}

function getDocument(): BrowserDocumentLike | undefined {
	return (globalThis as unknown as { document?: BrowserDocumentLike }).document;
}

function getBrowserStorage(): StorageLike | null {
	try {
		return getWindow()?.localStorage ?? null;
	} catch {
		return null;
	}
}

function getBrowserLanguages(): string[] {
	const nav =
		getWindow()?.navigator ?? (globalThis as unknown as { navigator?: NavigatorLanguageLike }).navigator;
	return collectNavigatorLanguages(nav);
}

function applyDocumentLanguage(language: string): void {
	const doc = getDocument();
	if (!doc) return;
	const normalized = normalizeLanguage(language) ?? DEFAULT_LANGUAGE;
	doc.documentElement.lang = normalized;
	doc.documentElement.dir = getLanguageDefinition(normalized).dir;
}

export function resolveBrowserLanguage(): SupportedLanguage {
	return resolveInitialLanguage({
		stored: readStoredLanguage(getBrowserStorage()),
		navigatorLanguages: getBrowserLanguages(),
		fallback: DEFAULT_LANGUAGE,
	});
}

export function persistLanguage(language: SupportedLanguage): void {
	writeStoredLanguage(getBrowserStorage(), language);
}

/** Value currently saved manually in localStorage, if any. */
export function readManualLanguage(): SupportedLanguage | null {
	return readStoredLanguage(getBrowserStorage()) ?? null;
}

const initialLanguage = resolveBrowserLanguage();
const i18n = i18next.createInstance();

i18n.on('languageChanged', applyDocumentLanguage);
void i18n.use(initReactI18next).init({
	...I18N_OPTIONS,
	lng: initialLanguage,
	react: { useSuspense: false },
});
applyDocumentLanguage(initialLanguage);

const browserWindow = getWindow();
browserWindow?.addEventListener?.('languagechange', () => {
	const current = normalizeLanguage(i18n.resolvedLanguage ?? i18n.language) ?? DEFAULT_LANGUAGE;
	const next = resolveLanguageChange({
		stored: readStoredLanguage(getBrowserStorage()) ?? null,
		navigatorLanguages: getBrowserLanguages(),
		fallback: DEFAULT_LANGUAGE,
		current,
	});
	if (next) void i18n.changeLanguage(next);
});
export default i18n;
