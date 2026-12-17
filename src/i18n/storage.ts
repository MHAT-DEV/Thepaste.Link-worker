import { normalizeLanguage, type SupportedLanguage } from './languages';

export const LANGUAGE_STORAGE_KEY = 'thepaste:language';

export interface StorageLike {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
}

export function readStoredLanguage(
	storage: StorageLike | null | undefined,
	key = LANGUAGE_STORAGE_KEY,
): SupportedLanguage | undefined {
	if (!storage) return undefined;
	try {
		return normalizeLanguage(storage.getItem(key));
	} catch {
		return undefined;
	}
}

export function writeStoredLanguage(
	storage: StorageLike | null | undefined,
	language: SupportedLanguage,
	key = LANGUAGE_STORAGE_KEY,
): boolean {
	if (!storage) return false;
	try {
		storage.setItem(key, language);
		return true;
	} catch {
		return false;
	}
}
