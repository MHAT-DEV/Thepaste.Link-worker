import { ChevronDown, Languages } from 'lucide-react';
import type { ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { persistLanguage } from '../i18n';
import { DEFAULT_LANGUAGE, SUPPORTED_LANGUAGES, normalizeLanguage } from '../i18n/languages';
import { updateLanguagePreference } from '../lib/api';
import { useAuth } from '../lib/auth';

export function LanguageSelector() {
	const { t, i18n } = useTranslation();
	const { status } = useAuth();
	const current = normalizeLanguage(i18n.resolvedLanguage ?? i18n.language) ?? DEFAULT_LANGUAGE;

	const handleChange = (event: ChangeEvent<HTMLSelectElement>) => {
		const next = normalizeLanguage((event.target as unknown as { value: string }).value);
		if (!next || next === current) return;
		persistLanguage(next);
		void i18n.changeLanguage(next);
		if (status === 'authenticated') {
			void updateLanguagePreference(next).catch(() => undefined);
		}
	};

	return (
		<div className="relative inline-flex items-center">
			<Languages className="pointer-events-none absolute left-3 size-4 text-muted" aria-hidden="true" />
			<select
				value={current}
				onChange={handleChange}
				aria-label={t('language.label')}
				className="min-h-10 cursor-pointer appearance-none rounded-pill border border-line bg-surface/70 py-1 pl-9 pr-9 text-xs font-medium text-ink shadow-[var(--shadow-inset)] backdrop-blur-md transition-[border-color,background-color] duration-[var(--motion-fast)] ease-out hover:border-line-strong hover:bg-surface-2 focus-visible:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25"
			>
				{SUPPORTED_LANGUAGES.map((language) => (
					<option key={language.code} value={language.code}>
						{language.nativeName}
					</option>
				))}
			</select>
			<ChevronDown
				className="pointer-events-none absolute right-3 size-4 text-muted"
				strokeWidth={2}
				aria-hidden="true"
			/>
		</div>
	);
}
