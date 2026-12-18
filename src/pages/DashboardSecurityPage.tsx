import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { MembershipBadge } from '../components/auth/MembershipBadge';
import { PageHeader } from '../components/ui/PageHeader';
import { Panel } from '../components/ui/Panel';
import { useAuth } from '../lib/auth';
import { buttonClass } from '../lib/ui';

export function DashboardSecurityPage() {
	const { t } = useTranslation();
	const { user, expiresAt } = useAuth();

	if (!user) return null;

	return (
		<div className="space-y-6">
			<PageHeader
				eyebrow={t('dashboard.security.eyebrow')}
				title={t('dashboard.security.title')}
				body={t('dashboard.security.body')}
			/>
			<Panel variant="card">
				<h2 className="text-lg font-semibold text-ink">{t('dashboard.security.sessionTitle')}</h2>
				<dl className="mt-4 divide-y divide-line text-sm">
					<div className="flex flex-wrap items-center justify-between gap-2 py-3">
						<dt className="text-muted">{t('dashboard.security.membership')}</dt>
						<dd>
							<MembershipBadge membership={user.membership} />
						</dd>
					</div>
					<div className="flex flex-wrap items-center justify-between gap-2 py-3">
						<dt className="text-muted">{t('dashboard.security.accountStatus')}</dt>
						<dd className="font-mono text-ink">{user.status}</dd>
					</div>
					<div className="flex flex-wrap items-center justify-between gap-2 py-3">
						<dt className="text-muted">{t('dashboard.security.sessionExpires')}</dt>
						<dd className="font-mono text-ink">{expiresAt ?? '—'}</dd>
					</div>
					<div className="flex flex-wrap items-center justify-between gap-2 py-3">
						<dt className="text-muted">{t('dashboard.security.passwordChanged')}</dt>
						<dd className="font-mono text-ink">{user.passwordChangedAt ?? '—'}</dd>
					</div>
				</dl>
				<p className="mt-4 text-sm leading-relaxed text-muted">
					{t('dashboard.security.sessionNote')}
				</p>
				<div className="mt-4 flex flex-wrap gap-2">
					<Link to="/dashboard/settings" className={buttonClass('secondary', 'sm')}>
						{t('dashboard.security.changePassword')}
					</Link>
					<Link to="/change-password" className={buttonClass('ghost', 'sm')}>
						{t('dashboard.security.mandatoryChange')}
					</Link>
				</div>
			</Panel>
		</div>
	);
}
