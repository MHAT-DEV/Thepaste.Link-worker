import { useTranslation } from 'react-i18next';
import type {
	FeedbackCategory,
	FeedbackPriority,
	FeedbackStatus,
	FeedbackVisibility,
} from '../../shared/feedback';
import { Badge } from '../ui/Badge';
import type { BadgeTone } from '../../lib/ui';

const statusTone: Record<FeedbackStatus, BadgeTone> = {
	OPEN: 'neutral',
	UNDER_REVIEW: 'warning',
	PLANNED: 'info',
	IN_PROGRESS: 'info',
	NEED_MORE_INFO: 'warning',
	COMPLETED: 'success',
	REJECTED: 'danger',
	DUPLICATE: 'outline',
	CLOSED: 'outline',
};

const priorityTone: Record<FeedbackPriority, BadgeTone> = {
	LOW: 'outline',
	NORMAL: 'neutral',
	HIGH: 'warning',
	CRITICAL: 'danger',
};

const categoryTone: Record<FeedbackCategory, BadgeTone> = {
	BUG_REPORT: 'warning',
	FEATURE_REQUEST: 'info',
	SERVICE_REQUEST: 'neutral',
	GENERAL_FEEDBACK: 'outline',
};

export function FeedbackCategoryBadge({ category }: { category: FeedbackCategory }) {
	const { t } = useTranslation();
	return <Badge tone={categoryTone[category]}>{t(`feedback.categories.${category}`)}</Badge>;
}

export function FeedbackStatusBadge({ status }: { status: FeedbackStatus }) {
	const { t } = useTranslation();
	return <Badge tone={statusTone[status]}>{t(`feedback.statuses.${status}`)}</Badge>;
}

export function FeedbackPriorityBadge({ priority }: { priority: FeedbackPriority }) {
	const { t } = useTranslation();
	return <Badge tone={priorityTone[priority]}>{t(`feedback.priorities.${priority}`)}</Badge>;
}

export function FeedbackVisibilityBadge({ visibility }: { visibility: FeedbackVisibility }) {
	const { t } = useTranslation();
	return (
		<Badge tone="outline" className="normal-case tracking-[0.04em]">
			{t(`feedback.visibilities.${visibility}`)}
		</Badge>
	);
}

export function FeedbackLabels({ labels }: { labels: readonly string[] }) {
	const { t } = useTranslation();
	if (labels.length === 0) return null;
	return (
		<ul className="mt-2 flex flex-wrap gap-1.5" aria-label={t('feedback.home.labelsLabel')}>
			{labels.map((label) => (
				<li
					key={label}
					className="rounded-card border border-line bg-paper px-2 py-0.5 font-mono text-[0.68rem] text-muted"
				>
					{label}
				</li>
			))}
		</ul>
	);
}
