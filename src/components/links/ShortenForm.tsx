import { Link2 } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { translateApiError, translateValidationIssue } from '../../i18n/apiErrors';
import { formatDateTime } from '../../i18n/format';
import { createLink, normalizeApiError } from '../../lib/api';
import { issuesToFieldMap } from '../../lib/authForm';
import { validateCreateLinkForm } from '../../lib/linkForm';
import { createSubmissionLock } from '../../lib/submission';
import type { CreationMode } from '../../lib/creation';
import { useLinkQuota } from '../../lib/useLinkQuota';
import { buttonClass, eyebrowClass } from '../../lib/ui';
import { API_ERROR_CODES, type ApiErrorParams, type ValidationIssue } from '../../shared/api';
import type { ShortLinkData } from '../../shared/links';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../../shared/password';
import { FormBanner } from '../auth/FormBanner';
import { Field, Input } from '../ui/Field';
import { QuotaIndicator } from './QuotaIndicator';
import { ShortenResult } from './ShortenResult';

interface ShortenFormProps {
	onSwitchCreation?: (mode: CreationMode) => void;
}

export function ShortenForm({ onSwitchCreation }: ShortenFormProps = {}) {
	const { t, i18n } = useTranslation();
	const locale = i18n.resolvedLanguage ?? i18n.language;
	const { state: quotaState, reload: reloadQuota } = useLinkQuota();

	const [url, setUrl] = useState('');
	const [alias, setAlias] = useState('');
	const [password, setPassword] = useState('');
	const [issues, setIssues] = useState<ValidationIssue[]>([]);
	const [formError, setFormError] = useState<{ code: string; params?: ApiErrorParams } | null>(null);
	const [submitting, setSubmitting] = useState(false);
	const [created, setCreated] = useState<ShortLinkData | null>(null);
	const submissionLock = useRef(createSubmissionLock());

	const fieldErrors = issuesToFieldMap(issues);
	const errorFor = (path: string): string | undefined => {
		const issue = fieldErrors[path];
		return issue ? translateValidationIssue(t, issue) : undefined;
	};
	const urlError = errorFor('url');
	const aliasError = errorFor('alias');
	const passwordError = errorFor('password');

	const formErrorText = formError
		? translateApiError(t, formError.code, {
				...formError.params,
				...(typeof formError.params?.resetAt === 'string'
					? {
							resetAt: formatDateTime(formError.params.resetAt, locale, {
								dateStyle: 'medium',
								timeStyle: 'short',
							}),
						}
					: {}),
			})
		: issues.length > 0 && !urlError && !aliasError && !passwordError
			? translateApiError(t, API_ERROR_CODES.VALIDATION_FAILED)
			: null;

	const clearErrorFor = (path: string) => {
		setIssues((current) => current.filter((issue) => issue.path !== path));
		setFormError(null);
	};

	const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (submitting || !submissionLock.current.tryAcquire()) return;
		setFormError(null);
		try {
			const nextIssues = validateCreateLinkForm({ url, alias });
			if (password.length > 0 && password.length < PASSWORD_MIN_LENGTH) {
				nextIssues.push({
					path: 'password',
					code: 'TOO_SHORT',
					params: { min: PASSWORD_MIN_LENGTH },
				});
			}
			setIssues(nextIssues);
			if (nextIssues.length > 0) return;

			setSubmitting(true);
			const trimmedAlias = alias.trim();
			const result = await createLink({
				url: url.trim(),
				...(trimmedAlias.length > 0 ? { alias: trimmedAlias } : {}),
				...(password.length > 0 ? { password } : {}),
			});
			setCreated(result);
			setUrl('');
			setAlias('');
			setPassword('');
			setIssues([]);
			reloadQuota();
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
			if (normalized.code === API_ERROR_CODES.DAILY_QUOTA_EXCEEDED) {
				reloadQuota();
			}
		} finally {
			setSubmitting(false);
			submissionLock.current.release();
		}
	};

	const handleCreateAnother = () => {
		setCreated(null);
		setUrl('');
		setAlias('');
		setPassword('');
		setIssues([]);
		setFormError(null);
	};

	return (
		<section id="shortener" aria-labelledby="shortener-title" className="scroll-mt-24">
			<div className="grid gap-8 lg:grid-cols-12 lg:gap-8">
				<div className="lg:col-span-4">
					<p className={eyebrowClass}>{t('links.shortener.eyebrow')}</p>
					<h2
						id="shortener-title"
						className="mt-4 text-balance text-2xl font-semibold leading-[1.12] tracking-[-0.03em] text-ink sm:text-3xl"
					>
						{t('links.shortener.title')}
					</h2>
					<p className="mt-4 max-w-[42ch] text-base leading-relaxed text-muted">
						{t('links.shortener.body')}
					</p>
					{/*
						The quota widget resolves from a one-line spinner into a card.
						Reserving the card's height keeps the form below it from moving
						when the request settles.
					*/}
					<div className="mt-6 min-h-[4.5rem]">
						<QuotaIndicator state={quotaState} onRetry={reloadQuota} />
					</div>
				</div>

				<article className="tp-sheen relative overflow-hidden rounded-panel border border-line bg-surface p-6 pt-8 shadow-[var(--shadow-sheet)] sm:p-8 lg:col-span-8">
					{created ? (
						<ShortenResult
							link={created}
							onCreateAnother={handleCreateAnother}
							onSwitchCreation={onSwitchCreation}
						/>
					) : (
						<form
							noValidate
							aria-label={t('links.shortener.formLabel')}
							aria-busy={submitting}
							onSubmit={(event) => void handleSubmit(event)}
							className="grid gap-5 sm:grid-cols-2"
						>
							{formErrorText ? (
								<div className="sm:col-span-2">
									<FormBanner tone="error">{formErrorText}</FormBanner>
								</div>
							) : null}

							<Field
								className="sm:col-span-2"
								label={t('links.shortener.destinationLabel')}
								htmlFor="shorten-url"
								hint={urlError ? undefined : t('links.shortener.destinationHint')}
								error={urlError}
							>
								<Input
									id="shorten-url"
									name="url"
									type="url"
									inputMode="url"
									autoComplete="url"
									placeholder={t('links.shortener.destinationPlaceholder')}
									value={url}
									onChange={(event) => {
										setUrl((event.target as unknown as { value: string }).value);
										clearErrorFor('url');
									}}
									disabled={submitting}
									maxLength={2048}
									aria-invalid={urlError ? true : undefined}
									aria-describedby={urlError ? 'shorten-url-error' : 'shorten-url-hint'}
								/>
							</Field>

							<Field
								label={t('links.shortener.aliasLabel')}
								htmlFor="shorten-alias"
								hint={aliasError ? undefined : t('links.shortener.aliasHint')}
								error={aliasError}
							>
								<Input
									id="shorten-alias"
									name="alias"
									type="text"
									autoComplete="off"
									autoCapitalize="none"
									spellCheck={false}
									placeholder={t('links.shortener.aliasPlaceholder')}
									value={alias}
									onChange={(event) => {
										setAlias((event.target as unknown as { value: string }).value);
										clearErrorFor('alias');
									}}
									disabled={submitting}
									maxLength={32}
									aria-invalid={aliasError ? true : undefined}
									aria-describedby={aliasError ? 'shorten-alias-error' : 'shorten-alias-hint'}
									className="font-mono"
								/>
							</Field>

							<Field
								label={t('links.shortener.passwordLabel')}
								htmlFor="shorten-password"
								hint={passwordError ? undefined : t('links.shortener.passwordHint')}
								error={passwordError}
							>
								<Input
									id="shorten-password"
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
									aria-describedby={
										passwordError ? 'shorten-password-error' : 'shorten-password-hint'
									}
								/>
							</Field>

							<button
								type="submit"
								disabled={submitting}
								className={buttonClass('primary', 'lg', 'w-full sm:col-span-2 sm:w-auto')}
							>
								<Link2 className="size-5" strokeWidth={1.75} aria-hidden="true" />
								{submitting ? t('links.shortener.submitting') : t('links.shortener.submit')}
							</button>
						</form>
					)}
				</article>
			</div>
		</section>
	);
}
