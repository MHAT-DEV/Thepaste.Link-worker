import { ArrowRight, ChartColumn, ClipboardPaste, Contact, Link2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { fetchBioPages, fetchLinks, fetchLinkQuota, fetchPastes } from '../lib/api';
import { panelClass, plainEyebrowClass, sectionTitleClass } from '../lib/ui';
import type { LinkQuotaData } from '../shared/links';
import { Alert } from '../components/ui/Alert';
import { Badge } from '../components/ui/Badge';
import { Spinner } from '../components/ui/Spinner';

interface OverviewState {
	status: 'loading' | 'ready' | 'error';
	linkCount: number | null;
	quota: LinkQuotaData | null;
	pasteCount: number | null;
	bioPageCount: number | null;
	bioPageLimit: number | null;
}

const INITIAL: OverviewState = {
	status: 'loading',
	linkCount: null,
	quota: null,
	pasteCount: null,
	bioPageCount: null,
	bioPageLimit: null,
};

export function DashboardOverviewPage() {
	const { t } = useTranslation();
	const [state, setState] = useState<OverviewState>(INITIAL);

	useEffect(() => {
		const controller = new AbortController();
		const load = async () => {
			try {
				const [links, quota, pastes, bioPages] = await Promise.all([
					fetchLinks({}, controller.signal),
					fetchLinkQuota(controller.signal),
					fetchPastes({}, controller.signal),
					fetchBioPages(controller.signal),
				]);
				if (controller.signal.aborted) return;
				setState({
					status: 'ready',
					linkCount: links.links.length,
					quota,
					pasteCount: pastes.pastes.length,
					bioPageCount: bioPages.used,
					bioPageLimit: bioPages.limit,
				});
			} catch {
				if (controller.signal.aborted) return;
				setState({ ...INITIAL, status: 'error' });
			}
		};
		void load();
		return () => controller.abort();
	}, []);

	const quotaUsed = state.quota?.used ?? 0;
	const quotaUnlimited = state.quota?.unlimited ?? false;
	const quotaLimit = state.quota?.dailyLimit ?? 0;
	const quotaPercent =
		!quotaUnlimited && quotaLimit > 0
			? Math.min(100, Math.round((quotaUsed / quotaLimit) * 100))
			: 0;

	return (
		<div className="space-y-6">
			<section className={panelClass} aria-labelledby="overview-summary">
				<p className={plainEyebrowClass}>{t('dashboard.overview.eyebrow')}</p>
				<h2 id="overview-summary" className={`mt-2 ${sectionTitleClass}`}>
					{t('dashboard.overview.title')}
				</h2>
				<p className="mt-2 max-w-[62ch] text-sm leading-relaxed text-muted">
					{t('dashboard.overview.body')}
				</p>

				{state.status === 'loading' ? (
					<div className="mt-6">
						<Spinner label={t('dashboard.overview.loading')} />
					</div>
				) : state.status === 'error' ? (
					<div className="mt-6">
						<Alert tone="error">{t('dashboard.overview.error')}</Alert>
					</div>
				) : (
					<dl className="tp-stagger mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
						<div className="rounded-card border border-line bg-surface-2/60 p-4">
							<dt className="flex items-center gap-2 text-sm font-semibold text-muted">
								<Link2 className="size-4" aria-hidden="true" />
								{t('dashboard.overview.shortLinks')}
							</dt>
							<dd className="mt-2 text-3xl font-semibold tabular-nums tracking-[-0.03em] text-ink">{state.linkCount ?? 0}</dd>
						</div>
						<div className="rounded-card border border-line bg-surface-2/60 p-4">
							<dt className="flex items-center gap-2 text-sm font-semibold text-muted">
								<ClipboardPaste className="size-4" aria-hidden="true" />
								{t('dashboard.overview.pastes')}
							</dt>
							<dd className="mt-2 text-3xl font-semibold tabular-nums tracking-[-0.03em] text-ink">{state.pasteCount ?? 0}</dd>
						</div>
						<div className="rounded-card border border-line bg-surface-2/60 p-4">
							<dt className="flex items-center gap-2 text-sm font-semibold text-muted">
								<Contact className="size-4" aria-hidden="true" />
								{t('dashboard.overview.bioPages')}
							</dt>
							<dd className="mt-2 text-3xl font-semibold tabular-nums tracking-[-0.03em] text-ink">
								{state.bioPageCount ?? 0}
								<span className="text-lg text-muted">
									{' / '}
									{state.bioPageLimit === null
										? t('membership.unlimited')
										: state.bioPageLimit}
								</span>
							</dd>
						</div>
						<div className="rounded-card border border-line bg-surface-2/60 p-4">
							<dt className="text-sm font-semibold text-muted">
								{t('dashboard.overview.todayQuota')}
							</dt>
							<dd className="mt-2 text-3xl font-semibold tabular-nums tracking-[-0.03em] text-ink">
								{quotaUsed}
								<span className="text-lg text-muted">
									{' / '}
									{quotaUnlimited ? t('membership.unlimited') : quotaLimit}
								</span>
							</dd>
							{quotaUnlimited ? null : (
								<div
									className="mt-3 h-2 overflow-hidden rounded-pill border border-line bg-surface"
									role="progressbar"
									aria-valuemin={0}
									aria-valuemax={quotaLimit}
									aria-valuenow={quotaUsed}
									aria-label={t('dashboard.overview.todayQuota')}
								>
									<div
										className="h-full origin-left rounded-pill bg-brand"
										style={{ transform: `scaleX(${quotaPercent / 100})` }}
									/>
								</div>
							)}
						</div>
					</dl>
				)}
			</section>

			<section aria-labelledby="overview-tools">
				<h2 id="overview-tools" className={sectionTitleClass}>
					{t('dashboard.overview.quickActions')}
				</h2>
				<ul className="tp-stagger mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4" role="list">
					{[
						{ to: '/dashboard/links', key: 'links', icon: Link2 },
						{ to: '/dashboard/pastes', key: 'pastes', icon: ClipboardPaste },
						{ to: '/dashboard/pages', key: 'pages', icon: Contact },
						{ to: '/dashboard/analytics', key: 'analytics', icon: ChartColumn },
						{ to: '/', key: 'workspace', icon: ArrowRight },
					].map((action) => {
						const Icon = action.icon;
						return (
							<li key={action.to}>
								<Link
									to={action.to}
									className="flex min-h-14 items-center justify-between gap-3 rounded-control border border-line bg-surface px-4 py-3 font-semibold text-ink transition-[background-color,border-color] hover:border-brand/30 hover:bg-surface-2"
								>
									<span className="flex items-center gap-2">
										<Icon className="size-4" aria-hidden="true" />
										{t(`dashboard.overview.actions.${action.key}`)}
									</span>
									<Badge tone="outline" aria-hidden="true">
										{t('dashboard.overview.open')}
									</Badge>
								</Link>
							</li>
						);
					})}
				</ul>
			</section>
		</div>
	);
}
