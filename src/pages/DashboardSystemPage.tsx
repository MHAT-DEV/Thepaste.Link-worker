import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Alert } from '../components/ui/Alert';
import { PageHeader } from '../components/ui/PageHeader';
import { Panel } from '../components/ui/Panel';
import { Spinner } from '../components/ui/Spinner';
import { fetchAdminStatus, normalizeApiError } from '../lib/api';
import { buttonClass } from '../lib/ui';
import type { AdminStatusData } from '../shared/admin';

type AdminState =
	| { status: 'loading' }
	| { status: 'ready'; data: AdminStatusData }
	| { status: 'error'; code: string };

interface SystemSection {
	key: string;
	to?: string;
	available: boolean;
}

const SECTIONS: readonly SystemSection[] = [
	{ key: 'users', to: '/dashboard/system/users', available: true },
	{ key: 'content', available: false },
	{ key: 'threats', available: false },
	{ key: 'abuse', available: false },
	{ key: 'feedback', to: '/dashboard/reports', available: true },
	{ key: 'ads', available: false },
	{ key: 'docs', available: false },
	{ key: 'config', available: false },
	{ key: 'audit', to: '/dashboard/system/audit', available: true },
];

export function DashboardSystemPage() {
	const { t } = useTranslation();
	const [state, setState] = useState<AdminState>({ status: 'loading' });

	useEffect(() => {
		const controller = new AbortController();
		fetchAdminStatus(controller.signal)
			.then((data) => {
				if (!controller.signal.aborted) setState({ status: 'ready', data });
			})
			.catch((error: unknown) => {
				if (controller.signal.aborted) return;
				const normalized = normalizeApiError(error);
				setState({ status: 'error', code: normalized.code });
			});
		return () => controller.abort();
	}, []);

	return (
		<div className="space-y-6">
			<PageHeader
				eyebrow={t('dashboard.system.eyebrow')}
				title={t('dashboard.system.title')}
				body={t('dashboard.system.body')}
			/>
			{state.status === 'loading' ? (
				<Spinner label={t('dashboard.system.loading')} />
			) : state.status === 'error' ? (
				<Alert tone="error">{t('dashboard.system.loadError')}</Alert>
			) : (
				<Panel variant="card">
					<h2 className="text-lg font-semibold text-ink">
						{t('dashboard.system.bootstrapTitle')}
					</h2>
					<p className="mt-2 text-sm leading-relaxed text-muted">
						{state.data.bootstrap.credentialPending
							? t('admin.bootstrapPending')
							: state.data.bootstrap.claimed
								? t('admin.bootstrapClaimed')
								: t('admin.bootstrapInitialized')}
					</p>
					<p className="mt-2 text-sm leading-relaxed text-muted">
						{t('admin.bootstrapNote')}
					</p>
					<ul className="mt-4 space-y-1 text-sm text-muted">
						<li>{t('admin.roleLine')}</li>
						<li>{t('admin.passwordLine')}</li>
					</ul>
				</Panel>
			)}
			<ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" role="list">
				{SECTIONS.map((section) => (
					<li key={section.key}>
						<Panel variant="card" className="h-full">
							<div className="flex flex-wrap items-start justify-between gap-2">
								<h2 className="text-base font-semibold text-ink">
									{t(`dashboard.system.sections.${section.key}.title`)}
								</h2>
								<span className="rounded-pill border border-line px-2 py-0.5 font-mono text-[0.65rem] uppercase tracking-[0.08em] text-muted">
									{section.available
										? t('dashboard.availability.available')
										: t('dashboard.availability.unavailable')}
								</span>
							</div>
							<p className="mt-2 text-sm leading-relaxed text-muted">
								{t(`dashboard.system.sections.${section.key}.body`)}
							</p>
							{section.to ? (
								<Link to={section.to} className={`${buttonClass('secondary', 'sm')} mt-4`}>
									{t('dashboard.open')}
								</Link>
							) : null}
						</Panel>
					</li>
				))}
			</ul>
			<Panel variant="flat">
				<h2 className="text-lg font-semibold text-ink">{t('admin.linksTitle')}</h2>
				<div className="mt-4 flex flex-wrap gap-3">
					<Link to="/feedback" className={buttonClass('secondary', 'sm')}>
						{t('admin.feedbackLink')}
					</Link>
					<Link to="/appeal" className={buttonClass('secondary', 'sm')}>
						{t('admin.appealsLink')}
					</Link>
					<Link to="/dashboard/settings" className={buttonClass('secondary', 'sm')}>
						{t('admin.settingsLink')}
					</Link>
				</div>
			</Panel>
		</div>
	);
}
