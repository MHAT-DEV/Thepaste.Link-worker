import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { FeedbackSummaryCard } from '../../components/feedback/FeedbackSummaryCard';
import { fetchMyFeedback, normalizeApiError } from '../../lib/api';
import { panelClass, secondaryButtonClass } from '../../lib/ui';
import type { FeedbackMineData } from '../../shared/feedback';
import { primaryActionClass } from '../../components/auth/AuthLayout';
import { PageHeader } from '../../components/ui/PageHeader';
import { Spinner } from '../../components/ui/Spinner';
import { Alert } from '../../components/ui/Alert';

type MineState =
	| { status: 'loading' }
	| { status: 'error' }
	| { status: 'ready'; data: FeedbackMineData };

export function FeedbackMinePage({ initialData }: { initialData?: FeedbackMineData }) {
	const { t } = useTranslation();
	const [state, setState] = useState<MineState>(
		initialData ? { status: 'ready', data: initialData } : { status: 'loading' },
	);

	useEffect(() => {
		if (initialData) return;
		const controller = new AbortController();
		setState({ status: 'loading' });
		fetchMyFeedback(controller.signal)
			.then((data) => {
				if (!controller.signal.aborted) setState({ status: 'ready', data });
			})
			.catch((error: unknown) => {
				if (controller.signal.aborted) return;
				void normalizeApiError(error);
				setState({ status: 'error' });
			});
		return () => controller.abort();
	}, [initialData]);

	return (
		<div className="space-y-8 pb-16">
			<PageHeader
				eyebrow={t('feedback.mine.eyebrow')}
				title={t('feedback.mine.title')}
				body={t('feedback.mine.description')}
				actions={
					<>
						<Link to="/feedback/new" className={primaryActionClass}>
							{t('feedback.mine.createAction')}
						</Link>
						<Link to="/feedback" className={secondaryButtonClass}>
							{t('feedback.actions.backToCentre')}
						</Link>
					</>
				}
			/>

			{state.status === 'loading' ? (
				<Spinner label={t('feedback.mine.loading')} />
			) : state.status === 'error' ? (
				<Alert tone="error">{t('feedback.mine.loadError')}</Alert>
			) : (
				<>
					{state.data.accountType === 'guest' ? (
						<Alert tone="note">{t('feedback.mine.guestNote')}</Alert>
					) : state.data.accountType === 'member' ? (
						<p className="text-sm text-muted">{t('feedback.mine.memberNote')}</p>
					) : null}
					{state.data.accountType === 'none' ? (
						<div className={panelClass}>
							<h2 className="text-xl font-bold text-ink">{t('feedback.mine.noneTitle')}</h2>
							<p className="mt-2 text-sm text-muted">{t('feedback.mine.noneBody')}</p>
							<div className="mt-4 flex flex-wrap gap-2.5">
								<Link to="/feedback/new" className={primaryActionClass}>
									{t('feedback.mine.createAction')}
								</Link>
							</div>
						</div>
					) : state.data.items.length === 0 ? (
						<div className={`${panelClass} text-center`}>
							<h2 className="text-xl font-bold text-ink">{t('feedback.mine.emptyTitle')}</h2>
							<p className="mt-2 text-sm text-muted">{t('feedback.mine.emptyBody')}</p>
							<div className="mt-4">
								<Link to="/feedback/new" className={primaryActionClass}>
									{t('feedback.mine.createAction')}
								</Link>
							</div>
						</div>
					) : (
						<div className="space-y-4">
							{state.data.items.map((item) => (
								<FeedbackSummaryCard key={item.reference} item={item} showVisibility />
							))}
						</div>
					)}
				</>
			)}
		</div>
	);
}
