import { ChevronDown, Monitor, Moon, Sun, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { updateThemePreference } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useTheme } from '../lib/theme';
import { THEME_PREFERENCES, type ThemePreference } from '../shared/theme';

const ICONS: Record<ThemePreference, LucideIcon> = {
	light: Sun,
	dark: Moon,
	system: Monitor,
};

const compactSelectClass =
	'min-h-10 cursor-pointer appearance-none rounded-pill border border-line bg-surface/70 py-1 pl-9 pr-9 text-xs font-medium text-ink shadow-[var(--shadow-inset)] backdrop-blur-md transition-[border-color,background-color] duration-[var(--motion-fast)] ease-out hover:border-line-strong hover:bg-surface-2 focus-visible:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25';

export function ThemeSelector({ compact = false }: { compact?: boolean }) {
	const { t } = useTranslation();
	const { status } = useAuth();
	const { preference, setPreference } = useTheme();

	const choose = (next: ThemePreference) => {
		if (!(THEME_PREFERENCES as readonly string[]).includes(next)) return;
		setPreference(next);
		if (status === 'authenticated') {
			void updateThemePreference(next).catch(() => undefined);
		}
	};

	if (compact) {
		const CurrentIcon = ICONS[preference];
		return (
			<label className="relative inline-flex items-center">
				<span className="sr-only">{t('theme.label')}</span>
				<CurrentIcon
					className="pointer-events-none absolute left-3 size-4 text-muted"
					aria-hidden="true"
				/>
				<select
					value={preference}
					onChange={(event) => choose((event.target as unknown as { value: string }).value as ThemePreference)}
					className={compactSelectClass}
				>
					{THEME_PREFERENCES.map((option) => (
						<option key={option} value={option}>
							{t(`theme.options.${option}`)}
						</option>
					))}
				</select>
				<ChevronDown
					className="pointer-events-none absolute right-3 size-4 text-muted"
					strokeWidth={2}
					aria-hidden="true"
				/>
			</label>
		);
	}

	return (
		<fieldset className="rounded-card border border-line bg-surface p-4">
			<legend className="px-1 text-sm font-medium text-ink">{t('theme.label')}</legend>
			<div className="mt-2 flex flex-wrap gap-2">
				{THEME_PREFERENCES.map((option) => {
					const Icon = ICONS[option];
					const active = preference === option;
					return (
						<label
							key={option}
							className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-pill border px-3.5 py-1.5 text-sm font-medium transition-[color,background-color,border-color] duration-[var(--motion-fast)] ease-out ${
								active
									? 'border-transparent bg-brand text-on-brand shadow-[var(--shadow-control)]'
									: 'rounded-card border-line bg-surface text-ink hover:border-line-strong hover:bg-surface-2'
							}`}
						>
							<input
								type="radio"
								name="theme-preference"
								value={option}
								checked={active}
								onChange={() => choose(option)}
								className="sr-only"
							/>
							<Icon className="size-4" aria-hidden="true" />
							{t(`theme.options.${option}`)}
						</label>
					);
				})}
			</div>
		</fieldset>
	);
}
