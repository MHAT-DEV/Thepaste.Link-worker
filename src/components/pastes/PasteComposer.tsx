import { ClipboardPaste, Link as LinkIcon, Lock, Save, WandSparkles } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { translateApiError, translateValidationIssue } from '../../i18n/apiErrors';
import { formatNumber } from '../../i18n/format';
import { createPaste, normalizeApiError } from '../../lib/api';
import { issuesToFieldMap } from '../../lib/authForm';
import {
	detectPasteLanguage,
	getUtf8ByteLength,
	resolvePasteExpiresAt,
	validatePasteDraft,
} from '../../lib/paste';
import { createSubmissionLock } from '../../lib/submission';
import { API_ERROR_CODES, type ApiErrorParams, type ValidationIssue } from '../../shared/api';
import {
	PASTE_EXPIRATION_OPTIONS,
	PASTE_LANGUAGE_IDS,
	PASTE_LIMITS,
	PASTE_VISIBILITIES,
	TEXT_SHARING_FORMATS,
	applyTextSharingFormat,
	getPasteLimitBytes,
	type PasteAccountType,
	type PasteContentType,
	type PasteData,
	type PasteExpirationOption,
	type PasteLanguageId,
	type PasteVisibility,
	type TextSharingFormat,
} from '../../shared/pastes';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../../shared/password';
import { FormBanner } from '../auth/FormBanner';
import {
	buttonClass,
	eyebrowClass,
	fieldClass as inputClass,
	fieldHintClass,
	labelClass,
} from '../../lib/ui';
import { PasteResult } from './PasteResult';

const hintClass = `mt-1.5 ${fieldHintClass}`;

interface PasteComposerProps {
	accountType?: PasteAccountType;
	onSwitchCreation?: (mode: 'links' | 'pastes') => void;
}

export function PasteComposer({ accountType = 'guest', onSwitchCreation }: PasteComposerProps) {
	const { t, i18n } = useTranslation();
	const locale = i18n.resolvedLanguage ?? i18n.language;
	const titleId = useId();
	const contentId = useId();
	const typeId = useId();
	const languageId = useId();
	const visibilityId = useId();
	const expirationId = useId();
	const customExpirationId = useId();

	const [title, setTitle] = useState('');
	const [content, setContent] = useState('');
	const [contentType, setContentType] = useState<PasteContentType>('plain');
	const [syntaxLanguage, setSyntaxLanguage] = useState<PasteLanguageId>('plaintext');
	const [format, setFormat] = useState<TextSharingFormat>('plain');
	const [languagePinned, setLanguagePinned] = useState(false);
	const [visibility, setVisibility] = useState<PasteVisibility>('unlisted');
	const [expiration, setExpiration] = useState<PasteExpirationOption>('never');
	const [customExpiresAt, setCustomExpiresAt] = useState('');
	const [password, setPassword] = useState('');

	const [issues, setIssues] = useState<ValidationIssue[]>([]);
	const [formError, setFormError] = useState<{ code: string; params?: ApiErrorParams } | null>(null);
	const [submitting, setSubmitting] = useState(false);
	const [created, setCreated] = useState<PasteData | null>(null);
	const submissionLock = useRef(createSubmissionLock());

	const isMember = accountType === 'member';
	const limitBytes = getPasteLimitBytes(accountType);
	const byteLength = useMemo(() => getUtf8ByteLength(content), [content]);
	const overLimit = byteLength > limitBytes;
	const visibilityOptions = isMember
		? PASTE_VISIBILITIES
		: (['unlisted'] as const);

	useEffect(() => {
		if (!isMember && visibility !== 'unlisted') setVisibility('unlisted');
	}, [isMember, visibility]);

	const fieldErrors = issuesToFieldMap(issues);
	const errorFor = (path: string): string | undefined => {
		const issue = fieldErrors[path];
		return issue ? translateValidationIssue(t, issue) : undefined;
	};
	const titleError = errorFor('title');
	const contentError = errorFor('content');
	const visibilityError = errorFor('visibility');
	const expirationError = errorFor('expiresAt');
	const passwordError = errorFor('password');

	const formErrorText = formError
		? translateApiError(t, formError.code, formError.params)
		: issues.length > 0 && !titleError && !contentError && !visibilityError && !expirationError
			? translateApiError(t, API_ERROR_CODES.VALIDATION_FAILED)
			: null;

	const clearErrorFor = (path: string) => {
		setIssues((current) => current.filter((issue) => issue.path !== path));
		setFormError(null);
	};

	const handleFormatChange = (next: TextSharingFormat) => {
		setFormat(next);
		setLanguagePinned(false);
		const selection = applyTextSharingFormat(next, syntaxLanguage);
		setContentType(selection.contentType);
		setSyntaxLanguage(
			next === 'code' && selection.syntaxLanguage === 'javascript' && !content.trim()
				? syntaxLanguage
				: selection.syntaxLanguage,
		);
		setIssues((current) => current.filter((issue) => issue.path !== 'content'));
	};

	const handleContentChange = (value: string) => {
		setContent(value);
		if (format === 'code' && !languagePinned) {
			setSyntaxLanguage(detectPasteLanguage(value));
		}
		clearErrorFor('content');
	};

	const handleDetectLanguage = () => {
		setSyntaxLanguage(detectPasteLanguage(content));
		setLanguagePinned(false);
	};

	const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (submitting || !submissionLock.current.tryAcquire()) return;
		setFormError(null);
		try {
			const draft = {
				title,
				content,
				contentType,
				syntaxLanguage:
					contentType === 'markdown'
						? ('markdown' as PasteLanguageId)
						: contentType === 'plain'
							? ('plaintext' as PasteLanguageId)
							: syntaxLanguage,
				visibility,
				expiration,
				customExpiresAt,
			};
			const nextIssues = validatePasteDraft(draft, accountType);
			setIssues(nextIssues);
			if (nextIssues.length > 0) return;

			const resolvedExpiry =
				expiration === 'custom' ? resolvePasteExpiresAt('custom', customExpiresAt) : null;
			if (resolvedExpiry === undefined) return;

			setSubmitting(true);
			const result = await createPaste({
				title: title.trim(),
				content,
				contentType,
				syntaxLanguage: draft.syntaxLanguage,
				visibility,
				expiration,
				...(expiration === 'custom' && resolvedExpiry !== null
					? { expiresAt: resolvedExpiry }
					: {}),
				...(password.length > 0 ? { password } : {}),
			});
			setCreated(result);
			setTitle('');
			setContent('');
			setPassword('');
			setIssues([]);
		} catch (error) {
			const normalized = normalizeApiError(error);
			if (
				normalized.code === API_ERROR_CODES.VALIDATION_FAILED &&
				normalized.issues &&
				normalized.issues.length > 0
			) {
				setIssues(normalized.issues);
			} else {
				setFormError({ code: normalized.code, params: normalized.params });
			}
		} finally {
			setSubmitting(false);
			submissionLock.current.release();
		}
	};

	const handleCreateAnother = () => {
		setCreated(null);
		setTitle('');
		setContent('');
		setContentType('plain');
		setSyntaxLanguage('plaintext');
		setFormat('plain');
		setLanguagePinned(false);
		setVisibility('unlisted');
		setExpiration('never');
		setCustomExpiresAt('');
		setPassword('');
		setIssues([]);
		setFormError(null);
	};

	return (
		<section
			id="pastebin"
			aria-labelledby="pastebin-title"
			className="scroll-mt-24"
		>
			<div className="grid gap-8 lg:grid-cols-12 lg:gap-8">
				<div className="lg:col-span-4">
					<p className={eyebrowClass}>{t('pastes.editor.eyebrow')}</p>
					<h2
						id="pastebin-title"
						className="mt-4 text-balance text-2xl font-semibold leading-[1.12] tracking-[-0.03em] text-ink sm:text-3xl"
					>
						{t('pastes.editor.title')}
					</h2>
					<p className="mt-4 max-w-[42ch] text-base leading-relaxed text-muted">
						{t('pastes.editor.body')}
					</p>
					<div className="mt-6 space-y-3">
						<p className="inline-flex items-center gap-2 rounded-pill border border-line bg-surface px-3.5 py-2 font-mono text-xs font-medium text-muted">
							<ClipboardPaste className="size-4" strokeWidth={1.75} aria-hidden="true" />
							{t('pastes.editor.limitLabel', {
								limit: formatNumber(limitBytes, locale),
								accountType: t(`pastes.account.${accountType}`),
							})}
						</p>
						{!isMember ? (
							<p className="max-w-[42ch] text-xs leading-relaxed text-muted">
								{t('pastes.editor.guestCookieNote')}
							</p>
						) : null}
					</div>
					<Link
						to="/pastes"
						className="mt-6 inline-flex min-h-10 items-center justify-center gap-2 rounded-pill border border-line bg-surface/70 px-4 py-1.5 text-sm font-medium text-ink underline-offset-4 backdrop-blur-md transition-colors hover:border-line-strong hover:bg-surface-2 hover:underline"
					>
						<LinkIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
						{t('pastes.editor.manageLink')}
					</Link>
				</div>

				<article className="tp-sheen relative overflow-hidden rounded-panel border border-line bg-surface p-6 pt-8 shadow-[var(--shadow-sheet)] sm:p-8 lg:col-span-8">
					{created ? (
						<PasteResult
							paste={created}
							onCreateAnother={handleCreateAnother}
							onSwitchCreation={onSwitchCreation}
						/>
					) : (
					<form
						noValidate
						aria-label={t('pastes.editor.formLabel')}
						aria-busy={submitting}
						onSubmit={(event) => void handleSubmit(event)}
						className="space-y-5"
					>
						{formErrorText ? <FormBanner tone="error">{formErrorText}</FormBanner> : null}

						<div>
							<label htmlFor={titleId} className={labelClass}>
								{t('pastes.editor.titleLabel')}
							</label>
							<input
								id={titleId}
								name="title"
								type="text"
								autoComplete="off"
								value={title}
								placeholder={t('pastes.editor.titlePlaceholder')}
								onChange={(event) => {
									setTitle((event.target as unknown as { value: string }).value);
									clearErrorFor('title');
								}}
								disabled={submitting}
								maxLength={PASTE_LIMITS.titleMaxLength}
								aria-invalid={titleError ? true : undefined}
								className={`mt-2 ${inputClass}`}
							/>
							{titleError ? (
								<p role="alert" className="mt-1.5 text-sm font-medium text-danger">
									{titleError}
								</p>
							) : (
								<p className={hintClass}>{t('pastes.editor.titleHint')}</p>
							)}
						</div>

						<div>
							<label htmlFor={contentId} className={labelClass}>
								{t('pastes.editor.contentLabel')}
							</label>
							<textarea
								id={contentId}
								name="content"
								rows={12}
								value={content}
								placeholder={t('pastes.editor.contentPlaceholder')}
								onChange={(event) =>
									handleContentChange((event.target as unknown as { value: string }).value)
								}
								disabled={submitting}
								spellCheck={contentType !== 'code'}
								aria-invalid={contentError ? true : undefined}
								className={`mt-2 resize-y font-mono text-sm leading-relaxed ${inputClass}`}
							/>
							<div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
								{contentError ? (
									<p role="alert" className="text-sm font-medium text-danger">
										{contentError}
									</p>
								) : (
									<p className={hintClass}>{t('pastes.editor.contentHint')}</p>
								)}
								<p
									className={`font-mono text-xs font-semibold ${
										overLimit ? 'text-danger' : 'text-muted'
									}`}
									aria-live="polite"
								>
									{overLimit
										? t('pastes.editor.byteCountOver', {
												used: formatNumber(byteLength, locale),
												limit: formatNumber(limitBytes, locale),
											})
										: t('pastes.editor.byteCount', {
												used: formatNumber(byteLength, locale),
												limit: formatNumber(limitBytes, locale),
											})}
								</p>
							</div>
						</div>

						<div className="grid gap-5 sm:grid-cols-2">
							<div>
								<label htmlFor={typeId} className={labelClass}>
									{t('pastes.editor.contentTypeLabel')}
								</label>
								<select
									id={typeId}
									name="contentType"
									value={format}
									onChange={(event) =>
										handleFormatChange(
											(event.target as unknown as { value: TextSharingFormat }).value,
										)
									}
									disabled={submitting}
									className={`mt-2 ${inputClass}`}
								>
									{TEXT_SHARING_FORMATS.map((entry) => (
										<option key={entry} value={entry}>
											{t(`pastes.formats.${entry}`)}
										</option>
									))}
								</select>
								<p className={hintClass}>{t('pastes.editor.contentTypeHint')}</p>
							</div>

							{format === 'code' ? (
								<div>
									<label htmlFor={languageId} className={labelClass}>
										{t('pastes.editor.languageLabel')}
									</label>
									<div className="mt-2 flex gap-2">
										<select
											id={languageId}
											name="syntaxLanguage"
											value={syntaxLanguage}
											onChange={(event) => {
												setSyntaxLanguage(
													(event.target as unknown as { value: PasteLanguageId }).value,
												);
												setLanguagePinned(true);
											}}
											disabled={submitting}
											className={inputClass}
										>
											{PASTE_LANGUAGE_IDS.map((language) => (
												<option key={language} value={language}>
													{t(`pastes.languages.${language}`)}
												</option>
											))}
										</select>
										<button
											type="button"
											onClick={handleDetectLanguage}
											disabled={submitting || content.trim().length === 0}
											className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-control border border-line bg-paper px-3 py-2 text-xs font-semibold text-ink hover:bg-surface-2 disabled:opacity-60"
										>
											<WandSparkles className="size-3.5" strokeWidth={2} aria-hidden="true" />
											{t('pastes.editor.detectLanguage')}
										</button>
									</div>
									<p className={hintClass}>{t('pastes.editor.languageHint')}</p>
								</div>
							) : (
								<div className="flex items-end">
									<p className="border-l-2 border-accent pl-3 text-xs leading-relaxed text-muted">
										{t('pastes.editor.languageHint')}
									</p>
								</div>
							)}
						</div>

						<div className="grid gap-5 sm:grid-cols-2">
							<div>
								<label htmlFor={visibilityId} className={labelClass}>
									{t('pastes.editor.visibilityLabel')}
								</label>
								<select
									id={visibilityId}
									name="visibility"
									value={visibility}
									onChange={(event) => {
										setVisibility(
											(event.target as unknown as { value: PasteVisibility }).value,
										);
										clearErrorFor('visibility');
									}}
									disabled={submitting}
									className={`mt-2 ${inputClass}`}
								>
									{visibilityOptions.map((option) => (
										<option key={option} value={option}>
											{t(`pastes.visibility.${option}`)}
										</option>
									))}
								</select>
								{visibilityError ? (
									<p role="alert" className="mt-1.5 text-sm font-medium text-danger">
										{visibilityError}
									</p>
								) : (
									<p className={hintClass}>
										{isMember
											? t('pastes.editor.visibilityHint')
											: t('pastes.editor.guestVisibilityNote')}
									</p>
								)}
								{!isMember ? (
									<p className="mt-1.5 text-xs leading-relaxed text-muted">
										{t('pastes.editor.guestLoginNote')}{' '}
										<Link
											to="/login"
											className="font-semibold text-brand underline underline-offset-4"
										>
											{t('pastes.editor.loginLink')}
										</Link>
									</p>
								) : null}
							</div>

							<div>
								<label htmlFor={expirationId} className={labelClass}>
									{t('pastes.editor.expirationLabel')}
								</label>
								<select
									id={expirationId}
									name="expiration"
									value={expiration}
									onChange={(event) => {
										setExpiration(
											(event.target as unknown as { value: PasteExpirationOption }).value,
										);
										clearErrorFor('expiresAt');
									}}
									disabled={submitting}
									className={`mt-2 ${inputClass}`}
								>
									{PASTE_EXPIRATION_OPTIONS.map((option) => (
										<option key={option} value={option}>
											{t(`pastes.expirationOptions.${option}`)}
										</option>
									))}
								</select>
								{expiration === 'custom' ? (
									<div className="mt-2">
										<label htmlFor={customExpirationId} className="text-xs font-semibold text-ink">
											{t('pastes.editor.customExpirationLabel')}
										</label>
										<input
											id={customExpirationId}
											name="expiresAt"
											type="datetime-local"
											value={customExpiresAt}
											onChange={(event) => {
												setCustomExpiresAt(
													(event.target as unknown as { value: string }).value,
												);
												clearErrorFor('expiresAt');
											}}
											disabled={submitting}
											className={`mt-1 ${inputClass}`}
										/>
									</div>
								) : null}
								{expirationError ? (
									<p role="alert" className="mt-1.5 text-sm font-medium text-danger">
										{expirationError}
									</p>
								) : (
									<p className={hintClass}>{t('pastes.editor.expirationHint')}</p>
								)}
							</div>
						</div>

						<div>
							<label htmlFor="paste-password" className="block text-sm font-semibold text-ink">
								{t('pastes.editor.passwordLabel')}
							</label>
							<input
								id="paste-password"
								name="password"
								type="password"
								autoComplete="new-password"
								value={password}
								onChange={(event) => {
									setPassword((event.target as unknown as { value: string }).value);
									clearErrorFor('password');
								}}
								disabled={submitting}
								minLength={PASSWORD_MIN_LENGTH}
								maxLength={PASSWORD_MAX_LENGTH}
								aria-invalid={passwordError ? true : undefined}
								className={`mt-2 ${inputClass}`}
							/>
							{passwordError ? (
								<p role="alert" className="mt-1.5 text-sm font-medium text-danger">
									{passwordError}
								</p>
							) : (
								<p className={hintClass}>{t('pastes.editor.passwordHint')}</p>
							)}
						</div>

						<div className="flex flex-wrap items-center gap-3">
							<button
								type="submit"
								disabled={submitting}
								className={buttonClass('primary', 'lg', 'w-full sm:w-auto')}
							>
								{submitting ? (
									<Save className="mr-2 size-5 motion-safe:animate-pulse" strokeWidth={1.75} aria-hidden="true" />
								) : visibility === 'private' ? (
									<Lock className="mr-2 size-5" strokeWidth={1.75} aria-hidden="true" />
								) : (
									<Save className="mr-2 size-5" strokeWidth={1.75} aria-hidden="true" />
								)}
								{submitting ? t('pastes.editor.submitting') : t('pastes.editor.submit')}
							</button>
							<p className="text-xs leading-relaxed text-muted">
								{t(`pastes.editor.accountNote.${accountType}`)}
							</p>
						</div>
					</form>
					)}
				</article>
			</div>
		</section>
	);
}
