import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { fetchBioPages, fetchLinkQuota } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { panelClass, plainEyebrowClass, sectionTitleClass } from '../../lib/ui';
import { BIO_LINKS_MAX } from '../../shared/bio';
import { getPasteLimitBytes } from '../../shared/pastes';
import { MembershipBadge } from './MembershipBadge';

interface QuotaSummary {
	linkUsed: number;
	linkLimit: number | null;
	bioUsed: number;
	bioLimit: number | null;
}

export function MembershipPanel() {
	const { t } = useTranslation();
	const { status, user } = useAuth();
	const [summary, setSummary] = useState<QuotaSummary | null>(null);
	const [failed, setFailed] = useState(false);

	useEffect(() => {
		if (status !== 'authenticated') return;
		const controller = new AbortController();
		Promise.all([fetchLinkQuota(controller.signal), fetchBioPages(controller.signal)])
			.then(([quota, pages]) => {
				if (controller.signal.aborted) return;
				setSummary({
					linkUsed: quota.used,
					linkLimit: quota.dailyLimit,
					bioUsed: pages.used,
					bioLimit: pages.limit,
				});
			})
			.catch(() => {
				if (!controller.signal.aborted) setFailed(true);
			});
		return () => controller.abort();
	}, [status]);

	if (status !== 'authenticated' || !user) return null;

	const unlimited = t('membership.unlimited');
	const pasteLimitBytes = getPasteLimitBytes('member', user.membership);
	const linkUsage =
		summary === null
			? '…'
			: summary.linkLimit === null
				? unlimited
				: `${summary.linkUsed} / ${summary.linkLimit}`;
	const bioUsage =
		summary === null
			? '…'
			: summary.bioLimit === null
				? `${summary.bioUsed} / ${unlimited}`
				: `${summary.bioUsed} / ${summary.bioLimit}`;
	const pasteLimit =
		user.membership === 'admin' ? unlimited : `${Math.round(pasteLimitBytes / 1024)} KiB`;

	return (
		<section className={panelClass} aria-labelledby="settings-membership">
			<p className={plainEyebrowClass}>{t('dashboard.settings.membershipEyebrow')}</p>
			<h2 id="settings-membership" className={`mt-2 ${sectionTitleClass}`}>
				{t('dashboard.settings.membershipTitle')}
			</h2>
			<p className="mt-2 text-sm leading-relaxed text-muted">
				{t('dashboard.settings.membershipBody')}
			</p>
			<dl className="mt-4 divide-y divide-line text-sm">
				<div className="flex flex-wrap items-center justify-between gap-2 py-3">
					<dt className="font-medium text-muted">{t('dashboard.settings.membershipTier')}</dt>
					<dd>
						<MembershipBadge membership={user.membership} />
					</dd>
				</div>
				<div className="flex flex-wrap items-center justify-between gap-2 py-3">
					<dt className="font-medium text-muted">{t('dashboard.settings.shortLinkQuota')}</dt>
					<dd className="font-mono tabular-nums text-ink">{linkUsage}</dd>
				</div>
				<div className="flex flex-wrap items-center justify-between gap-2 py-3">
					<dt className="font-medium text-muted">{t('dashboard.settings.textShareSize')}</dt>
					<dd className="font-mono tabular-nums text-ink">{pasteLimit}</dd>
				</div>
				<div className="flex flex-wrap items-center justify-between gap-2 py-3">
					<dt className="font-medium text-muted">{t('dashboard.settings.bioPageQuota')}</dt>
					<dd className="font-mono tabular-nums text-ink">{bioUsage}</dd>
				</div>
				<div className="flex flex-wrap items-center justify-between gap-2 py-3">
					<dt className="font-medium text-muted">{t('dashboard.settings.bioLinksPerPage')}</dt>
					<dd className="font-mono tabular-nums text-ink">{BIO_LINKS_MAX}</dd>
				</div>
			</dl>
			{failed ? (
				<p role="alert" className="mt-2 text-sm font-medium text-danger">
					{t('dashboard.settings.membershipLoadError')}
				</p>
			) : null}
			<p className="mt-3 text-xs leading-relaxed text-muted">
				{t('dashboard.settings.membershipNote')}
			</p>
		</section>
	);
}
