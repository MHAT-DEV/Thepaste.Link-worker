import {
	ClipboardPaste,
	ExternalLink,
	Pencil,
	Plus,
	RotateCw,
	Save,
	Search,
	Trash2,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { translateApiError, translateValidationIssue } from '../../i18n/apiErrors';
import { formatDateTime, formatNumber } from '../../i18n/format';
import {
	deletePaste,
	fetchPastes,
	fetchPaste,
	normalizeApiError,
	updatePaste,
} from '../../lib/api';
import {
	detectPasteLanguage,
	getUtf8ByteLength,
	resolvePasteExpiresAt,
	toDateTimeLocalValue,
	validatePasteDraft,
	type PasteDraft,
} from '../../lib/paste';
import { API_ERROR_CODES, type ApiErrorParams, type ValidationIssue } from '../../shared/api';
import {
	PASTE_EXPIRATION_OPTIONS,
	PASTE_LANGUAGE_IDS,
	PASTE_LIMITS,
	PASTE_VISIBILITIES,
	getPasteLimitBytes,
	getPastePublicPath,
	getPastePublicUrl,
	type PasteAccountType,
	type PasteContentType,
	type PasteData,
	type PasteExpirationOption,
	type PasteLanguageId,
	type PasteListData,
	type PasteSummary,
	type PasteVisibility,
} from '../../shared/pastes';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../../shared/password';
import { FormBanner } from '../auth/FormBanner';
import { buttonClass, fieldClass as inputClass, labelClass } from '../../lib/ui';
import { ConfirmDialog } from '../links/ConfirmDialog';
import { CopyButton } from '../links/CopyButton';
import { SharePanel } from '../share/SharePanel';
import { ItemAnalyticsPanel } from '../analytics/ItemAnalyticsPanel';
import { EmptyState } from '../ui/EmptyState';
import { PageHeader } from '../ui/PageHeader';
import { Spinner } from '../ui/Spinner';
import { Alert } from '../ui/Alert';
import { Badge } from '../ui/Badge';

interface PasteManagerProps {
	mode?: 'auto' | 'member';
	initialData?: PasteListData;
}

type ListState =
	| { status: 'loading'; accountType: PasteAccountType; pastes: [] }
	| { status: 'ready'; accountType: PasteAccountType; pastes: PasteSummary[] }
	| {
			status: 'error';
			accountType: PasteAccountType;
			pastes: [];
			errorCode: string;
			errorParams?: ApiErrorParams;
	  };

interface Notice {
	tone: 'success' | 'error';
	text: string;
}

function pasteToDraft(paste: PasteData): PasteDraft {
	return {
		title: paste.title,
		content: paste.content,
		contentType: paste.contentType,
		syntaxLanguage: paste.syntaxLanguage,
		visibility: paste.visibility,
		expiration: paste.expiresAt === null ? 'never' : 'custom',
		customExpiresAt: toDateTimeLocalValue(paste.expiresAt),
		passwordProtected: paste.passwordProtected,
	};
}

function pasteToSummary(paste: PasteData, nowMs = Date.now()): PasteSummary {
	const expiresMs = paste.expiresAt === null ? null : Date.parse(paste.expiresAt);
	return {
		id: paste.id,
		title: paste.title,
		contentType: paste.contentType,
		syntaxLanguage: paste.syntaxLanguage,
		visibility: paste.visibility,
		createdAt: paste.createdAt,
		updatedAt: paste.updatedAt,
		expiresAt: paste.expiresAt,
		isExpired:
			expiresMs !== null && (Number.isNaN(expiresMs) || expiresMs <= nowMs),
		passwordProtected: paste.passwordProtected,
	};
}

export function PasteManager({ mode = 'auto', initialData }: PasteManagerProps) {
	const { t, i18n } = useTranslation();
	const locale = i18n.resolvedLanguage ?? i18n.language;
	const defaultAccountType: PasteAccountType =
		mode === 'member' ? 'member' : (initialData?.accountType ?? 'guest');

	const [listState, setListState] = useState<ListState>(() =>
		initialData
			? {
					status: 'ready',
					accountType: initialData.accountType,
					pastes: initialData.pastes,
				}
			: { status: 'loading', accountType: defaultAccountType, pastes: [] },
	);
	const [reloadKey, setReloadKey] = useState(0);
	const [searchInput, setSearchInput] = useState('');
	const [appliedSearch, setAppliedSearch] = useState('');
	const [notice, setNotice] = useState<Notice | null>(null);
	const [busyId, setBusyId] = useState<string | null>(null);
	const [loadingEditId, setLoadingEditId] = useState<string | null>(null);
	const [editingId, setEditingId] = useState<string | null>(null);
	const [editDraft, setEditDraft] = useState<PasteDraft | null>(null);
	const [editPassword, setEditPassword] = useState('');
	const [removeEditPassword, setRemoveEditPassword] = useState(false);
	const [editError, setEditError] = useState<string | null>(null);
	const [savingEdit, setSavingEdit] = useState(false);
	const [deleteTarget, setDeleteTarget] = useState<PasteSummary | null>(null);
	const [deletePending, setDeletePending] = useState(false);

	const formatError = (code: string, params?: ApiErrorParams): string =>
		translateApiError(t, code, params);

	useEffect(() => {
		const controller = new AbortController();
		if (!initialData) {
			setListState((previous) => ({
				status: 'loading',
				accountType: mode === 'member' ? 'member' : previous.accountType,
				pastes: [],
			}));
		}

		fetchPastes(appliedSearch ? { search: appliedSearch } : {}, controller.signal)
			.then((result) => {
				if (controller.signal.aborted) return;
				setListState({
					status: 'ready',
					accountType: mode === 'member' ? 'member' : result.accountType,
					pastes: result.pastes,
				});
			})
			.catch((error: unknown) => {
				if (controller.signal.aborted) return;
				const normalized = normalizeApiError(error);
				setListState((previous) => ({
					status: 'error',
					accountType: previous.accountType,
					pastes: [],
					errorCode: normalized.code,
					errorParams: normalized.params,
				}));
			});

		return () => controller.abort();
	}, [reloadKey, appliedSearch, initialData, mode]);

	const accountType = mode === 'member' ? 'member' : listState.accountType;
	const isMember = accountType === 'member';
	const limitBytes = getPasteLimitBytes(accountType);
	const heading = isMember ? t('pastes.manager.memberTitle') : t('pastes.manager.guestTitle');
	const body = isMember ? t('pastes.manager.memberBody') : t('pastes.manager.guestBody');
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

	const updateList = (updater: (pastes: PasteSummary[]) => PasteSummary[]) => {
		setListState((previous) => {
			if (previous.status !== 'ready') return previous;
			return { ...previous, pastes: updater(previous.pastes) };
		});
	};

	const handleStartEdit = async (paste: PasteSummary) => {
		setNotice(null);
		setEditError(null);
		setEditingId(null);
		setEditDraft(null);
		setEditPassword('');
		setRemoveEditPassword(false);
		setLoadingEditId(paste.id);
		try {
			const full = await fetchPaste(paste.id);
			setEditDraft(pasteToDraft(full));
			setEditingId(paste.id);
		} catch (error) {
			const normalized = normalizeApiError(error);
			setNotice({
				tone: 'error',
				text: formatError(normalized.code, normalized.params),
			});
		} finally {
			setLoadingEditId(null);
		}
	};

	const cancelEdit = () => {
		setEditingId(null);
		setEditDraft(null);
		setEditPassword('');
		setRemoveEditPassword(false);
		setEditError(null);
	};

	const updateEditDraft = (patch: Partial<PasteDraft>) => {
		setEditDraft((current) => (current ? { ...current, ...patch } : current));
		setEditError(null);
	};

	const handleEditContentTypeChange = (next: PasteContentType) => {
		if (!editDraft) return;
		const syntaxLanguage: PasteLanguageId =
			next === 'markdown'
				? 'markdown'
				: next === 'plain'
					? 'plaintext'
					: editDraft.syntaxLanguage === 'markdown' || editDraft.syntaxLanguage === 'plaintext'
						? detectPasteLanguage(editDraft.content)
						: editDraft.syntaxLanguage;
		updateEditDraft({ contentType: next, syntaxLanguage });
	};

	const handleSaveEdit = async (event: FormEvent<HTMLFormElement>, pasteId: string) => {
		event.preventDefault();
		if (!editDraft) return;
		setNotice(null);
		setEditError(null);
		const syntaxLanguage: PasteLanguageId =
			editDraft.contentType === 'markdown'
				? 'markdown'
				: editDraft.contentType === 'plain'
					? 'plaintext'
					: editDraft.syntaxLanguage;
		const draft: PasteDraft = { ...editDraft, syntaxLanguage };
		const issues = validatePasteDraft(draft, accountType);
		if (issues.length > 0) {
			setEditError(translateValidationIssue(t, issues[0] as ValidationIssue));
			return;
		}
		const resolvedExpiry =
			draft.expiration === 'custom'
				? resolvePasteExpiresAt('custom', draft.customExpiresAt)
				: null;
		if (resolvedExpiry === undefined) {
			setEditError(translateValidationIssue(t, { path: 'expiresAt', code: 'INVALID_EXPIRATION' }));
			return;
		}
		if (draft.visibility !== 'unlisted' && accountType === 'guest') {
			setEditError(t('pastes.manager.guestVisibilityBlocked'));
			return;
		}

		setSavingEdit(true);
		setBusyId(pasteId);
		try {
			const updated = await updatePaste(pasteId, {
				title: draft.title.trim(),
				content: draft.content,
				contentType: draft.contentType,
				syntaxLanguage: draft.syntaxLanguage,
				visibility: draft.visibility,
				expiration: draft.expiration,
				...(draft.expiration === 'custom' && resolvedExpiry !== null
					? { expiresAt: resolvedExpiry }
					: {}),
				...(editPassword.length > 0 ? { password: editPassword } : {}),
				...(removeEditPassword ? { clearPassword: true } : {}),
			});
			const summary = pasteToSummary(updated);
			updateList((pastes) => pastes.map((item) => (item.id === pasteId ? summary : item)));
			setEditingId(null);
			setEditDraft(null);
			setEditPassword('');
			setRemoveEditPassword(false);
			setEditError(null);
			setNotice({ tone: 'success', text: t('pastes.manager.editSuccess') });
		} catch (error) {
			const normalized = normalizeApiError(error);
			if (normalized.code === API_ERROR_CODES.VALIDATION_FAILED && normalized.issues?.[0]) {
				setEditError(translateValidationIssue(t, normalized.issues[0]));
			} else {
				setEditError(formatError(normalized.code, normalized.params));
			}
		} finally {
			setSavingEdit(false);
			setBusyId(null);
		}
	};

	const handleConfirmDelete = async () => {
		if (!deleteTarget) return;
		const target = deleteTarget;
		setDeletePending(true);
		setNotice(null);
		try {
			await deletePaste(target.id);
			updateList((pastes) => pastes.filter((item) => item.id !== target.id));
			if (editingId === target.id) cancelEdit();
			setDeleteTarget(null);
			setNotice({ tone: 'success', text: t('pastes.manager.deleteSuccess') });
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
	const editByteLength = editDraft ? getUtf8ByteLength(editDraft.content) : 0;

	return (
		<section className="space-y-8 pb-20 sm:space-y-10 sm:pb-24 lg:pb-28">
			<PageHeader
				eyebrow={t('pastes.manager.eyebrow')}
				title={heading}
				body={body}
				size={mode === 'member' ? 'page' : 'display'}
				actions={
					<>
						<a href="/#pastebin" className={buttonClass('primary', 'md')}>
							<Plus className="size-4" strokeWidth={1.75} aria-hidden="true" />
							{t('pastes.manager.createAnother')}
						</a>
						{mode === 'member' ? (
							<Link to="/dashboard" className={buttonClass('ghost', 'lg')}>
								{t('pastes.manager.backToDashboard')}
							</Link>
						) : isMember ? (
							<Link to="/dashboard/pastes" className={buttonClass('ghost', 'lg')}>
								{t('pastes.manager.dashboardLink')}
							</Link>
						) : null}
					</>
				}
			>
				{!isMember ? (
					<p className="mt-4 max-w-[58ch] border-l-2 border-accent pl-3 text-sm leading-relaxed text-muted">
						{t('pastes.manager.guestNote')}
					</p>
				) : null}
				<p className="mt-5 font-mono text-xs font-semibold uppercase tracking-[0.12em] text-muted">
					{t('pastes.manager.limitNote', {
						limit: formatNumber(limitBytes, locale),
						accountType: t(`pastes.account.${accountType}`),
					})}
				</p>
			</PageHeader>

			{notice ? <FormBanner tone={notice.tone}>{notice.text}</FormBanner> : null}

			{listState.status === 'ready' && (listState.pastes.length > 0 || hasSearch) ? (
				<form
					role="search"
					aria-label={t('pastes.manager.searchLabel')}
					onSubmit={handleSearch}
					className="flex flex-wrap items-end gap-3"
				>
					<div className="min-w-[16rem] flex-1">
						<label htmlFor="pastes-search" className={labelClass}>
							{t('pastes.manager.searchLabel')}
						</label>
						<input
							id="pastes-search"
							type="search"
							value={searchInput}
							onChange={(event) =>
								setSearchInput((event.target as unknown as { value: string }).value)
							}
							placeholder={t('pastes.manager.searchPlaceholder')}
							maxLength={PASTE_LIMITS.searchMaxLength}
							className={`mt-2 ${inputClass}`}
						/>
					</div>
					<button
						type="submit"
						className={buttonClass('primary', 'md')}
					>
						<Search className="size-4" strokeWidth={2} aria-hidden="true" />
						{t('pastes.manager.searchSubmit')}
					</button>
					{hasSearch || searchInput.length > 0 ? (
						<button
							type="button"
							onClick={clearSearch}
							className={buttonClass('secondary', 'md')}
						>
							{t('pastes.manager.searchClear')}
						</button>
					) : null}
				</form>
			) : null}

			{listState.status === 'loading' ? (
				<Spinner label={t('pastes.manager.loading')} />
			) : null}

			{listState.status === 'error' ? (
				<Alert tone="error" className="flex flex-wrap items-center gap-3">
					<span>
						{formatError(listState.errorCode, listState.errorParams) ??
							t('pastes.manager.loadError')}
					</span>
					<button
						type="button"
						onClick={() => setReloadKey((value) => value + 1)}
						className={buttonClass('secondary', 'sm')}
					>
						<RotateCw className="size-4" strokeWidth={1.75} aria-hidden="true" />
						{t('pastes.manager.retry')}
					</button>
				</Alert>
			) : null}

			{listState.status === 'ready' && listState.pastes.length === 0 && !hasSearch ? (
				<EmptyState
					icon={ClipboardPaste}
					title={
						isMember
							? t('pastes.manager.emptyTitle')
							: t('pastes.manager.emptyGuestTitle')
					}
					body={isMember ? t('pastes.manager.emptyBody') : t('pastes.manager.emptyGuestBody')}
					action={
						<a href="/#pastebin" className={buttonClass('primary', 'md')}>
							{t('pastes.manager.emptyAction')}
						</a>
					}
				/>
			) : null}

			{listState.status === 'ready' && listState.pastes.length === 0 && hasSearch ? (
				<EmptyState
					icon={Search}
					title={t('pastes.manager.noResultsTitle')}
					body={t('pastes.manager.noResultsBody', { query: appliedSearch })}
					action={
						<button
							type="button"
							onClick={clearSearch}
							className={buttonClass('secondary', 'md')}
						>
							{t('pastes.manager.searchClear')}
						</button>
					}
				/>
			) : null}

			{listState.status === 'ready' && listState.pastes.length > 0 ? (
				<ul aria-label={t('pastes.manager.listLabel')} className="space-y-4">
					{listState.pastes.map((paste) => {
						const title =
							paste.title.trim().length > 0 ? paste.title : t('pastes.viewer.untitled');
						const isEditing = editingId === paste.id && editDraft !== null;
						const busy = busyId === paste.id || loadingEditId === paste.id;
						return (
							<li
								key={paste.id}
								className="relative rounded-card border border-line bg-surface p-5 shadow-[var(--shadow-card)] sm:p-6"
							>
								<div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
									<div className="min-w-0">
										<div className="flex flex-wrap items-center gap-2">
											<h2 className="break-words text-xl font-bold tracking-[-0.02em] text-ink">
												{title}
											</h2>
											<Badge tone="neutral">
												{t(`pastes.contentTypes.${paste.contentType}`)}
											</Badge>
											{paste.contentType === 'code' ? (
												<Badge tone="outline">
													{t(`pastes.languages.${paste.syntaxLanguage}`)}
												</Badge>
											) : null}
											<Badge tone={paste.visibility === 'private' ? 'danger' : 'success'}>
												{t(`pastes.visibility.${paste.visibility}`)}
											</Badge>
											{paste.isExpired ? (
												<Badge tone="danger">{t('pastes.manager.expiredStatus')}</Badge>
											) : null}
										</div>
										<dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-muted">
											<div className="flex items-center gap-1.5">
												<dt className="font-semibold">{t('pastes.manager.createdLabel')}:</dt>
												<dd>
													<time dateTime={paste.createdAt}>{formatDate(paste.createdAt)}</time>
												</dd>
											</div>
											<div className="flex items-center gap-1.5">
												<dt className="font-semibold">{t('pastes.manager.updatedLabel')}:</dt>
												<dd>
													<time dateTime={paste.updatedAt}>{formatDate(paste.updatedAt)}</time>
												</dd>
											</div>
											<div className="flex items-center gap-1.5">
												<dt className="font-semibold">{t('pastes.manager.expiresLabel')}:</dt>
												<dd>
													{paste.expiresAt !== null ? (
														<time dateTime={paste.expiresAt}>{formatDate(paste.expiresAt)}</time>
													) : (
														t('pastes.manager.noExpiry')
													)}
												</dd>
											</div>
										</dl>
										<div className="mt-3 flex flex-wrap items-center gap-2">
											<CopyButton
												value={getPastePublicUrl(paste.id)}
												label={t('pastes.manager.copyUrl')}
												copiedLabel={t('pastes.viewer.copied')}
												errorLabel={t('pastes.viewer.copyError')}
											/>
											<SharePanel
												url={getPastePublicUrl(paste.id)}
												resourceType="paste"
												title={
													paste.visibility === 'private' || paste.title.trim().length === 0
														? undefined
														: paste.title
												}
												requiresPassword={paste.passwordProtected}
												isPrivate={paste.visibility === 'private'}
											/>
											<ItemAnalyticsPanel contentType="paste" id={paste.id} />
										</div>
									</div>

									<div className="flex flex-wrap items-center gap-2 lg:justify-end">
										{!paste.isExpired ? (
											<Link
												to={getPastePublicPath(paste.id)}
												className={buttonClass('secondary', 'sm', 'min-h-10')}
											>
												<ExternalLink className="size-4" strokeWidth={1.75} aria-hidden="true" />
												{t('pastes.manager.viewAction')}
											</Link>
										) : null}
										{!paste.isExpired ? (
											<button
												type="button"
												onClick={() => void handleStartEdit(paste)}
												disabled={busy}
												className={buttonClass('secondary', 'sm', 'min-h-10')}
											>
												<Pencil className="size-4" strokeWidth={2} aria-hidden="true" />
												{t('pastes.manager.editAction')}
											</button>
										) : null}
										<button
											type="button"
											onClick={() => setDeleteTarget(paste)}
											disabled={busy}
											className={buttonClass('danger', 'sm', 'min-h-10')}
										>
											<Trash2 className="size-4" strokeWidth={2} aria-hidden="true" />
											{t('pastes.manager.deleteAction')}
										</button>
									</div>
								</div>

								{isEditing && editDraft ? (
									<form
										noValidate
										aria-label={t('pastes.manager.editFormLabel', { title })}
										aria-busy={savingEdit}
										onSubmit={(event) => void handleSaveEdit(event, paste.id)}
										className="mt-5 space-y-4 border-t border-dashed border-line pt-5"
									>
										<h3 className="text-lg font-bold text-ink">
											{t('pastes.manager.editTitle')}
										</h3>
										{editError ? <FormBanner tone="error">{editError}</FormBanner> : null}
										<div>
											<label htmlFor={`paste-edit-title-${paste.id}`} className={labelClass}>
												{t('pastes.editor.titleLabel')}
											</label>
											<input
												id={`paste-edit-title-${paste.id}`}
												type="text"
												value={editDraft.title}
												onChange={(event) =>
													updateEditDraft({
														title: (event.target as unknown as { value: string }).value,
													})
												}
												disabled={savingEdit}
												maxLength={PASTE_LIMITS.titleMaxLength}
												className={`mt-2 ${inputClass}`}
											/>
										</div>
										<div>
											<label htmlFor={`paste-edit-content-${paste.id}`} className={labelClass}>
												{t('pastes.editor.contentLabel')}
											</label>
											<textarea
												id={`paste-edit-content-${paste.id}`}
												rows={10}
												value={editDraft.content}
												onChange={(event) =>
													updateEditDraft({
														content: (event.target as unknown as { value: string }).value,
													})
												}
												disabled={savingEdit}
												spellCheck={editDraft.contentType !== 'code'}
												className={`mt-2 resize-y font-mono text-sm leading-relaxed ${inputClass}`}
											/>
											<p
												className={`mt-1.5 text-right font-mono text-xs font-semibold ${
													editByteLength > limitBytes ? 'text-danger' : 'text-muted'
												}`}
											>
												{editByteLength > limitBytes
													? t('pastes.editor.byteCountOver', {
															used: formatNumber(editByteLength, locale),
															limit: formatNumber(limitBytes, locale),
														})
													: t('pastes.editor.byteCount', {
															used: formatNumber(editByteLength, locale),
															limit: formatNumber(limitBytes, locale),
														})}
											</p>
										</div>
										<div className="grid gap-4 sm:grid-cols-2">
											<div>
												<label htmlFor={`paste-edit-type-${paste.id}`} className={labelClass}>
													{t('pastes.editor.contentTypeLabel')}
												</label>
												<select
													id={`paste-edit-type-${paste.id}`}
													value={editDraft.contentType}
													onChange={(event) =>
														handleEditContentTypeChange(
															(event.target as unknown as { value: PasteContentType }).value,
														)
													}
													disabled={savingEdit}
													className={`mt-2 ${inputClass}`}
												>
													{(['plain', 'code', 'markdown'] as const).map((type) => (
														<option key={type} value={type}>
															{t(`pastes.contentTypes.${type}`)}
														</option>
													))}
												</select>
											</div>
											{editDraft.contentType === 'code' ? (
												<div>
													<label htmlFor={`paste-edit-language-${paste.id}`} className={labelClass}>
														{t('pastes.editor.languageLabel')}
													</label>
													<select
														id={`paste-edit-language-${paste.id}`}
														value={editDraft.syntaxLanguage}
														onChange={(event) =>
															updateEditDraft({
																syntaxLanguage: (
																	event.target as unknown as { value: PasteLanguageId }
																).value,
															})
														}
														disabled={savingEdit}
														className={`mt-2 ${inputClass}`}
													>
														{PASTE_LANGUAGE_IDS.map((language) => (
															<option key={language} value={language}>
																{t(`pastes.languages.${language}`)}
															</option>
														))}
													</select>
												</div>
											) : null}
										</div>
										<div className="grid gap-4 sm:grid-cols-2">
											<div>
												<label htmlFor={`paste-edit-visibility-${paste.id}`} className={labelClass}>
													{t('pastes.editor.visibilityLabel')}
												</label>
												<select
													id={`paste-edit-visibility-${paste.id}`}
													value={editDraft.visibility}
													onChange={(event) =>
														updateEditDraft({
															visibility: (
																event.target as unknown as { value: PasteVisibility }
															).value,
														})
													}
													disabled={savingEdit}
													className={`mt-2 ${inputClass}`}
												>
													{(
														isMember ? PASTE_VISIBILITIES : (['unlisted'] as const)
													).map((option) => (
														<option key={option} value={option}>
															{t(`pastes.visibility.${option}`)}
														</option>
													))}
												</select>
											</div>
											<div>
												<label htmlFor={`paste-edit-expiration-${paste.id}`} className={labelClass}>
													{t('pastes.editor.expirationLabel')}
												</label>
												<select
													id={`paste-edit-expiration-${paste.id}`}
													value={editDraft.expiration}
													onChange={(event) =>
														updateEditDraft({
															expiration: (
																event.target as unknown as { value: PasteExpirationOption }
															).value,
														})
													}
													disabled={savingEdit}
													className={`mt-2 ${inputClass}`}
												>
													{PASTE_EXPIRATION_OPTIONS.map((option) => (
														<option key={option} value={option}>
															{t(`pastes.expirationOptions.${option}`)}
														</option>
													))}
												</select>
												{editDraft.expiration === 'custom' ? (
													<input
														type="datetime-local"
														aria-label={t('pastes.editor.customExpirationLabel')}
														value={editDraft.customExpiresAt}
														onChange={(event) =>
															updateEditDraft({
																customExpiresAt: (
																	event.target as unknown as { value: string }
																).value,
															})
														}
														disabled={savingEdit}
														className={`mt-2 ${inputClass}`}
													/>
												) : null}
											</div>
										</div>
										<div>
											<label htmlFor={`edit-paste-password-${paste.id}`} className="block text-sm font-semibold text-ink">
												{t('pastes.manager.editPasswordLabel')}
											</label>
											<input
												id={`edit-paste-password-${paste.id}`}
												type="password"
												autoComplete="new-password"
												value={editPassword}
												onChange={(event) =>
													setEditPassword(
														(event.target as unknown as { value: string }).value,
													)
												}
												disabled={savingEdit || removeEditPassword}
												minLength={PASSWORD_MIN_LENGTH}
												maxLength={PASSWORD_MAX_LENGTH}
												className={`mt-2 ${inputClass}`}
											/>
											{editDraft.passwordProtected ? (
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
														disabled={savingEdit || editPassword.length > 0}
													/>
													{t('pastes.manager.removePassword')}
												</label>
											) : null}
										</div>
										<div className="flex flex-wrap items-center gap-2.5">
											<button
												type="submit"
												disabled={savingEdit}
												className={buttonClass('primary', 'md')}
											>
												<Save className="size-4" strokeWidth={1.75} aria-hidden="true" />
												{savingEdit
													? t('pastes.manager.saving')
													: t('pastes.manager.saveEdit')}
											</button>
											<button
												type="button"
												onClick={cancelEdit}
												disabled={savingEdit}
												className="inline-flex min-h-11 items-center justify-center rounded-control border border-line bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-2 disabled:opacity-70"
											>
												{t('pastes.manager.cancel')}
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
				title={t('pastes.manager.deleteDialog.title')}
				body={t('pastes.manager.deleteDialog.body', {
					title:
						deleteTarget && deleteTarget.title.trim().length > 0
							? deleteTarget.title
							: t('pastes.viewer.untitled'),
				})}
				confirmLabel={t('pastes.manager.deleteDialog.confirm')}
				pendingLabel={t('pastes.manager.deleteDialog.deleting')}
				cancelLabel={t('pastes.manager.deleteDialog.cancel')}
				pending={deletePending}
				onConfirm={() => void handleConfirmDelete()}
				onCancel={() => setDeleteTarget(null)}
			/>
		</section>
	);
}
