import { RotateCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDateTime } from '../../i18n/format';
import type { LinkQuotaState } from '../../lib/useLinkQuota';
import { Badge } from '../ui/Badge';
import { Spinner } from '../ui/Spinner';

interface QuotaIndicatorProps {
	state: LinkQuotaState;
	onRetry: () => void;
}

export function QuotaIndicator({ state, onRetry }: QuotaIndicatorProps) {
	const { t, i18n } = useTranslation();
	const locale = i18n.resolvedLanguage ?? i18n.language;

	if (state.status === 'loading') {
		return <Spinner label={t('links.quota.loading')} />;
	}

	if (state.status === 'error') {
		return (
			<div
				role="alert"
				className="flex flex-wrap items-center gap-3 rounded-card border border-line border-l-2 border-l-danger bg-danger-soft px-3 py-2.5 text-sm font-medium text-ink"
			>
				<span>{t('links.quota.error')}</span>
				<button
					type="button"
					onClick={onRetry}
					className="inline-flex min-h-9 items-center gap-1.5 rounded-control border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-ink transition-colors hover:bg-surface-2"
				>
					<RotateCw className="size-3.5" strokeWidth={2} aria-hidden="true" />
					{t('links.quota.retry')}
				</button>
			</div>
		);
	}

	const { quota } = state;
	const resetText = formatDateTime(quota.resetAt, locale, {
		dateStyle: 'medium',
		timeStyle: 'short',
	});
	const accountLabel =
		quota.accountType === 'member'
			? t('links.quota.memberAccount')
			: t('links.quota.guestAccount');

	return (
		<div
			aria-label={t('links.quota.label')}
			className="rounded-card border border-line bg-surface px-4 py-3 text-sm text-ink shadow-[var(--shadow-card)]"
		>
			<div className="flex flex-wrap items-center gap-2">
				<Badge tone="accent">{accountLabel}</Badge>
				{quota.membership ? (
					<Badge tone={quota.membership === 'admin' ? 'brand' : 'neutral'}>
						{quota.membership === 'admin' ? 'ADMIN' : quota.membership === 'mod' ? 'MOD' : 'FREE'}
					</Badge>
				) : null}
				<p role="status" aria-live="polite" className="font-semibold">
					{quota.unlimited
						? t('links.quota.unlimited', { used: quota.used })
						: (quota.remaining ?? 0) > 0
							? t('links.quota.remaining', {
									remaining: quota.remaining,
									limit: quota.dailyLimit,
								})
							: t('links.quota.exhausted', { limit: quota.dailyLimit })}
				</p>
			</div>
			<p className="mt-1 text-xs text-muted">
				{t('links.quota.resetsAt', { resetAt: resetText })}
			</p>
		</div>
	);
}
