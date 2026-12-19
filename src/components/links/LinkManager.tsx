import { KeyRound, Link2, Pause, Pencil, Play, RotateCw, Search, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { translateApiError, translateValidationIssue } from '../../i18n/apiErrors';
import { formatDateTime, formatNumber } from '../../i18n/format';
import { deleteLink, fetchLinks, normalizeApiError, updateLink } from '../../lib/api';
import { validateDestinationField } from '../../lib/linkForm';
import { useLinkQuota } from '../../lib/useLinkQuota';
import { API_ERROR_CODES, type ApiErrorParams } from '../../shared/api';
import type { ShortLinkData } from '../../shared/links';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../../shared/password';
import { FormBanner } from '../auth/FormBanner';
import {
	buttonClass,
	fieldClass as inputClass,
	primaryButtonClass as primaryActionClass,
} from '../../lib/ui';
import { ConfirmDialog } from './ConfirmDialog';
import { CopyButton } from './CopyButton';
import { QuotaIndicator } from './QuotaIndicator';
import { SharePanel } from '../share/SharePanel';
import { ItemAnalyticsPanel } from '../analytics/ItemAnalyticsPanel';
import { EmptyState } from '../ui/EmptyState';
import { Spinner } from '../ui/Spinner';
import { Alert } from '../ui/Alert';
import { PageHeader } from '../ui/PageHeader';

interface LinkManagerProps {
	mode?: 'auto' | 'member';
}

type ListState =
	| { status: 'loading'; links: [] }
	| { status: 'ready'; links: ShortLinkData[] }
	| { status: 'error'; links: []; errorCode: string; errorParams?: ApiErrorParams };

interface Notice {
	tone: 'success' | 'error';
	text: string;
}

const STATUS_TONE: Record<'active' | 'disabled' | 'expired', string> = {
	active: 'bg-success-soft',
	disabled: 'bg-warning-soft',
	expired: 'bg-danger-soft',
};

function linkStatus(link: ShortLinkData): 'active' | 'disabled' | 'expired' {
	if (link.status === 'disabled') return 'disabled';
	if (link.expiresAt !== null) {
		const expiresAt = Date.parse(link.expiresAt);
		if (!Number.isNaN(expiresAt) && expiresAt <= Date.now()) return 'expired';
	}
	return 'active';
}

export function LinkManager({ mode = 'auto' }: LinkManagerProps) {
	const { t, i18n } = useTranslation();
	const locale = i18n.resolvedLanguage ?? i18n.language;
	const { state: quotaState, reload: reloadQuota } = useLinkQuota();

	const [listState, setListState] = useState<ListState>({ status: 'loading', links: [] });
	const [reloadKey, setReloadKey] = useState(0);
	const [searchInput, setSearchInput] = useState('');
	const [appliedSearch, setAppliedSearch] = useState('');
	const [notice, setNotice] = useState<Notice | null>(null);
	const [busyId, setBusyId] = useState<string | null>(null);
	const [editingId, setEditingId] = useState<string | null>(null);
	const [editUrl, setEditUrl] = useState('');
	const [editPassword, setEditPassword] = useState('');
	const [removeEditPassword, setRemoveEditPassword] = useState(false);
	const [editIssue, setEditIssue] = useState<string | null>(null);
	const [deleteTarget, setDeleteTarget] = useState<ShortLinkData | null>(null);
	const [deletePending, setDeletePending] = useState(false);

	const formatError = (code: string, params?: ApiErrorParams): string =>
		translateApiError(t, code, {
			...params,
			...(typeof params?.resetAt === 'string'
				? {
						resetAt: formatDateTime(params.resetAt, locale, {
							dateStyle: 'medium',
							timeStyle: 'short',
						}),
					}
				: {}),
		});

	useEffect(() => {
		const controller = new AbortController();
		setListState({ status: 'loading', links: [] });

		fetchLinks(appliedSearch ? { search: appliedSearch } : {}, controller.signal)
			.then((result) => {
				if (controller.signal.aborted) return;
				setListState({ status: 'ready', links: result.links });
			})
			.catch((error: unknown) => {
				if (controller.signal.aborted) return;
				const normalized = normalizeApiError(error);
				setListState({
					status: 'error',
					links: [],
					errorCode: normalized.code,
					errorParams: normalized.params,
				});
			});

		return () => controller.abort();
	}, [reloadKey, appliedSearch]);

	const accountType =
		mode === 'member'
			? 'member'
			: quotaState.status === 'ready'
				? quotaState.quota.accountType
				: 'guest';
	const isMember = accountType === 'member';
	const heading = isMember ? t('links.manager.memberTitle') : t('links.manager.guestTitle');
	const body = isMember ? t('links.manager.memberBody') : t('links.manager.guestBody');

	const formatDate = (value: string): string =>
		formatDateTime(value, locale, { dateStyle: 'medium', timeStyle: 'short' });

	const handleSearch = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setAppliedSearch(searchInput.trim());
	};

	const clearSearch = () => {
		setSearchInput('');
		setAppliedSearch('');
	};

	const replaceLink = (updated: ShortLinkData) => {
		setListState((previous) => {
			if (previous.status !== 'ready') return previous;
			return {
				status: 'ready',
				links: previous.links.map((link) => (link.id === updated.id ? updated : link)),
			};
		});
	};

	const startEditing = (link: ShortLinkData) => {
		setEditingId(link.id);
		setEditUrl(link.originalUrl);
		setEditIssue(null);
		setNotice(null);
	};

	const cancelEditing = () => {
		setEditingId(null);
		setEditUrl('');
		setEditPassword('');
		setRemoveEditPassword(false);
		setEditIssue(null);
	};

	const handleSaveEdit = async (event: FormEvent<HTMLFormElement>, link: ShortLinkData) => {
		event.preventDefault();
		setNotice(null);
		const issue = validateDestinationField(editUrl);
		if (issue) {
			setEditIssue(translateValidationIssue(t, issue));
			return;
		}
		setBusyId(link.id);
		try {
			const updated = await updateLink(link.id, {
				url: editUrl.trim(),
				...(editPassword.length > 0 ? { password: editPassword } : {}),
				...(removeEditPassword ? { clearPassword: true } : {}),
			});
			replaceLink(updated);
			setEditingId(null);
			setEditUrl('');
			setEditPassword('');
			setRemoveEditPassword(false);
			setEditIssue(null);
			setNotice({ tone: 'success', text: t('links.manager.editSuccess') });
		} catch (error) {
			const normalized = normalizeApiError(error);
			if (normalized.code === API_ERROR_CODES.VALIDATION_FAILED && normalized.issues?.[0]) {
				setEditIssue(translateValidationIssue(t, normalized.issues[0]));
			} else {
				setNotice({
					tone: 'error',
					text: formatError(normalized.code, normalized.params),
				});
			}
		} finally {
			setBusyId(null);
		}
	};

	const handleToggleStatus = async (link: ShortLinkData) => {
		setNotice(null);
		const nextStatus = link.status === 'active' ? 'disabled' : 'active';
		setBusyId(link.id);
		try {
			const updated = await updateLink(link.id, { status: nextStatus });
			replaceLink(updated);
			setNotice({
				tone: 'success',
				text: t(`links.manager.statusSuccess.${nextStatus}`),
			});
		} catch (error) {
			const normalized = normalizeApiError(error);
			setNotice({
				tone: 'error',
				text: formatError(normalized.code, normalized.params),
			});
		} finally {
			setBusyId(null);
		}
	};

	const handleConfirmDelete = async () => {
		if (!deleteTarget) return;
		const target = deleteTarget;
		setDeletePending(true);
		setNotice(null);
		try {
			await deleteLink(target.id);
			setListState((previous) => {
				if (previous.status !== 'ready') return previous;
				return {
					status: 'ready',
					links: previous.links.filter((link) => link.id !== target.id),
				};
			});
			setDeleteTarget(null);
			setNotice({ tone: 'success', text: t('links.manager.deleteSuccess') });
		} catch (error) {
			const normalized = normalizeApiError(error);
			setDeleteTarget(null);
			setNotice({
				tone: 'error',
				text: formatError(normalized.code, normalized.params),
			});
		} finally {
			setDeletePending(false);
		}
	};

	const hasSearch = appliedSearch.length > 0;

	return (
		<section className="space-y-8 pb-20 sm:space-y-10 sm:pb-24 lg:pb-28">
			<PageHeader
				eyebrow={t('links.manager.eyebrow')}
				title={heading}
				body={body}
				size={mode === 'member' ? 'page' : 'display'}
				actions={
					<>
						<a href="/#shortener" className={primaryActionClass}>
							{t('links.manager.createAnother')}
						</a>
						{mode === 'member' ? (
							<Link to="/dashboard" className={buttonClass('ghost', 'lg')}>
								{t('links.manager.backToDashboard')}
							</Link>
						) : isMember ? (
							<Link to="/dashboard/links" className={buttonClass('ghost', 'lg')}>
								{t('links.manager.dashboardLink')}
							</Link>
						) : null}
					</>
				}
			>
				{!isMember ? (
					<p className="mt-4 max-w-[56ch] border-l-2 border-accent pl-3 text-sm leading-relaxed text-muted">
						{t('links.manager.guestNote')}
					</p>
				) : null}
				<div className="mt-6 max-w-[32rem]">
					<QuotaIndicator state={quotaState} onRetry={reloadQuota} />
				</div>
			</PageHeader>

			{notice ? <FormBanner tone={notice.tone}>{notice.text}</FormBanner> : null}

			{listState.status === 'ready' && (listState.links.length > 0 || hasSearch) ? (
				<form
					role="search"
					aria-label={t('links.manager.searchLabel')}
					onSubmit={handleSearch}
					className="flex flex-wrap items-end gap-3"
				>
					<div className="min-w-[16rem] flex-1">
						<label htmlFor="links-search" className="block text-sm font-semibold text-ink">
							{t('links.manager.searchLabel')}
						</label>
						<input
							id="links-search"
							type="search"
							value={searchInput}
							onChange={(event) =>
								setSearchInput((event.target as unknown as { value: string }).value)
							}
							placeholder={t('links.manager.searchPlaceholder')}
							maxLength={100}
							className={`mt-2 ${inputClass}`}
						/>
					</div>
					<button
						type="submit"
						className={buttonClass('primary', 'md')}
					>
						<Search className="size-4" strokeWidth={2} aria-hidden="true" />
						{t('links.manager.searchSubmit')}
					</button>
					{hasSearch || searchInput.length > 0 ? (
						<button
							type="button"
							onClick={clearSearch}
							className={buttonClass('secondary', 'md')}
						>
							{t('links.manager.searchClear')}
						</button>
					) : null}
				</form>
			) : null}

			{listState.status === 'loading' ? (
				<Spinner label={t('links.manager.loading')} />
			) : null}

			{listState.status === 'error' ? (
				<Alert tone="error" className="flex flex-wrap items-center gap-3">
					<span>{formatError(listState.errorCode, listState.errorParams)}</span>
					<button
						type="button"
						onClick={() => setReloadKey((value) => value + 1)}
						className={buttonClass('secondary', 'sm')}
					>
						<RotateCw className="size-3.5" strokeWidth={2} aria-hidden="true" />
						{t('links.manager.retry')}
					</button>
				</Alert>
			) : null}

			{listState.status === 'ready' && listState.links.length === 0 && !hasSearch ? (
				<EmptyState
					icon={Link2}
					title={t('links.manager.emptyTitle')}
					body={t('links.manager.emptyBody')}
					action={
						<a href="/#shortener" className={primaryActionClass}>
							{isMember
								? t('links.manager.emptyAction')
								: t('links.manager.emptyGuestAction')}
						</a>
					}
				/>
			) : null}

			{listState.status === 'ready' && listState.links.length === 0 && hasSearch ? (
				<EmptyState
					icon={Search}
					title={t('links.manager.noResultsTitle')}
					body={t('links.manager.noResultsBody')}
					action={
						<button
							type="button"
							onClick={clearSearch}
							className={buttonClass('secondary', 'md')}
						>
							{t('links.manager.searchClear')}
						</button>
					}
				/>
			) : null}

			{listState.status === 'ready' && listState.links.length > 0 ? (
				<ul aria-label={t('links.manager.listLabel')} className="space-y-5">
					{listState.links.map((link) => {
						const status = linkStatus(link);
						const isBusy = busyId === link.id;
						const isEditing = editingId === link.id;
						return (
							<li
								key={link.id}
								aria-label={t('links.manager.linkLabel', { code: link.code })}
								className="rounded-card border border-line bg-surface p-5 shadow-[var(--shadow-card)] sm:p-6"
							>
								<div className="flex flex-wrap items-start justify-between gap-4">
									<div className="min-w-0 flex-1 space-y-2">
										<div className="flex flex-wrap items-center gap-2">
											<a
												href={link.shortUrl}
												target="_blank"
												rel="noreferrer"
												className="break-all font-mono text-lg font-semibold text-brand underline underline-offset-4 hover:text-brand-strong"
											>
												{link.shortUrl}
											</a>
											<span className={`inline-flex items-center rounded-pill border border-line px-2.5 py-0.5 text-xs font-medium text-ink ${STATUS_TONE[status]}`}>
												{t(`links.manager.status.${status}`)}
											</span>
											{link.passwordProtected ? (
												<span className="inline-flex items-center gap-1 rounded-pill border border-brand/25 bg-brand-soft px-2.5 py-0.5 text-xs font-medium text-brand">
													<KeyRound className="size-3" aria-hidden="true" />
													{t('links.manager.passwordProtected')}
												</span>
											) : null}
										</div>
										<p className="break-all text-sm text-ink">
											<span className="font-semibold text-muted">
												{t('links.manager.destinationLabel')}:{' '}
											</span>
											{link.originalUrl}
										</p>
										<dl className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
											<div>
												<dt className="inline font-semibold">{t('links.manager.createdAt')}: </dt>
												<dd className="inline">
													<time dateTime={link.createdAt}>{formatDate(link.createdAt)}</time>
												</dd>
											</div>
											{link.expiresAt ? (
												<div>
													<dt className="inline font-semibold">{t('links.manager.expiresAt')}: </dt>
													<dd className="inline">
														<time dateTime={link.expiresAt}>{formatDate(link.expiresAt)}</time>
													</dd>
												</div>
											) : (
												<div>
													<dt className="inline font-semibold">{t('links.manager.expiresAt')}: </dt>
													<dd className="inline">{t('links.manager.noExpiry')}</dd>
												</div>
											)}
											<div className="font-semibold text-ink">
												{t('links.manager.clickCount', {
													count: formatNumber(link.clickCount, locale),
												})}
											</div>
										</dl>
									</div>

									<div className="flex flex-wrap items-center gap-2">
										<CopyButton
											value={link.shortUrl}
											label={t('links.manager.actions.copy')}
											copiedLabel={t('links.manager.actions.copied')}
											errorLabel={t('links.manager.actions.copyError')}
										/>
										<SharePanel
											url={link.shortUrl}
											resourceType="link"
											requiresPassword={link.passwordProtected}
										/>
										<ItemAnalyticsPanel contentType="short_link" id={link.id} />
										<button
											type="button"
											onClick={() => startEditing(link)}
											disabled={isBusy}
											className={buttonClass('secondary', 'sm', 'min-h-10')}
										>
											<Pencil className="size-4" strokeWidth={1.75} aria-hidden="true" />
											{t('links.manager.actions.edit')}
										</button>
										<button
											type="button"
											onClick={() => void handleToggleStatus(link)}
											disabled={isBusy}
											className={buttonClass('secondary', 'sm', 'min-h-10')}
										>
											{link.status === 'active' ? (
												<Pause className="size-4" strokeWidth={2} aria-hidden="true" />
											) : (
												<Play className="size-4" strokeWidth={2} aria-hidden="true" />
											)}
											{isBusy
												? t('links.manager.actions.working')
												: link.status === 'active'
													? t('links.manager.actions.disable')
													: t('links.manager.actions.enable')}
										</button>
										<button
											type="button"
											onClick={() => setDeleteTarget(link)}
											disabled={isBusy}
											className={buttonClass('danger', 'sm', 'min-h-10')}
										>
											<Trash2 className="size-4" strokeWidth={1.75} aria-hidden="true" />
											{t('links.manager.actions.delete')}
										</button>
									</div>
								</div>

								{isEditing ? (
									<form
										noValidate
										aria-label={t('links.manager.editFormLabel', { code: link.code })}
										onSubmit={(event) => void handleSaveEdit(event, link)}
										className="mt-5 space-y-3 border-t border-dashed border-line pt-5"
									>
										<label
											htmlFor={`edit-url-${link.id}`}
											className="block text-sm font-semibold text-ink"
										>
											{t('links.manager.editDestinationLabel')}
										</label>
										<input
											id={`edit-url-${link.id}`}
											type="url"
											inputMode="url"
											value={editUrl}
											onChange={(event) => {
												setEditUrl((event.target as unknown as { value: string }).value);
												setEditIssue(null);
											}}
											disabled={isBusy}
											maxLength={2048}
											aria-invalid={editIssue ? true : undefined}
											aria-describedby={editIssue ? `edit-url-${link.id}-error` : undefined}
											className={inputClass}
										/>
										{editIssue ? (
											<p
												id={`edit-url-${link.id}-error`}
												role="alert"
												className="text-sm font-medium text-danger"
											>
												{editIssue}
											</p>
										) : (
											<p className="text-xs text-muted">
												{t('links.manager.editDestinationHint')}
											</p>
										)}
										<div>
											<label
												htmlFor={`edit-password-${link.id}`}
												className="block text-sm font-semibold text-ink"
											>
												{t('links.manager.editPasswordLabel')}
											</label>
											<input
												id={`edit-password-${link.id}`}
												type="password"
												autoComplete="new-password"
												value={editPassword}
												onChange={(event) =>
													setEditPassword(
														(event.target as unknown as { value: string }).value,
													)
												}
												disabled={isBusy || removeEditPassword}
												minLength={PASSWORD_MIN_LENGTH}
												maxLength={PASSWORD_MAX_LENGTH}
												className={`mt-2 ${inputClass}`}
											/>
											{link.passwordProtected ? (
												<label className="mt-2 flex items-center gap-2 text-sm text-ink">
													<input
														type="checkbox"
														checked={removeEditPassword}
														onChange={(event) =>
															setRemoveEditPassword(
																(event.target as unknown as { checked: boolean })
																	.checked,
															)
														}
														disabled={isBusy || editPassword.length > 0}
													/>
													{t('links.manager.removePassword')}
												</label>
											) : null}
										</div>

										<div className="flex flex-wrap gap-2">
											<button
												type="submit"
												disabled={isBusy}
												className={buttonClass('primary', 'sm', 'min-h-10')}
											>
												{isBusy
													? t('links.manager.actions.saving')
													: t('links.manager.actions.save')}
											</button>
											<button
												type="button"
												onClick={cancelEditing}
												disabled={isBusy}
												className="inline-flex min-h-10 items-center justify-center rounded-control border border-line bg-surface px-4 py-1.5 text-sm font-semibold text-ink hover:bg-surface-2 disabled:opacity-70"
											>
												{t('links.manager.actions.cancel')}
											</button>
										</div>
									</form>
								) : null}
							</li>
						);
					})}
				</ul>
			) : null}

			<ConfirmDialog
				open={deleteTarget !== null}
				title={t('links.manager.deleteDialog.title')}
				body={t('links.manager.deleteDialog.body', { code: deleteTarget?.code ?? '' })}
				confirmLabel={t('links.manager.deleteDialog.confirm')}
				pendingLabel={t('links.manager.deleteDialog.deleting')}
				cancelLabel={t('links.manager.deleteDialog.cancel')}
				pending={deletePending}
				onConfirm={() => void handleConfirmDelete()}
				onCancel={() => setDeleteTarget(null)}
			/>
		</section>
	);
}
