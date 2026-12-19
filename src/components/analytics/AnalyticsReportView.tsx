import { Clock3, RotateCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
	formatAnalyticsTimestamp,
	type AnalyticsReport,
} from '../../shared/analytics';
import { buttonClass, panelClass, plainEyebrowClass, sectionTitleClass } from '../../lib/ui';
import {
	AnalyticsBarChart,
	AnalyticsDonutChart,
	AnalyticsLineChart,
} from './AnalyticsCharts';

export function AnalyticsDelayNotice({
	cutoff,
	rangeLabel,
}: {
	cutoff: string;
	rangeLabel: string;
}) {
	const { t, i18n } = useTranslation();
	const locale = i18n.resolvedLanguage ?? i18n.language;
	return (
		<div
			className="flex flex-wrap items-start gap-3 rounded-card border border-line border-l-2 border-l-accent bg-paper p-4 text-sm leading-relaxed text-ink"
			role="note"
		>
			<Clock3 className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden="true" />
			<div className="min-w-0 space-y-1">
				<p className="font-semibold">{t('analytics.delay.notice')}</p>
				<p className="text-muted">
					{t('analytics.delay.latest', {
						timestamp: formatAnalyticsTimestamp(cutoff, locale),
					})}
				</p>
				<p className="font-mono text-xs text-muted">
					{t('analytics.delay.period', { period: rangeLabel })}
				</p>
			</div>
		</div>
	);
}

function contentTypeLabel(t: (key: string) => string, key: string): string {
	return t(`analytics.contentTypes.${key}`);
}

function MetricCard({
	label,
	value,
	hint,
}: {
	label: string;
	value: number;
	hint?: string;
}) {
	return (
		<div className="rounded-card border border-line bg-surface-2/60 p-4">
			<p className="text-sm font-semibold text-muted">{label}</p>
			<p className="mt-2 text-3xl font-semibold tabular-nums tracking-[-0.03em] text-ink">
				{value}
			</p>
			{hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
		</div>
	);
}

function ChartPanel({
	title,
	description,
	children,
}: {
	title: string;
	description?: string;
	children: ReactNode;
}) {
	return (
		<article className={`${panelClass} min-w-0`}>
			<h3 className="text-lg font-bold tracking-[-0.02em] text-ink">{title}</h3>
			{description ? <p className="mt-1 text-sm text-muted">{description}</p> : null}
			<div className="mt-4">{children}</div>
		</article>
	);
}

function EmptyChart({ label }: { label: string }) {
	return (
		<p className="rounded-card border border-dashed border-line bg-paper p-4 text-sm text-muted">
			{label}
		</p>
	);
}

function RankedTable({
	title,
	rows,
	emptyLabel,
	firstColumnLabel,
}: {
	title: string;
	rows: { key: string; label: string; primary: number; secondary?: number }[];
	emptyLabel: string;
	firstColumnLabel: string;
}) {
	const { t } = useTranslation();
	return (
		<article className={`${panelClass} min-w-0`}>
			<h3 className="text-lg font-bold tracking-[-0.02em] text-ink">{title}</h3>
			{rows.length === 0 ? (
				<p className="mt-3 text-sm text-muted">{emptyLabel}</p>
			) : (
				<table className="mt-4 w-full border-collapse text-sm">
					<thead>
						<tr className="border-b border-line text-left text-xs uppercase tracking-[0.08em] text-muted">
							<th scope="col" className="py-2 pr-3 font-semibold">
								{firstColumnLabel}
							</th>
							<th scope="col" className="py-2 pr-3 text-right font-semibold">
								{t('analytics.columns.views')}
							</th>
							{rows.some((row) => row.secondary !== undefined) ? (
								<th scope="col" className="py-2 text-right font-semibold">
									{t('analytics.columns.linkClicks')}
								</th>
							) : null}
						</tr>
					</thead>
					<tbody>
						{rows.map((row) => (
							<tr key={row.key} className="border-b border-line/60 last:border-0">
								<td className="max-w-[24rem] truncate py-2 pr-3 font-medium text-ink">
									{row.label}
								</td>
								<td className="py-2 pr-3 text-right font-mono tabular-nums text-ink">
									{row.primary}
								</td>
								{rows.some((entry) => entry.secondary !== undefined) ? (
									<td className="py-2 text-right font-mono tabular-nums text-ink">
										{row.secondary ?? 0}
									</td>
								) : null}
							</tr>
						))}
					</tbody>
				</table>
			)}
		</article>
	);
}

function rangeLabel(report: AnalyticsReport, translatedPeriod: string): string {
	return `${translatedPeriod} · ${report.range.fromDay} → ${report.range.toDay} (${report.range.timezone})`;
}

export function AnalyticsReportView({
	report,
	onRefresh,
	refreshing = false,
	heading,
}: {
	report: AnalyticsReport;
	onRefresh?: () => void;
	refreshing?: boolean;
	heading?: string;
}) {
	const { t, i18n } = useTranslation();
	const locale = i18n.resolvedLanguage ?? i18n.language;
	const period = t(`analytics.periods.${report.period}`);
	const bucketFormatter = (key: string) => {
		if (key === 'unknown') return t('analytics.unknown');
		if (key === 'direct') return t('analytics.referrers.direct');
		if (key === 'internal') return t('analytics.referrers.internal');
		return key;
	};

	return (
		<div className="space-y-6">
			{heading ? <h2 className={sectionTitleClass}>{heading}</h2> : null}
			<AnalyticsDelayNotice cutoff={report.cutoff} rangeLabel={rangeLabel(report, period)} />
			{onRefresh ? (
				<div className="flex flex-wrap items-center justify-between gap-3">
					<p className="text-sm text-muted">
						{t('analytics.generatedAt', {
							timestamp: formatAnalyticsTimestamp(report.generatedAt, locale),
						})}
					</p>
					<button
						type="button"
						onClick={onRefresh}
						disabled={refreshing}
						className={buttonClass('secondary', 'sm')}
					>
						<RotateCw
							className={`size-4 ${refreshing ? 'motion-safe:animate-spin' : ''}`}
							aria-hidden="true"
						/>
						{refreshing ? t('analytics.refreshing') : t('analytics.refresh')}
					</button>
				</div>
			) : null}

			<section aria-labelledby="analytics-overview-title" className="space-y-4">
				<div>
					<p className={plainEyebrowClass}>{t('analytics.cards.eyebrow')}</p>
					<h2 id="analytics-overview-title" className={`mt-2 ${sectionTitleClass}`}>
						{t('analytics.cards.title')}
					</h2>
				</div>
				<dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
					<MetricCard label={t('analytics.cards.totalViews')} value={report.totals.views} />
					<MetricCard
						label={t('analytics.cards.uniqueVisitors')}
						value={report.totals.uniqueVisitors}
						hint={t('analytics.cards.uniqueHint')}
					/>
					<MetricCard
						label={t('analytics.cards.shortLinkViews')}
						value={report.totals.shortLinkViews}
					/>
					<MetricCard
						label={t('analytics.cards.pasteViews')}
						value={report.totals.pasteViews}
					/>
					<MetricCard label={t('analytics.cards.bioViews')} value={report.totals.bioViews} />
					<MetricCard
						label={t('analytics.cards.bioLinkClicks')}
						value={report.totals.bioLinkClicks}
					/>
					<MetricCard label={t('analytics.cards.viewsToday')} value={report.totals.viewsToday} />
					<MetricCard label={t('analytics.cards.viewsThisWeek')} value={report.totals.viewsThisWeek} />
					<MetricCard label={t('analytics.cards.viewsThisMonth')} value={report.totals.viewsThisMonth} />
				</dl>
				<p className="text-xs leading-relaxed text-muted">{t('analytics.cards.windowNote')}</p>
			</section>

			<div className="grid gap-5 lg:grid-cols-2">
				<ChartPanel title={t('analytics.charts.viewsOverTime')}>
					{report.timeseries.length > 0 ? (
						<AnalyticsLineChart
							points={report.timeseries}
							metric="views"
							label={t('analytics.charts.viewsOverTime')}
						/>
					) : (
						<EmptyChart label={t('analytics.empty.chart')} />
					)}
				</ChartPanel>
				<ChartPanel title={t('analytics.charts.uniqueOverTime')}>
					{report.timeseries.length > 0 ? (
						<AnalyticsLineChart
							points={report.timeseries}
							metric="uniqueVisitors"
							label={t('analytics.charts.uniqueOverTime')}
						/>
					) : (
						<EmptyChart label={t('analytics.empty.chart')} />
					)}
				</ChartPanel>
				<ChartPanel title={t('analytics.charts.byContentType')}>
					{report.byContentType.length > 0 ? (
						<AnalyticsDonutChart
							buckets={report.byContentType}
							label={t('analytics.charts.byContentType')}
							formatKey={(key) => contentTypeLabel(t, key)}
						/>
					) : (
						<EmptyChart label={t('analytics.empty.chart')} />
					)}
				</ChartPanel>
				<ChartPanel title={t('analytics.charts.devices')}>
					{report.devices.length > 0 ? (
						<AnalyticsDonutChart
							buckets={report.devices}
							label={t('analytics.charts.devices')}
							formatKey={(key) => t(`analytics.devices.${key}`)}
						/>
					) : (
						<EmptyChart label={t('analytics.empty.chart')} />
					)}
				</ChartPanel>
				<ChartPanel title={t('analytics.charts.referrers')}>
					{report.referrers.length > 0 ? (
						<AnalyticsBarChart
							buckets={report.referrers}
							label={t('analytics.charts.referrers')}
							formatKey={bucketFormatter}
						/>
					) : (
						<EmptyChart label={t('analytics.empty.chart')} />
					)}
				</ChartPanel>
				<ChartPanel title={t('analytics.charts.countries')}>
					{report.countries.length > 0 ? (
						<AnalyticsBarChart
							buckets={report.countries}
							label={t('analytics.charts.countries')}
							formatKey={(key) =>
								key === 'unknown' ? t('analytics.unknown') : key
							}
						/>
					) : (
						<EmptyChart label={t('analytics.empty.chart')} />
					)}
				</ChartPanel>
				<ChartPanel title={t('analytics.charts.browsers')}>
					{report.browsers.length > 0 ? (
						<AnalyticsBarChart
							buckets={report.browsers}
							label={t('analytics.charts.browsers')}
							formatKey={(key) => t(`analytics.browsers.${key}`)}
						/>
					) : (
						<EmptyChart label={t('analytics.empty.chart')} />
					)}
				</ChartPanel>
				<ChartPanel title={t('analytics.charts.operatingSystems')}>
					{report.operatingSystems.length > 0 ? (
						<AnalyticsBarChart
							buckets={report.operatingSystems}
							label={t('analytics.charts.operatingSystems')}
							formatKey={(key) => t(`analytics.operatingSystems.${key}`)}
						/>
					) : (
						<EmptyChart label={t('analytics.empty.chart')} />
					)}
				</ChartPanel>
			</div>

			<div className="grid gap-5 lg:grid-cols-2">
				<RankedTable
					title={t('analytics.tables.topContent')}
					rows={report.topContent.map((row) => ({
						key: `${row.contentType}:${row.id}`,
						label: `${contentTypeLabel(t, row.contentType)} · ${row.label}`,
						primary: row.views,
					}))}
					emptyLabel={t('analytics.empty.table')}
					firstColumnLabel={t('analytics.columns.content')}
				/>
				<RankedTable
					title={t('analytics.tables.bioPerformance')}
					rows={report.bioPerformance.map((row) => ({
						key: row.id,
						label: `@${row.username}${row.title ? ` · ${row.title}` : ''}`,
						primary: row.views,
						secondary: row.linkClicks,
					}))}
					emptyLabel={t('analytics.empty.table')}
					firstColumnLabel={t('analytics.columns.profile')}
				/>
			</div>
		</div>
	);
}
