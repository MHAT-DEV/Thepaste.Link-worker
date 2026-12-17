import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { FeedbackForm } from '../../components/feedback/FeedbackForm';
import { PageHeader } from '../../components/ui/PageHeader';
import { secondaryButtonClass } from '../../lib/ui';

export function FeedbackNewPage() {
	const { t } = useTranslation();
	return (
		<div className="space-y-6 pb-16">
			<PageHeader
				eyebrow={t('feedback.eyebrow')}
				title={t('feedback.actions.newFeedback')}
				body={t('feedback.description')}
			/>
			<FeedbackForm />
			<nav className="flex flex-wrap gap-2.5">
				<Link to="/feedback" className={secondaryButtonClass}>
					{t('feedback.actions.backToCentre')}
				</Link>
				<Link to="/feedback/mine" className={secondaryButtonClass}>
					{t('feedback.actions.myFeedback')}
				</Link>
			</nav>
		</div>
	);
}
