import { ChartColumn } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ANALYTICS_MAX_RANGE_DAYS, type AnalyticsPeriod } from '../../shared/analytics';
import { buttonClass, fieldClass } from '../../lib/ui';

const PERIODS: readonly AnalyticsPeriod[] = ['7d', '30d', '90d', 'custom'];

export function AnalyticsPeriodControls({
	period,
	from,
	to,
	applying,
	onPeriodChange,
	onFromChange,
	onToChange,
	onApply,
}: {
	period: AnalyticsPeriod;
	from: string;
	to: string;
	applying: boolean;
	onPeriodChange: (period: AnalyticsPeriod) => void;
	onFromChange: (value: string) => void;
	onToChange: (value: string) => void;
	onApply: () => void;
}) {
	const { t } = useTranslation();
	return (
		<div className="rounded-card border border-line bg-surface/60 p-4">
			<fieldset>
				<legend className="text-sm font-semibold text-ink">
					{t('analytics.periods.label')}
				</legend>
				<div className="mt-3 flex flex-wrap gap-2">
					{PERIODS.map((option) => (
						<button
							key={option}
							type="button"
							aria-pressed={period === option}
							onClick={() => onPeriodChange(option)}
							className={`inline-flex min-h-10 items-center rounded-pill border px-4 py-1.5 text-sm font-semibold transition-colors ${
								period === option
									? 'border-brand bg-brand text-on-brand'
									: 'border-line bg-surface text-ink hover:bg-surface-2'
							}`}
						>
							{t(`analytics.periods.${option}`)}
						</button>
					))}
				</div>
			</fieldset>

			{period === 'custom' ? (
				<div className="mt-4 flex flex-wrap items-end gap-3">
					<div>
						<label htmlFor="analytics-from" className="block text-sm font-semibold text-ink">
							{t('analytics.periods.from')}
						</label>
						<input
							id="analytics-from"
							type="date"
							value={from}
							max={to || undefined}
							onChange={(event) =>
								onFromChange((event.target as unknown as { value: string }).value)
							}
							className={`mt-1.5 ${fieldClass}`}
						/>
					</div>
					<div>
						<label htmlFor="analytics-to" className="block text-sm font-semibold text-ink">
							{t('analytics.periods.to')}
						</label>
						<input
							id="analytics-to"
							type="date"
							value={to}
							min={from || undefined}
							onChange={(event) =>
								onToChange((event.target as unknown as { value: string }).value)
							}
							className={`mt-1.5 ${fieldClass}`}
						/>
					</div>
					<button
						type="button"
						onClick={onApply}
						disabled={applying}
						className={buttonClass('primary', 'md')}
					>
						<ChartColumn className="size-4" aria-hidden="true" />
						{applying ? t('analytics.applying') : t('analytics.apply')}
					</button>
					<p className="w-full text-xs text-muted">
						{t('analytics.periods.customHint', { maxDays: ANALYTICS_MAX_RANGE_DAYS })}
					</p>
				</div>
			) : null}
		</div>
	);
}
