import { MessageSquare, ThumbsUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { formatDateTime } from '../../i18n/format';
import type { FeedbackSummary } from '../../shared/feedback';
import {
	FeedbackCategoryBadge,
	FeedbackLabels,
	FeedbackPriorityBadge,
	FeedbackStatusBadge,
	FeedbackVisibilityBadge,
} from './FeedbackBadges';

export function FeedbackSummaryCard({
	item,
	showVisibility = false,
}: {
	item: FeedbackSummary;
	showVisibility?: boolean;
}) {
	const { t, i18n } = useTranslation();
	const locale = i18n.resolvedLanguage ?? i18n.language;
	return (
		<article className="hover-lift group rounded-panel border border-line bg-surface p-5 shadow-[var(--shadow-card)]">
			<div className="flex flex-wrap items-center gap-2">
				<span className="font-mono text-[0.68rem] font-medium uppercase tracking-[0.1em] text-muted">
					{item.reference}
				</span>
				<FeedbackCategoryBadge category={item.category} />
				<FeedbackStatusBadge status={item.status} />
				<FeedbackPriorityBadge priority={item.priority} />
				{showVisibility ? <FeedbackVisibilityBadge visibility={item.visibility} /> : null}
			</div>
			<h3 className="mt-3 text-lg font-semibold leading-snug tracking-[-0.015em] text-ink">
				<Link
					to={`/feedback/${item.reference}`}
					className="underline-offset-4 transition-colors group-hover:text-brand hover:text-brand hover:underline"
				>
					{item.title}
				</Link>
			</h3>
			<FeedbackLabels labels={item.labels} />
			<div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
				<span>
					{t('feedback.detail.updatedLabel')}:{' '}
					{formatDateTime(item.updatedAt, locale, { dateStyle: 'medium' })}
				</span>
				<span className="inline-flex items-center gap-1">
					<ThumbsUp className="size-3.5" aria-hidden="true" />
					{t('feedback.home.helpfulCount', { count: item.helpfulCount })}
				</span>
				<span className="inline-flex items-center gap-1">
					<MessageSquare className="size-3.5" aria-hidden="true" />
					{t('feedback.home.commentCount', { count: item.commentCount })}
				</span>
			</div>
		</article>
	);
}
