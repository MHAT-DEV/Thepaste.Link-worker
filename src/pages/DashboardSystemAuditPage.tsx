import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '../components/ui/Alert';
import { PageHeader } from '../components/ui/PageHeader';
import { Panel } from '../components/ui/Panel';
import { Spinner } from '../components/ui/Spinner';
import { fetchAdminAudit, normalizeApiError } from '../lib/api';
import type { AdminAuditEvent } from '../shared/admin';

type AuditState =
	| { status: 'loading' }
	| { status: 'ready'; events: AdminAuditEvent[] }
	| { status: 'error'; code: string };

export function DashboardSystemAuditPage() {
	const { t } = useTranslation();
	const [state, setState] = useState<AuditState>({ status: 'loading' });

	useEffect(() => {
		const controller = new AbortController();
		fetchAdminAudit(controller.signal)
			.then((data) => {
				if (!controller.signal.aborted) setState({ status: 'ready', events: data.events });
			})
			.catch((error: unknown) => {
				if (controller.signal.aborted) return;
				setState({ status: 'error', code: normalizeApiError(error).code });
			});
		return () => controller.abort();
	}, []);

	return (
		<div className="space-y-6">
			<PageHeader
				eyebrow={t('dashboard.system.eyebrow')}
				title={t('dashboard.system.auditTitle')}
				body={t('dashboard.system.auditBody')}
			/>
			{state.status === 'loading' ? (
				<Spinner label={t('dashboard.system.auditLoading')} />
			) : state.status === 'error' ? (
				<Alert tone="error">{t('dashboard.system.auditError')}</Alert>
			) : state.events.length === 0 ? (
				<Panel variant="flat">
					<p className="text-sm text-muted">{t('dashboard.system.auditEmpty')}</p>
				</Panel>
			) : (
				<Panel variant="flat">
					<ul className="divide-y divide-line" role="list">
						{state.events.map((event) => (
							<li key={event.id} className="py-4">
								<div className="flex flex-wrap items-center justify-between gap-2">
									<span className="font-mono text-xs font-semibold uppercase tracking-[0.08em] text-ink">
										{event.eventType}
									</span>
									<time className="font-mono text-xs text-muted" dateTime={event.createdAt}>
										{event.createdAt}
									</time>
								</div>
								<p className="mt-1 text-sm text-muted">
									{t('dashboard.system.auditActors', {
										actor: event.actorUsername ?? t('dashboard.system.auditSystemActor'),
										target: event.targetUsername ?? '—',
									})}
								</p>
								{event.details ? (
									<pre className="mt-2 overflow-x-auto rounded-control border border-line bg-sunken/60 p-2 font-mono text-xs text-ink">
										{event.details}
									</pre>
								) : null}
							</li>
						))}
					</ul>
				</Panel>
			)}
		</div>
	);
}
