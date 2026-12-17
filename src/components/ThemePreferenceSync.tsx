import { useEffect } from 'react';
import { fetchThemePreference, updateThemePreference } from '../lib/api';
import { useAuth } from '../lib/auth';
import { readStoredThemePreference, useTheme } from '../lib/theme';

/**
 * Loads a signed-in member's saved theme preference once the session is known.
 * Guests keep the local saved preference (System by default).
 */
export function ThemePreferenceSync() {
	const { status } = useAuth();
	const { preference, setPreference } = useTheme();

	useEffect(() => {
		if (status !== 'authenticated') return;
		const controller = new AbortController();

		fetchThemePreference(controller.signal)
			.then((saved) => {
				if (controller.signal.aborted) return;
				if (saved.theme) {
					if (saved.theme !== preference) setPreference(saved.theme);
					return;
				}
				const localManual = readStoredThemePreference();
				if (localManual) {
					void updateThemePreference(localManual, controller.signal).catch(() => undefined);
				}
			})
			.catch(() => undefined);

		return () => controller.abort();
		// Run when auth status changes; preference changes are handled locally.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [status, setPreference]);

	return null;
}
