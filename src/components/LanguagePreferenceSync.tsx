import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { persistLanguage, readManualLanguage } from '../i18n';
import { normalizeLanguage } from '../i18n/languages';
import { fetchLanguagePreference, updateLanguagePreference } from '../lib/api';
import { useAuth } from '../lib/auth';

/**
 * Loads a signed-in member's saved language preference once the session is
 * known. Guests keep the local saved preference / Thai default.
 */
export function LanguagePreferenceSync() {
	const { status } = useAuth();
	const { i18n } = useTranslation();

	useEffect(() => {
		if (status !== 'authenticated') return;
		const controller = new AbortController();

		fetchLanguagePreference(controller.signal)
			.then((preference) => {
				if (controller.signal.aborted) return;
				if (preference.language) {
					const next = normalizeLanguage(preference.language);
					if (!next) return;
					persistLanguage(next);
					const current = normalizeLanguage(i18n.resolvedLanguage ?? i18n.language);
					if (current !== next) void i18n.changeLanguage(next);
					return;
				}
				// No account preference yet: keep an existing manual local choice and sync it.
				const localManual = readManualLanguage();
				if (localManual) {
					void updateLanguagePreference(localManual, controller.signal).catch(() => undefined);
				}
			})
			.catch(() => undefined);

		return () => controller.abort();
	}, [status, i18n]);

	return null;
}
