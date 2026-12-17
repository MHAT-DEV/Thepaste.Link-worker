import i18next, { type i18n as I18nInstance, type InitOptions } from 'i18next';
import en from '../locales/en/common.json';
import th from '../locales/th/common.json';
import { DEFAULT_LANGUAGE, SUPPORTED_LANGUAGE_CODES } from './languages';

export const defaultNS = 'common';

export const resources = {
	en: { common: en },
	th: { common: th },
} as const;

export const I18N_OPTIONS: InitOptions = {
	resources,
	lng: DEFAULT_LANGUAGE,
	// English remains the source-of-truth fallback for missing keys even though
	// Thai is the default UI language.
	fallbackLng: 'en',
	supportedLngs: [...SUPPORTED_LANGUAGE_CODES],
	defaultNS,
	ns: [defaultNS],
	load: 'languageOnly',
	interpolation: { escapeValue: false },
	returnNull: false,
	returnEmptyString: false,
	initAsync: false,
};

export function createI18nInstance(options: InitOptions = {}): I18nInstance {
	const instance = i18next.createInstance();
	void instance.init({ ...I18N_OPTIONS, ...options });
	return instance;
}
