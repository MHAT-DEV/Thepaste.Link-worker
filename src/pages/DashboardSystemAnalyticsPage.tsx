import { Database, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnalyticsPeriodControls } from '../components/analytics/AnalyticsPeriodControls';
import { AnalyticsReportView } from '../components/analytics/AnalyticsReportView';
import { Alert } from '../components/ui/Alert';
import { PageHeader } from '../components/ui/PageHeader';
import { Spinner } from '../components/ui/Spinner';
import { fetchAdminAnalytics, type AnalyticsQuery } from '../lib/api';
import { formatAnalyticsTimestamp, type AdminAnalyticsData, type AnalyticsPeriod } from '../shared/analytics';

type AdminState =
	| { status: 'loading' }
	| { status: 'ready'; data: AdminAnalyticsData }
	| { status: 'error' };

export function DashboardSystemAnalyticsPage() {
	const { t, i18n } = useTranslation();
	const locale = i18n.resolvedLanguage ?? i18n.language;
	const [period, setPeriod] = useState<AnalyticsPeriod>('30d');
	const [from, setFrom] = useState('');
	const [to, setTo] = useState('');
	const [applied, setApplied] = useState<AnalyticsQuery>({ period: '30d' });
	const [reloadKey, setReloadKey] = useState(0);
	const [state, setState] = useState<AdminState>({ status: 'loading' });

	useEffect(() => {
		const controller = new AbortController();
		setState({ status: 'loading' });
		fetchAdminAnalytics(applied, controller.signal)
			.then((data) => {
				if (!controller.signal.aborted) setState({ status: 'ready', data });
			})
			.catch(() => {
				if (!controller.signal.aborted) setState({ status: 'error' });
			});
		return () => controller.abort();
	}, [applied, reloadKey]);

	const applyPeriod = (next: AnalyticsPeriod) => {
		setPeriod(next);
		if (next !== 'custom') setApplied({ period: next });
	};

	return (
		<div className="space-y-6">
			<PageHeader
				eyebrow={t('analytics.admin.eyebrow')}
				title={t('analytics.admin.title')}
				body={t('analytics.admin.body')}
			/>

			<AnalyticsPeriodControls
				period={period}
				from={from}
				to={to}
				applying={state.status === 'loading'}
				onPeriodChange={applyPeriod}
				onFromChange={setFrom}
				onToChange={setTo}
				onApply={() => {
					if (from && to) setApplied({ period: 'custom', from, to });
				}}
			/>

			{state.status === 'loading' ? <Spinner label={t('analytics.loading')} /> : null}

			{state.status === 'error' ? (
				<Alert tone="error" className="flex flex-wrap items-center gap-3">
					<span>{t('analytics.errors.load')}</span>
					<button
						type="button"
						onClick={() => setReloadKey((value) => value + 1)}
						className="font-semibold underline underline-offset-4"
					>
						{t('analytics.retry')}
					</button>
				</Alert>
			) : null}

			{state.status === 'ready' ? (
				<>
					<AnalyticsReportView
						report={state.data}
						onRefresh={() => setReloadKey((value) => value + 1)}
						refreshing={false}
					/>

					<section
						aria-labelledby="analytics-storage-title"
						className="grid gap-4 rounded-card border border-line bg-surface-2/60 p-5 lg:grid-cols-2"
					>
						<div>
							<h2
								id="analytics-storage-title"
								className="flex items-center gap-2 text-lg font-bold text-ink"
							>
								<Database className="size-4" aria-hidden="true" />
								{t('analytics.admin.storageTitle')}
							</h2>
							<dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
								<div>
									<dt className="text-muted">{t('analytics.admin.rawEvents')}</dt>
									<dd className="font-mono text-lg font-semibold tabular-nums text-ink">
										{state.data.storage.rawEvents}
									</dd>
								</div>
								<div>
									<dt className="text-muted">{t('analytics.admin.dailyRows')}</dt>
									<dd className="font-mono text-lg font-semibold tabular-nums text-ink">
										{state.data.storage.dailyRows}
									</dd>
								</div>
								<div>
									<dt className="text-muted">{t('analytics.admin.estimatedBytes')}</dt>
									<dd className="font-mono text-lg font-semibold tabular-nums text-ink">
										{state.data.storage.estimatedBytes}
									</dd>
								</div>
								<div>
									<dt className="text-muted">{t('analytics.admin.retention')}</dt>
									<dd className="font-mono text-sm font-semibold text-ink">
										{t('analytics.admin.retentionValue', {
											raw: state.data.storage.rawRetentionDays,
											daily: state.data.storage.dailyRetentionDays,
										})}
									</dd>
								</div>
							</dl>
							<p className="mt-3 text-xs leading-relaxed text-muted">
								{t('analytics.admin.storageNote')}
							</p>
						</div>

						<div>
							<h2 className="flex items-center gap-2 text-lg font-bold text-ink">
								<ShieldCheck className="size-4" aria-hidden="true" />
								{t('analytics.admin.processingTitle')}
							</h2>
							<dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
								<div>
									<dt className="text-muted">{t('analytics.admin.accepted')}</dt>
									<dd className="font-mono text-lg font-semibold tabular-nums text-ink">
										{state.data.processing.acceptedEvents}
									</dd>
								</div>
								<div>
									<dt className="text-muted">{t('analytics.admin.rejected')}</dt>
									<dd className="font-mono text-lg font-semibold tabular-nums text-ink">
										{state.data.processing.rejectedEvents}
									</dd>
								</div>
							</dl>
							{state.data.processing.rejectionsByReason.length > 0 ? (
								<ul className="mt-3 space-y-1 text-sm">
									{state.data.processing.rejectionsByReason.map((row) => (
										<li key={row.key} className="flex justify-between gap-3">
											<span className="text-ink">{row.key}</span>
											<span className="font-mono text-xs tabular-nums text-muted">
												{row.views}
											</span>
										</li>
									))}
								</ul>
							) : null}
							<p className="mt-3 text-xs leading-relaxed text-muted">
								{t('analytics.admin.processingNote', {
									latest: state.data.storage.newestEventAt
										? formatAnalyticsTimestamp(state.data.storage.newestEventAt, locale)
										: t('analytics.admin.noEvents'),
								})}
							</p>
						</div>
					</section>
				</>
			) : null}
		</div>
	);
}
