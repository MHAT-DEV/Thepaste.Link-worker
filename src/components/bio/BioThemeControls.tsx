import { Check } from 'lucide-react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { bioPaletteClasses, themePresetConfig } from '../../lib/bio';
import {
	BIO_PALETTES,
	BIO_THEME_IDS,
	type BioThemeId,
} from '../../shared/bio';

type ColorKind = 'background' | 'textColor' | 'accentColor';

const COLOR_GROUPS: ReadonlyArray<{
	kind: ColorKind;
	labelKey: string;
	classNamePrefix: string;
	options: readonly { id: string; value: string }[];
}> = [
	{
		kind: 'background',
		labelKey: 'bio.editor.appearance.backgroundLabel',
		classNamePrefix: 'bio-surface',
		options: BIO_PALETTES.background,
	},
	{
		kind: 'textColor',
		labelKey: 'bio.editor.appearance.textLabel',
		classNamePrefix: 'bio-text',
		options: BIO_PALETTES.text,
	},
	{
		kind: 'accentColor',
		labelKey: 'bio.editor.appearance.accentLabel',
		classNamePrefix: 'bio-accent',
		options: BIO_PALETTES.accent,
	},
];

interface BioThemeControlsProps {
	theme: BioThemeId;
	background: string;
	textColor: string;
	accentColor: string;
	disabled?: boolean;
	onThemeChange: (theme: BioThemeId) => void;
	onColorChange: (kind: ColorKind, value: string) => void;
}

export function BioThemeControls({
	theme,
	background,
	textColor,
	accentColor,
	disabled = false,
	onThemeChange,
	onColorChange,
}: BioThemeControlsProps) {
	const { t } = useTranslation();
	const baseId = useId();
	const selectedValues: Record<ColorKind, string> = {
		background,
		textColor,
		accentColor,
	};

	return (
		<div className="space-y-6">
			<fieldset disabled={disabled}>
				<legend className="text-sm font-semibold text-ink">
					{t('bio.editor.appearance.themeLabel')}
				</legend>
				<p className="mt-1 text-xs leading-relaxed text-muted">
					{t('bio.editor.appearance.themeHint')}
				</p>
				<div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
					{BIO_THEME_IDS.map((id) => {
						const selected = theme === id;
						return (
							<button
								key={id}
								type="button"
								aria-pressed={selected}
								aria-label={t('bio.editor.appearance.themeOption', {
									theme: t(`bio.themes.${id}`),
								})}
								onClick={() => onThemeChange(id)}
								disabled={disabled}
								className={`group relative border p-2 text-left transition-colors ${
									selected
										? 'rounded-card border-brand bg-surface shadow-[var(--shadow-control)]'
										: 'rounded-card border-line bg-paper hover:bg-surface'
								} disabled:cursor-not-allowed disabled:opacity-60`}
							>
								<span
									aria-hidden="true"
									className={`bio-preset-chip rounded-pill border border-line ${bioPaletteClasses(
										themePresetConfig(id),
									)}`}
								>
									<span className="bio-preset-bg" />
									<span className="bio-preset-fg" />
									<span className="bio-preset-accent" />
								</span>
								<span className="mt-2 flex items-center justify-between gap-2 text-xs font-semibold text-ink">
									<span>{t(`bio.themes.${id}`)}</span>
									{selected ? (
										<Check className="size-4 shrink-0 text-brand" aria-hidden="true" />
									) : null}
								</span>
							</button>
						);
					})}
				</div>
			</fieldset>

			<div className="grid gap-5 sm:grid-cols-3">
				{COLOR_GROUPS.map((group) => (
					<fieldset key={group.kind} disabled={disabled}>
						<legend className="text-sm font-semibold text-ink">
							{t(group.labelKey)}
						</legend>
						<div className="mt-2 flex flex-wrap gap-2" role="group" aria-label={t(group.labelKey)}>
							{group.options.map((option) => {
								const selected = selectedValues[group.kind] === option.value;
								const colorName = t(`bio.colors.${option.id}`);
								const swatchId = `${baseId}-${group.kind}-${option.id}`;
								return (
									<button
										key={option.value}
										id={swatchId}
										type="button"
										aria-pressed={selected}
										aria-label={t('bio.editor.appearance.colorOption', {
											group: t(group.labelKey),
											color: colorName,
										})}
										title={colorName}
										onClick={() => onColorChange(group.kind, option.value)}
										disabled={disabled}
										className={`inline-flex size-10 items-center justify-center border p-1 transition-transform hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60 ${
											selected
												? 'border-brand shadow-[var(--shadow-control)]'
												: 'border-line'
										}`}
									>
										<span
											aria-hidden="true"
											className={`inline-flex size-full items-center justify-center border border-line/40 ${group.classNamePrefix}-${option.id}`}
										>
											<span
												className={
													group.kind === 'background'
														? 'bio-preset-bg block size-full'
														: group.kind === 'textColor'
															? 'bio-preset-fg block size-full'
															: 'bio-preset-accent block size-full'
												}
											/>
										</span>
									</button>
								);
							})}
						</div>
					</fieldset>
				))}
			</div>
		</div>
	);
}

export type { ColorKind };
