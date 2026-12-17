import { MessageSquare, Pencil, ThumbsUp } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { translateApiError } from '../../i18n/apiErrors';
import { formatDateTime } from '../../i18n/format';
import {
	addFeedbackComment,
	fetchFeedbackDetail,
	normalizeApiError,
	removeFeedbackVote,
	voteFeedback,
} from '../../lib/api';
import { createSubmissionLock } from '../../lib/submission';
import { fieldClass, panelClass, secondaryButtonClass } from '../../lib/ui';
import type { FeedbackComment, FeedbackDetail } from '../../shared/feedback';
import { FormBanner } from '../../components/auth/FormBanner';
import { primaryActionClass } from '../../components/auth/AuthLayout';
import { FeedbackForm } from '../../components/feedback/FeedbackForm';
import {
	FeedbackCategoryBadge,
	FeedbackLabels,
	FeedbackPriorityBadge,
	FeedbackStatusBadge,
	FeedbackVisibilityBadge,
} from '../../components/feedback/FeedbackBadges';
import { MarkdownContent } from '../../components/pastes/MarkdownContent';

type DetailState =
	| { status: 'loading' }
	| { status: 'error'; code: string | null }
	| { status: 'ready'; detail: FeedbackDetail };

function CommentThread({
	comments,
	parentId,
	locale,
	onReply,
	replyToId,
	depth = 0,
}: {
	comments: readonly FeedbackComment[];
	parentId: string | null;
	locale: string;
	onReply: (comment: FeedbackComment) => void;
	replyToId: string | null;
	depth?: number;
}) {
	const { t } = useTranslation();
	const current = comments.filter((comment) => comment.parentCommentId === parentId);
	if (current.length === 0) return null;
	return (
		<ul className={depth > 0 ? 'mt-3 space-y-3 border-l-2 border-line pl-4' : 'space-y-3'}>
			{current.map((comment) => (
				<li key={comment.id} className="rounded-card border border-line bg-paper p-3">
					<div className="flex flex-wrap items-center gap-2 text-xs text-muted">
						<span className="font-semibold text-ink">
							{comment.isOwn
								? t('feedback.detail.authorOwn')
								: t(
										comment.authorType === 'member'
											? 'feedback.detail.authorMember'
											: 'feedback.detail.authorGuest',
									)}
						</span>
						<span>{formatDateTime(comment.createdAt, locale)}</span>
					</div>
					<div className="mt-2 text-sm">
						<MarkdownContent content={comment.body} />
					</div>
					<button
						type="button"
						onClick={() => onReply(comment)}
						className="mt-2 text-xs font-semibold text-brand underline underline-offset-4 hover:text-brand-strong"
					>
						{replyToId === comment.id
							? t('feedback.detail.cancelReply')
							: t('feedback.detail.replyTo', {
									author: comment.isOwn
										? t('feedback.detail.authorOwn')
										: t(
												comment.authorType === 'member'
													? 'feedback.detail.authorMember'
													: 'feedback.detail.authorGuest',
											),
								})}
					</button>
					{depth < 3 ? (
						<CommentThread
							comments={comments}
							parentId={comment.id}
							locale={locale}
							onReply={onReply}
							replyToId={replyToId}
							depth={depth + 1}
						/>
					) : null}
				</li>
			))}
		</ul>
	);
}

interface FeedbackDetailPageProps {
	initialDetail?: FeedbackDetail;
}

export function FeedbackDetailPage({ initialDetail }: FeedbackDetailPageProps) {
	const { t, i18n } = useTranslation();
	const { reference = '' } = useParams<{ reference: string }>();
	const locale = i18n.resolvedLanguage ?? i18n.language;
	const [state, setState] = useState<DetailState>(
		initialDetail ? { status: 'ready', detail: initialDetail } : { status: 'loading' },
	);
	const [editing, setEditing] = useState(false);
	const [voting, setVoting] = useState(false);
	const [voteError, setVoteError] = useState<string | null>(null);
	const [commentBody, setCommentBody] = useState('');
	const [replyTo, setReplyTo] = useState<FeedbackComment | null>(null);
	const [commenting, setCommenting] = useState(false);
	const [commentError, setCommentError] = useState<string | null>(null);
	const commentId = useId();
	const commentLock = useRef(createSubmissionLock());

	const loadDetail = async (signal?: AbortSignal): Promise<void> => {
		try {
			const detail = await fetchFeedbackDetail(reference, signal);
			if (!signal?.aborted) setState({ status: 'ready', detail });
		} catch (error) {
			if (signal?.aborted) return;
			const normalized = normalizeApiError(error);
			setState({ status: 'error', code: normalized.code });
		}
	};

	useEffect(() => {
		if (initialDetail) return;
		const controller = new AbortController();
		setState({ status: 'loading' });
		void loadDetail(controller.signal);
		return () => controller.abort();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [reference, initialDetail]);

	if (state.status === 'loading') {
		return <p className="py-12 text-sm text-muted">{t('feedback.detail.loading')}</p>;
	}
	if (state.status === 'error') {
		return (
			<div className={`${panelClass} my-8`}>
				<h1 className="text-2xl font-bold text-ink">
					{t(
						state.code === 'FEEDBACK_NOT_FOUND'
							? 'feedback.detail.notFoundTitle'
							: 'feedback.detail.loadError',
					)}
				</h1>
				<p className="mt-2 text-sm text-muted">
					{t(
						state.code === 'FEEDBACK_NOT_FOUND'
							? 'feedback.detail.notFoundBody'
							: 'feedback.detail.loadError',
					)}
				</p>
				<Link to="/feedback" className={`${secondaryButtonClass} mt-5`}>
					{t('feedback.detail.backToFeedback')}
				</Link>
			</div>
		);
	}

	const detail = state.detail;
	const historyLabel = (entry: FeedbackDetail['statusHistory'][number]): string => {
		if (!entry.fromStatus) return t('feedback.detail.historyInitial');
		const statusChanged = entry.fromStatus !== entry.toStatus;
		const priorityChanged = entry.fromPriority !== entry.toPriority;
		if (statusChanged && priorityChanged) {
			return t('feedback.detail.bothChanged', {
				fromStatus: t(`feedback.statuses.${entry.fromStatus}`),
				toStatus: t(`feedback.statuses.${entry.toStatus}`),
				fromPriority: t(`feedback.priorities.${entry.fromPriority ?? 'NORMAL'}`),
				toPriority: t(`feedback.priorities.${entry.toPriority}`),
			});
		}
		if (statusChanged) {
			return t('feedback.detail.statusChanged', {
				from: t(`feedback.statuses.${entry.fromStatus}`),
				to: t(`feedback.statuses.${entry.toStatus}`),
			});
		}
		if (priorityChanged) {
			return t('feedback.detail.priorityChanged', {
				from: t(`feedback.priorities.${entry.fromPriority ?? 'NORMAL'}`),
				to: t(`feedback.priorities.${entry.toPriority}`),
			});
		}
		return t('feedback.detail.historyInitial');
	};

	const handleVote = async () => {
		if (voting) return;
		setVoting(true);
		setVoteError(null);
		try {
			const result = detail.hasVoted
				? await removeFeedbackVote(detail.reference)
				: await voteFeedback(detail.reference);
			setState({
				status: 'ready',
				detail: { ...detail, helpfulCount: result.helpfulCount, hasVoted: result.hasVoted },
			});
		} catch (error) {
			setVoteError(translateApiError(t, normalizeApiError(error).code));
		} finally {
			setVoting(false);
		}
	};

	const handleCommentSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (commenting || !commentLock.current.tryAcquire()) return;
		setCommentError(null);
		try {
			setCommenting(true);
			await addFeedbackComment(detail.reference, {
				body: commentBody,
				parentCommentId: replyTo?.id ?? null,
			});
			setCommentBody('');
			setReplyTo(null);
			await loadDetail();
		} catch (error) {
			const normalized = normalizeApiError(error);
			setCommentError(
				normalized.code === 'VALIDATION_FAILED'
					? translateApiError(t, 'VALIDATION_FAILED')
					: translateApiError(t, normalized.code),
			);
		} finally {
			setCommenting(false);
			commentLock.current.release();
		}
	};

	return (
		<div className="space-y-6 pb-16">
			<nav className="flex flex-wrap items-center gap-3 text-sm">
				<Link to="/feedback" className="font-semibold text-ink underline underline-offset-4 hover:text-brand">
					{t('feedback.actions.backToCentre')}
				</Link>
				{detail.isOwner ? (
					<Link to="/feedback/mine" className="font-semibold text-ink underline underline-offset-4 hover:text-brand">
						{t('feedback.actions.myFeedback')}
					</Link>
				) : null}
			</nav>

			{editing && detail.isOwner ? (
				<FeedbackForm
					mode="edit"
					reference={detail.reference}
					initial={{
						title: detail.title,
						category: detail.category,
						description: detail.description,
						reproductionSteps: detail.reproductionSteps,
						expectedBehavior: detail.expectedBehavior,
						actualBehavior: detail.actualBehavior,
						browserInfo: detail.browserInfo,
						osInfo: detail.osInfo,
						deviceInfo: detail.deviceInfo,
						evidenceUrls: detail.evidenceUrls,
						contactEmail: detail.contactEmail ?? null,
						visibility: detail.visibility,
					}}
					onCancel={() => setEditing(false)}
					onSaved={({ detail: updated }) => {
						if (updated) setState({ status: 'ready', detail: updated });
						setEditing(false);
					}}
				/>
			) : null}

			<article className={panelClass}>
				<header className="border-b border-line pb-5">
					<div className="flex flex-wrap items-center gap-2">
						<span className="font-mono text-xs font-semibold uppercase tracking-[0.12em] text-muted">
							{detail.reference}
						</span>
						<FeedbackCategoryBadge category={detail.category} />
						<FeedbackStatusBadge status={detail.status} />
						<FeedbackPriorityBadge priority={detail.priority} />
						<FeedbackVisibilityBadge visibility={detail.visibility} />
					</div>
					<h1 className="mt-4 text-balance text-3xl font-bold leading-tight tracking-[-0.035em] text-ink">
						{detail.title}
					</h1>
					<FeedbackLabels labels={detail.labels} />
					<div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
						<span>
							{t('feedback.detail.submittedLabel')}: {formatDateTime(detail.createdAt, locale)}
						</span>
						<span>
							{t('feedback.detail.updatedLabel')}: {formatDateTime(detail.updatedAt, locale)}
						</span>
						{detail.submitterType ? (
							<span>
								{detail.submitterType === 'member'
									? t('feedback.detail.memberNote')
									: t('feedback.detail.guestNote')}
							</span>
						) : null}
					</div>
					<div className="mt-4 flex flex-wrap items-center gap-3">
						<button
							type="button"
							onClick={() => void handleVote()}
							disabled={voting}
							aria-pressed={detail.hasVoted}
							className={`inline-flex min-h-10 items-center gap-2 rounded-pill border border-line px-3.5 py-1.5 text-sm font-medium transition-colors ${
								detail.hasVoted ? 'bg-mint text-ink' : 'bg-surface text-ink hover:bg-surface-2'
							}`}
						>
							<ThumbsUp className="size-4" aria-hidden="true" />
							{detail.hasVoted ? t('feedback.detail.helpfulActive') : t('feedback.detail.helpful')}
							<span className="font-mono text-xs">({detail.helpfulCount})</span>
						</button>
						<span className="text-xs text-muted">
							{t('feedback.detail.helpfulCount', { count: detail.helpfulCount })}
						</span>
						{detail.isOwner && !editing ? (
							<button
								type="button"
								onClick={() => setEditing(true)}
								className={secondaryButtonClass}
							>
								<Pencil className="size-4" aria-hidden="true" />
								{t('feedback.detail.editAction')}
							</button>
						) : null}
					</div>
					{voteError ? (
						<p role="alert" className="mt-2 text-sm font-medium text-danger">
							{voteError}
						</p>
					) : null}
					{detail.isOwner ? (
						<p className="mt-3 rounded-card border-l-2 border-accent bg-paper p-2 text-xs text-muted">
							{t('feedback.detail.ownerNote')}
						</p>
					) : null}
				</header>

				<div className="mt-5 space-y-6">
					<section aria-labelledby="feedback-description-heading">
						<h2 id="feedback-description-heading" className="text-base font-bold text-ink">
							{t('feedback.detail.descriptionHeading')}
						</h2>
						<div className="mt-2 text-sm">
							<MarkdownContent content={detail.description} />
						</div>
					</section>
					{detail.reproductionSteps ? (
						<section>
							<h2 className="text-base font-bold text-ink">{t('feedback.detail.reproductionHeading')}</h2>
							<div className="mt-2 text-sm">
								<MarkdownContent content={detail.reproductionSteps} />
							</div>
						</section>
					) : null}
					{detail.expectedBehavior ? (
						<section>
							<h2 className="text-base font-bold text-ink">{t('feedback.detail.expectedHeading')}</h2>
							<div className="mt-2 text-sm">
								<MarkdownContent content={detail.expectedBehavior} />
							</div>
						</section>
					) : null}
					{detail.actualBehavior ? (
						<section>
							<h2 className="text-base font-bold text-ink">{t('feedback.detail.actualHeading')}</h2>
							<div className="mt-2 text-sm">
								<MarkdownContent content={detail.actualBehavior} />
							</div>
						</section>
					) : null}

					{detail.submitterType ? (
						<section className="rounded-card border border-line bg-paper p-4">
							<h2 className="text-base font-bold text-ink">{t('feedback.detail.technicalHeading')}</h2>
							<dl className="mt-2 grid gap-2 text-sm sm:grid-cols-3">
								<div>
									<dt className="text-xs font-semibold text-muted">{t('feedback.detail.browserLabel')}</dt>
									<dd>{detail.browserInfo || '—'}</dd>
								</div>
								<div>
									<dt className="text-xs font-semibold text-muted">{t('feedback.detail.osLabel')}</dt>
									<dd>{detail.osInfo || '—'}</dd>
								</div>
								<div>
									<dt className="text-xs font-semibold text-muted">{t('feedback.detail.deviceLabel')}</dt>
									<dd>{detail.deviceInfo || '—'}</dd>
								</div>
							</dl>
							{detail.evidenceUrls && detail.evidenceUrls.length > 0 ? (
								<div className="mt-4">
									<h3 className="text-sm font-bold text-ink">{t('feedback.detail.evidenceHeading')}</h3>
									<ul className="mt-1 space-y-1 text-sm">
										{detail.evidenceUrls.map((url) => (
											<li key={url}>
												<a
													href={url}
													target="_blank"
													rel="noopener noreferrer nofollow"
													className="break-all text-brand underline underline-offset-4"
												>
													{url}
												</a>
											</li>
										))}
									</ul>
									<p className="mt-2 text-xs text-muted">{t('feedback.detail.evidencePrivacy')}</p>
								</div>
							) : null}
							{detail.contactEmail ? (
								<div className="mt-4">
									<h3 className="text-sm font-bold text-ink">{t('feedback.detail.contactHeading')}</h3>
									<p className="mt-1 break-all text-sm">{detail.contactEmail}</p>
									<p className="mt-1 text-xs text-muted">{t('feedback.detail.contactPrivacy')}</p>
								</div>
							) : null}
						</section>
					) : null}

					{detail.resolutionSummary ? (
						<section className="rounded-card border border-line bg-success-soft p-4">
							<h2 className="text-base font-bold text-ink">{t('feedback.detail.resolutionHeading')}</h2>
							<div className="mt-2 text-sm">
								<MarkdownContent content={detail.resolutionSummary} />
							</div>
						</section>
					) : null}

					<section>
						<h2 className="text-base font-bold text-ink">{t('feedback.detail.historyHeading')}</h2>
						<ol className="mt-2 space-y-2 border-l-2 border-line pl-4 text-sm">
							{detail.statusHistory.map((entry, index) => (
								<li key={`${entry.createdAt}-${index}`}>
									<p className="font-medium text-ink">{historyLabel(entry)}</p>
									<p className="text-xs text-muted">{formatDateTime(entry.createdAt, locale)}</p>
								</li>
							))}
						</ol>
					</section>

					<section aria-labelledby="feedback-comments-heading">
						<h2 id="feedback-comments-heading" className="inline-flex items-center gap-2 text-base font-bold text-ink">
							<MessageSquare className="size-4" aria-hidden="true" />
							{t('feedback.detail.commentsHeading')} ({detail.commentCount})
						</h2>
						{detail.comments.length === 0 ? (
							<p className="mt-2 text-sm text-muted">{t('feedback.detail.noComments')}</p>
						) : (
							<div className="mt-3">
								<CommentThread
									comments={detail.comments}
									parentId={null}
									locale={locale}
									replyToId={replyTo?.id ?? null}
									onReply={(comment) =>
										setReplyTo((current) => (current?.id === comment.id ? null : comment))
									}
								/>
							</div>
						)}

						<form onSubmit={(event) => void handleCommentSubmit(event)} className="mt-5 space-y-2" noValidate>
							<label htmlFor={commentId} className="block text-sm font-semibold text-ink">
								{replyTo
									? t('feedback.detail.replyTo', {
											author: replyTo.isOwn
												? t('feedback.detail.authorOwn')
												: t(
														replyTo.authorType === 'member'
															? 'feedback.detail.authorMember'
															: 'feedback.detail.authorGuest',
													),
										})
									: t('feedback.detail.commentLabel')}
							</label>
							<textarea
								id={commentId}
								value={commentBody}
								onChange={(event) => setCommentBody(targetValue(event))}
								disabled={commenting}
								rows={3}
								maxLength={4000}
								placeholder={t('feedback.detail.commentPlaceholder')}
								className={`${fieldClass} resize-y`}
							/>
							{commentError ? <FormBanner tone="error">{commentError}</FormBanner> : null}
							<div className="flex flex-wrap items-center gap-2.5">
								<button type="submit" disabled={commenting} className={primaryActionClass}>
									{commenting
										? t('feedback.detail.commenting')
										: replyTo
											? t('feedback.detail.replySubmit')
											: t('feedback.detail.commentSubmit')}
								</button>
								{replyTo ? (
									<button
										type="button"
										onClick={() => setReplyTo(null)}
										className={secondaryButtonClass}
									>
										{t('feedback.detail.cancelReply')}
									</button>
								) : null}
							</div>
						</form>
					</section>
				</div>
			</article>
		</div>
	);
}

function targetValue(event: { target: unknown }): string {
	return (event.target as { value: string }).value;
}
