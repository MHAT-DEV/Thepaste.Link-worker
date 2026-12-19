import { ChartColumn } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnalyticsPeriodControls } from '../components/analytics/AnalyticsPeriodControls';
import { AnalyticsReportView } from '../components/analytics/AnalyticsReportView';
import { Alert } from '../components/ui/Alert';
import { PageHeader } from '../components/ui/PageHeader';
import { Spinner } from '../components/ui/Spinner';
import { fetchAnalyticsOverview, normalizeApiError, type AnalyticsQuery } from '../lib/api';
import type { AnalyticsPeriod, AnalyticsReport } from '../shared/analytics';

type ReportState =
	| { status: 'loading' }
	| { status: 'ready'; report: AnalyticsReport }
	| { status: 'error'; code: string };

export function DashboardAnalyticsPage() {
	const { t } = useTranslation();
	const [period, setPeriod] = useState<AnalyticsPeriod>('30d');
	const [from, setFrom] = useState('');
	const [to, setTo] = useState('');
	const [applied, setApplied] = useState<AnalyticsQuery>({ period: '30d' });
	const [reloadKey, setReloadKey] = useState(0);
	const [state, setState] = useState<ReportState>({ status: 'loading' });

	useEffect(() => {
		const controller = new AbortController();
		setState({ status: 'loading' });
		fetchAnalyticsOverview(applied, controller.signal)
			.then((report) => {
				if (!controller.signal.aborted) setState({ status: 'ready', report });
			})
			.catch((error: unknown) => {
				if (controller.signal.aborted) return;
				setState({ status: 'error', code: normalizeApiError(error).code });
			});
		return () => controller.abort();
	}, [applied, reloadKey]);

	const applyPeriod = (next: AnalyticsPeriod) => {
		setPeriod(next);
		if (next !== 'custom') setApplied({ period: next });
	};

	const applyCustom = () => {
		if (!from || !to) return;
		setApplied({ period: 'custom', from, to });
	};

	return (
		<div className="space-y-6">
			<PageHeader
				eyebrow={t('analytics.page.eyebrow')}
				title={t('analytics.page.title')}
				body={t('analytics.page.body')}
			/>

			<AnalyticsPeriodControls
				period={period}
				from={from}
				to={to}
				applying={state.status === 'loading'}
				onPeriodChange={applyPeriod}
				onFromChange={setFrom}
				onToChange={setTo}
				onApply={applyCustom}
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
				<AnalyticsReportView
					report={state.report}
					onRefresh={() => setReloadKey((value) => value + 1)}
					refreshing={false}
				/>
			) : null}

			<p className="flex items-center gap-2 text-xs text-muted">
				<ChartColumn className="size-3.5" aria-hidden="true" />
				{t('analytics.page.footnote')}
			</p>
		</div>
	);
}
