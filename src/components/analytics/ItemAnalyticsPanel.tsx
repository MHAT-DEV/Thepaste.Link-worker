import { ChartBar, RotateCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { fetchItemAnalytics } from '../../lib/api';
import { buttonClass } from '../../lib/ui';
import {
	formatAnalyticsTimestamp,
	type AnalyticsContentType,
	type AnalyticsItemReport,
} from '../../shared/analytics';
import { AnalyticsDelayNotice } from './AnalyticsReportView';
import { AnalyticsBarChart, AnalyticsLineChart } from './AnalyticsCharts';

type ItemState =
	| { status: 'loading' }
	| { status: 'ready'; report: AnalyticsItemReport }
	| { status: 'error' };

/**
 * Owner-only per-item analytics. The request is sent only when the user opens
 * the panel; there is no polling and no background refresh.
 */
export function ItemAnalyticsPanel({
	contentType,
	id,
}: {
	contentType: AnalyticsContentType;
	id: string;
}) {
	const { t, i18n } = useTranslation();
	const locale = i18n.resolvedLanguage ?? i18n.language;
	const [open, setOpen] = useState(false);
	const [reloadKey, setReloadKey] = useState(0);
	const [state, setState] = useState<ItemState>({ status: 'loading' });

	useEffect(() => {
		if (!open) return;
		const controller = new AbortController();
		setState({ status: 'loading' });
		fetchItemAnalytics(contentType, id, { period: '30d' }, controller.signal)
			.then((report) => {
				if (!controller.signal.aborted) setState({ status: 'ready', report });
			})
			.catch(() => {
				if (!controller.signal.aborted) setState({ status: 'error' });
			});
		return () => controller.abort();
	}, [open, contentType, id, reloadKey]);

	const report = state.status === 'ready' ? state.report : null;
	return (
		<div className="w-full">
			<button
				type="button"
				aria-expanded={open}
				onClick={() => setOpen((value) => !value)}
				className={buttonClass('ghost', 'sm', 'min-h-10')}
			>
				<ChartBar className="size-4" aria-hidden="true" />
				{open ? t('analytics.item.hide') : t('analytics.item.show')}
			</button>

			{open ? (
				<section
					aria-label={t('analytics.item.label')}
					className="mt-3 rounded-card border border-line bg-paper p-4"
				>
					{state.status === 'loading' ? (
						<p role="status" className="text-sm text-muted">
							{t('analytics.loading')}
						</p>
					) : state.status === 'error' ? (
						<div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-ink">
							<span>{t('analytics.errors.item')}</span>
							<button
								type="button"
								onClick={() => setReloadKey((value) => value + 1)}
								className="font-semibold underline underline-offset-4"
							>
								{t('analytics.retry')}
							</button>
						</div>
					) : report ? (
						<div className="space-y-4">
							<AnalyticsDelayNotice
								cutoff={report.cutoff}
								rangeLabel={`${t(`analytics.periods.${report.period}`)} · ${report.range.fromDay} → ${report.range.toDay} (${report.range.timezone})`}
							/>
							<dl className="grid gap-3 sm:grid-cols-3">
								<div>
									<dt className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">
										{t('analytics.columns.views')}
									</dt>
									<dd className="mt-1 text-2xl font-semibold tabular-nums text-ink">
										{report.totals.views}
									</dd>
								</div>
								<div>
									<dt className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">
										{t('analytics.cards.uniqueVisitors')}
									</dt>
									<dd className="mt-1 text-2xl font-semibold tabular-nums text-ink">
										{report.totals.uniqueVisitors}
									</dd>
								</div>
								<div>
									<dt className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">
										{t('analytics.columns.linkClicks')}
									</dt>
									<dd className="mt-1 text-2xl font-semibold tabular-nums text-ink">
										{report.totals.bioLinkClicks}
									</dd>
								</div>
							</dl>
							{report.timeseries.length > 0 ? (
								<AnalyticsLineChart
									points={report.timeseries}
									metric="views"
									label={t('analytics.charts.viewsOverTime')}
								/>
							) : (
								<p className="text-sm text-muted">{t('analytics.empty.chart')}</p>
							)}
							<div className="grid gap-4 sm:grid-cols-2">
								{report.devices.length > 0 ? (
									<AnalyticsBarChart
										buckets={report.devices}
										label={t('analytics.charts.devices')}
										formatKey={(key) => t(`analytics.devices.${key}`)}
									/>
								) : null}
								{report.referrers.length > 0 ? (
									<AnalyticsBarChart
										buckets={report.referrers}
										label={t('analytics.charts.referrers')}
										formatKey={(key) =>
											key === 'direct'
												? t('analytics.referrers.direct')
												: key === 'internal'
													? t('analytics.referrers.internal')
													: key
										}
									/>
								) : null}
								{report.countries.length > 0 ? (
									<AnalyticsBarChart
										buckets={report.countries}
										label={t('analytics.charts.countries')}
										formatKey={(key) =>
											key === 'unknown' ? t('analytics.unknown') : key
										}
									/>
								) : null}
							</div>
							{report.bioLinks.length > 0 ? (
								<ul className="space-y-1.5 text-sm" aria-label={t('analytics.item.links')}>
									{report.bioLinks.map((link) => (
										<li key={link.id} className="flex items-center justify-between gap-3">
											<span className="truncate font-medium text-ink">{link.title}</span>
											<span className="font-mono text-xs tabular-nums text-muted">
												{link.clicks}
											</span>
										</li>
									))}
								</ul>
							) : null}
							<div className="flex items-center justify-between gap-3">
								<p className="text-xs text-muted">
									{t('analytics.generatedAt', {
										timestamp: formatAnalyticsTimestamp(report.generatedAt, locale),
									})}
								</p>
								<button
									type="button"
									onClick={() => setReloadKey((value) => value + 1)}
									className={buttonClass('secondary', 'sm')}
								>
									<RotateCw className="size-4" aria-hidden="true" />
									{t('analytics.refresh')}
								</button>
							</div>
						</div>
					) : null}
				</section>
			) : null}
		</div>
	);
}
