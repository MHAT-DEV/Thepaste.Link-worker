import { useEffect, useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { fetchFeedbackList, normalizeApiError } from '../../lib/api';
import { fieldClass, panelClass, secondaryButtonClass } from '../../lib/ui';
import {
	FEEDBACK_CATEGORIES,
	FEEDBACK_PRIORITIES,
	FEEDBACK_SORTS,
	FEEDBACK_STATUSES,
	type FeedbackCategory,
	type FeedbackListData,
	type FeedbackPriority,
	type FeedbackSort,
	type FeedbackStatus,
} from '../../shared/feedback';
import { primaryActionClass } from '../../components/auth/AuthLayout';
import { FeedbackSummaryCard } from '../../components/feedback/FeedbackSummaryCard';
import { PageHeader } from '../../components/ui/PageHeader';
import { Spinner } from '../../components/ui/Spinner';
import { Alert } from '../../components/ui/Alert';
import { EmptyState } from '../../components/ui/EmptyState';

interface Filters {
	q: string;
	category: FeedbackCategory | '';
	status: FeedbackStatus | '';
	priority: FeedbackPriority | '';
	label: string;
	sort: FeedbackSort;
	page: number;
}

const INITIAL_FILTERS: Filters = {
	q: '',
	category: '',
	status: '',
	priority: '',
	label: '',
	sort: 'newest',
	page: 1,
};

type ListState =
	| { status: 'loading' }
	| { status: 'error' }
	| { status: 'ready'; data: FeedbackListData };

interface FeedbackHomePageProps {
	initialData?: FeedbackListData;
}

export function FeedbackHomePage({ initialData }: FeedbackHomePageProps) {
	const { t } = useTranslation();
	const searchId = useId();
	const [draft, setDraft] = useState<Filters>(INITIAL_FILTERS);
	const [applied, setApplied] = useState<Filters>(INITIAL_FILTERS);
	const [state, setState] = useState<ListState>(
		initialData ? { status: 'ready', data: initialData } : { status: 'loading' },
	);
	const [hasActiveFilters, setHasActiveFilters] = useState(false);

	useEffect(() => {
		const controller = new AbortController();
		setState((current) => (current.status === 'ready' && initialData ? current : { status: 'loading' }));
		fetchFeedbackList(
			{
				q: applied.q || undefined,
				category: applied.category || undefined,
				status: applied.status || undefined,
				priority: applied.priority || undefined,
				label: applied.label || undefined,
				sort: applied.sort,
				page: applied.page,
			},
			controller.signal,
		)
			.then((data) => {
				if (!controller.signal.aborted) setState({ status: 'ready', data });
			})
			.catch((error: unknown) => {
				if (controller.signal.aborted) return;
				void normalizeApiError(error);
				setState({ status: 'error' });
			});
		return () => controller.abort();
	}, [applied, initialData]);

	const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setHasActiveFilters(Boolean(draft.q.trim() || draft.category || draft.status || draft.priority || draft.label.trim()));
		setApplied({ ...draft, page: 1 });
	};

	const clear = () => {
		setDraft(INITIAL_FILTERS);
		setApplied(INITIAL_FILTERS);
		setHasActiveFilters(false);
	};

	return (
		<div className="space-y-8 pb-16">
			<PageHeader
				eyebrow={t('feedback.eyebrow')}
				title={t('feedback.title')}
				body={t('feedback.description')}
				actions={
					<>
						<Link to="/feedback/new" className={primaryActionClass}>
							{t('feedback.actions.newFeedback')}
						</Link>
						<Link to="/feedback/mine" className={secondaryButtonClass}>
							{t('feedback.actions.myFeedback')}
						</Link>
					</>
				}
			/>

			<form onSubmit={handleSubmit} className={`${panelClass} space-y-4`} aria-label={t('feedback.home.filterLabel')}>
				<div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]">
					<div>
						<label htmlFor={searchId} className="block text-sm font-semibold text-ink">
							{t('feedback.home.searchLabel')}
						</label>
						<input
							id={searchId}
							type="search"
							value={draft.q}
							onChange={(event) => setDraft((current) => ({ ...current, q: targetValue(event) }))}
							placeholder={t('feedback.home.searchPlaceholder')}
							className={`mt-2 ${fieldClass}`}
							maxLength={100}
						/>
					</div>
					<div>
						<label htmlFor={`${searchId}-category`} className="block text-sm font-semibold text-ink">
							{t('feedback.home.categoryLabel')}
						</label>
						<select
							id={`${searchId}-category`}
							value={draft.category}
							onChange={(event) =>
								setDraft((current) => ({
									...current,
									category: (event.target as unknown as { value: FeedbackCategory | '' }).value,
								}))
							}
							className={`mt-2 ${fieldClass}`}
						>
							<option value="">{t('feedback.home.allCategories')}</option>
							{FEEDBACK_CATEGORIES.map((category) => (
								<option key={category} value={category}>
									{t(`feedback.categories.${category}`)}
								</option>
							))}
						</select>
					</div>
					<div>
						<label htmlFor={`${searchId}-status`} className="block text-sm font-semibold text-ink">
							{t('feedback.home.statusLabel')}
						</label>
						<select
							id={`${searchId}-status`}
							value={draft.status}
							onChange={(event) =>
								setDraft((current) => ({
									...current,
									status: (event.target as unknown as { value: FeedbackStatus | '' }).value,
								}))
							}
							className={`mt-2 ${fieldClass}`}
						>
							<option value="">{t('feedback.home.allStatuses')}</option>
							{FEEDBACK_STATUSES.map((status) => (
								<option key={status} value={status}>
									{t(`feedback.statuses.${status}`)}
								</option>
							))}
						</select>
					</div>
					<div>
						<label htmlFor={`${searchId}-priority`} className="block text-sm font-semibold text-ink">
							{t('feedback.home.priorityLabel')}
						</label>
						<select
							id={`${searchId}-priority`}
							value={draft.priority}
							onChange={(event) =>
								setDraft((current) => ({
									...current,
									priority: (event.target as unknown as { value: FeedbackPriority | '' }).value,
								}))
							}
							className={`mt-2 ${fieldClass}`}
						>
							<option value="">{t('feedback.home.allPriorities')}</option>
							{FEEDBACK_PRIORITIES.map((priority) => (
								<option key={priority} value={priority}>
									{t(`feedback.priorities.${priority}`)}
								</option>
							))}
						</select>
					</div>
				</div>
				<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_12rem]">
					<div>
						<label htmlFor={`${searchId}-label`} className="block text-sm font-semibold text-ink">
							{t('feedback.home.labelLabel')}
						</label>
						<input
							id={`${searchId}-label`}
							type="text"
							value={draft.label}
							onChange={(event) => setDraft((current) => ({ ...current, label: targetValue(event) }))}
							placeholder={t('feedback.home.labelPlaceholder')}
							className={`mt-2 ${fieldClass}`}
							maxLength={32}
						/>
					</div>
					<div>
						<label htmlFor={`${searchId}-sort`} className="block text-sm font-semibold text-ink">
							{t('feedback.home.sortLabel')}
						</label>
						<select
							id={`${searchId}-sort`}
							value={draft.sort}
							onChange={(event) =>
								setDraft((current) => ({
									...current,
									sort: (event.target as unknown as { value: FeedbackSort }).value,
								}))
							}
							className={`mt-2 ${fieldClass}`}
						>
							{FEEDBACK_SORTS.map((sort) => (
								<option key={sort} value={sort}>
									{t(`feedback.sorts.${sort}`)}
								</option>
							))}
						</select>
					</div>
				</div>
				<div className="flex flex-wrap items-center gap-2.5">
					<button type="submit" className={primaryActionClass}>
						{t('feedback.home.apply')}
					</button>
					<button type="button" onClick={clear} className={secondaryButtonClass}>
						{t('feedback.home.clear')}
					</button>
				</div>
				<p className="text-xs leading-relaxed text-muted">{t('feedback.home.privacyNote')}</p>
			</form>

			<section aria-live="polite" aria-labelledby="feedback-list-heading">
				<h2 id="feedback-list-heading" className="sr-only">
					{t('feedback.title')}
				</h2>
				{state.status === 'loading' ? (
					<Spinner label={t('feedback.home.loading')} />
				) : state.status === 'error' ? (
					<Alert tone="error">{t('feedback.home.loadError')}</Alert>
				) : state.data.items.length === 0 ? (
					<EmptyState
						title={t(hasActiveFilters ? 'feedback.home.noResultsTitle' : 'feedback.home.emptyTitle')}
						body={t(hasActiveFilters ? 'feedback.home.noResultsBody' : 'feedback.home.emptyBody')}
					/>
				) : (
					<>
						<p className="mb-4 text-sm font-semibold text-muted">
							{t('feedback.home.resultsCount', { total: state.data.total })}
						</p>
						<div className="space-y-4">
							{state.data.items.map((item) => (
								<FeedbackSummaryCard key={item.reference} item={item} />
							))}
						</div>
						{state.data.totalPages > 1 ? (
							<nav className="mt-6 flex flex-wrap items-center justify-between gap-3" aria-label={t('feedback.title')}>
								<button
									type="button"
									disabled={applied.page <= 1}
									onClick={() => setApplied((current) => ({ ...current, page: current.page - 1 }))}
									className={secondaryButtonClass}
								>
									{t('feedback.home.previous')}
								</button>
								<p className="text-sm text-muted">
									{t('feedback.home.pageLabel', {
										page: state.data.page,
										totalPages: state.data.totalPages,
									})}
								</p>
								<button
									type="button"
									disabled={applied.page >= state.data.totalPages}
									onClick={() => setApplied((current) => ({ ...current, page: current.page + 1 }))}
									className={secondaryButtonClass}
								>
									{t('feedback.home.next')}
								</button>
							</nav>
						) : null}
					</>
				)}
			</section>
		</div>
	);
}

function targetValue(event: { target: unknown }): string {
	return (event.target as { value: string }).value;
}
