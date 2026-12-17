import { useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { translateApiError, translateValidationIssue } from '../../i18n/apiErrors';
import { createFeedback, normalizeApiError, updateFeedback } from '../../lib/api';
import { createSubmissionLock } from '../../lib/submission';
import { fieldClass, panelClass, secondaryButtonClass } from '../../lib/ui';
import { API_ERROR_CODES, type ApiErrorParams, type ValidationIssue } from '../../shared/api';
import {
	FEEDBACK_CATEGORIES,
	FEEDBACK_LIMITS,
	type CreateFeedbackInput,
	type FeedbackCategory,
	type FeedbackDetail,
	type FeedbackSubmissionResult,
	type FeedbackVisibility,
} from '../../shared/feedback';
import { FormBanner } from '../auth/FormBanner';
import { primaryActionClass } from '../auth/AuthLayout';

interface FeedbackFormProps {
	mode?: 'create' | 'edit';
	reference?: string;
	initial?: Partial<CreateFeedbackInput>;
	onSaved?: (result: { detail?: FeedbackDetail; reference?: string }) => void;
	onCancel?: () => void;
}

const labelClass = 'block text-sm font-semibold text-ink';
const hintClass = 'mt-1.5 text-xs leading-relaxed text-muted';
const textareaClass = `${fieldClass} mt-2 min-h-28 resize-y`;

export function FeedbackForm({
	mode = 'create',
	reference,
	initial,
	onSaved,
	onCancel,
}: FeedbackFormProps) {
	const { t } = useTranslation();
	const titleId = useId();
	const categoryId = useId();
	const descriptionId = useId();
	const reproductionId = useId();
	const expectedId = useId();
	const actualId = useId();
	const browserId = useId();
	const osId = useId();
	const deviceId = useId();
	const evidenceId = useId();
	const contactId = useId();
	const visibilityId = useId();

	const [title, setTitle] = useState(initial?.title ?? '');
	const [category, setCategory] = useState<FeedbackCategory>(initial?.category ?? 'BUG_REPORT');
	const [description, setDescription] = useState(initial?.description ?? '');
	const [reproductionSteps, setReproductionSteps] = useState(initial?.reproductionSteps ?? '');
	const [expectedBehavior, setExpectedBehavior] = useState(initial?.expectedBehavior ?? '');
	const [actualBehavior, setActualBehavior] = useState(initial?.actualBehavior ?? '');
	const [browserInfo, setBrowserInfo] = useState(initial?.browserInfo ?? '');
	const [osInfo, setOsInfo] = useState(initial?.osInfo ?? '');
	const [deviceInfo, setDeviceInfo] = useState(initial?.deviceInfo ?? '');
	const [evidenceText, setEvidenceText] = useState((initial?.evidenceUrls ?? []).join('\n'));
	const [contactEmail, setContactEmail] = useState(initial?.contactEmail ?? '');
	const [visibility, setVisibility] = useState<FeedbackVisibility>(initial?.visibility ?? 'private');
	const [issues, setIssues] = useState<ValidationIssue[]>([]);
	const [error, setError] = useState<{ code: string; params?: ApiErrorParams } | null>(null);
	const [submitting, setSubmitting] = useState(false);
	const [submitted, setSubmitted] = useState<FeedbackSubmissionResult | null>(null);
	const lock = useRef(createSubmissionLock());

	const showBugFields = category === 'BUG_REPORT';
	const showOutcome = showBugFields || category === 'FEATURE_REQUEST' || category === 'SERVICE_REQUEST';
	const errorText = error
		? translateApiError(t, error.code, error.params)
		: issues[0]
			? translateValidationIssue(t, issues[0])
			: issues.length > 0
				? translateApiError(t, API_ERROR_CODES.VALIDATION_FAILED)
				: null;

	const reset = () => {
		setTitle('');
		setCategory('BUG_REPORT');
		setDescription('');
		setReproductionSteps('');
		setExpectedBehavior('');
		setActualBehavior('');
		setBrowserInfo('');
		setOsInfo('');
		setDeviceInfo('');
		setEvidenceText('');
		setContactEmail('');
		setVisibility('private');
		setIssues([]);
		setError(null);
	};

	const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (submitting || !lock.current.tryAcquire()) return;
		setError(null);
		setIssues([]);
		try {
			const evidenceUrls = evidenceText
				.split(/\r?\n/)
				.map((line) => line.trim())
				.filter((line) => line.length > 0);
			const payload: CreateFeedbackInput = {
				title: title.trim(),
				category,
				description: description.trim(),
				reproductionSteps: showBugFields ? reproductionSteps.trim() : '',
				expectedBehavior: showOutcome ? expectedBehavior.trim() : '',
				actualBehavior: showBugFields ? actualBehavior.trim() : '',
				browserInfo: showBugFields ? browserInfo.trim() : '',
				osInfo: showBugFields ? osInfo.trim() : '',
				deviceInfo: showBugFields ? deviceInfo.trim() : '',
				evidenceUrls,
				contactEmail: contactEmail.trim() || null,
				visibility,
			};
			setSubmitting(true);
			if (mode === 'edit' && reference) {
				const detail = await updateFeedback(reference, payload);
				onSaved?.({ detail, reference: detail.reference });
			} else {
				const result = await createFeedback(payload);
				if (onSaved) onSaved({ reference: result.reference });
				else setSubmitted(result);
			}
		} catch (caught) {
			const normalized = normalizeApiError(caught);
			if (
				normalized.code === API_ERROR_CODES.VALIDATION_FAILED &&
				normalized.issues &&
				normalized.issues.length > 0
			) {
				setIssues(normalized.issues);
			} else {
				setError({ code: normalized.code, params: normalized.params });
			}
		} finally {
			setSubmitting(false);
			lock.current.release();
		}
	};

	if (submitted) {
		return (
			<div className={panelClass} data-feedback-view="success">
				<FormBanner tone="success">
					<p className="font-semibold">{t('feedback.form.successTitle')}</p>
					<p className="mt-1">{t('feedback.form.successBody')}</p>
					<p className="mt-2 font-mono text-sm font-semibold">
						{t('feedback.form.successReference', { reference: submitted.reference })}
					</p>
					{submitted.visibility === 'private' ? (
						<p className="mt-2 text-xs">{t('feedback.form.successPrivateNote')}</p>
					) : null}
				</FormBanner>
				<div className="mt-4 flex flex-wrap gap-2.5">
					<Link
						to={`/feedback/${submitted.reference}`}
						className={primaryActionClass}
					>
						{t('feedback.form.viewSubmission')}
					</Link>
					<button
						type="button"
						onClick={() => {
							setSubmitted(null);
							reset();
						}}
						className={secondaryButtonClass}
					>
						{t('feedback.form.createAnother')}
					</button>
					<Link to="/feedback/mine" className={secondaryButtonClass}>
						{t('feedback.actions.myFeedback')}
					</Link>
				</div>
			</div>
		);
	}

	return (
		<form
			noValidate
			aria-label={mode === 'edit' ? t('feedback.form.editTitle') : t('feedback.form.title')}
			aria-busy={submitting}
			onSubmit={(event) => void handleSubmit(event)}
			className={`${panelClass} space-y-5`}
		>
			<div>
				<h2 className="text-xl font-bold text-ink">
					{mode === 'edit' ? t('feedback.form.editTitle') : t('feedback.form.title')}
				</h2>
				{mode === 'edit' ? <p className={hintClass}>{t('feedback.form.editNote')}</p> : null}
			</div>

			<div className="rounded-card border border-line bg-paper p-3" role="note">
				<p className="text-sm font-bold text-ink">{t('feedback.form.sensitiveTitle')}</p>
				<p className="mt-1 text-xs leading-relaxed text-muted">{t('feedback.form.sensitiveBody')}</p>
			</div>

			{errorText ? <FormBanner tone="error">{errorText}</FormBanner> : null}

			<div>
				<label htmlFor={titleId} className={labelClass}>
					{t('feedback.form.titleLabel')}
				</label>
				<input
					id={titleId}
					type="text"
					value={title}
					onChange={(event) => setTitle(targetValue(event))}
					disabled={submitting}
					minLength={FEEDBACK_LIMITS.titleMinLength}
					maxLength={FEEDBACK_LIMITS.titleMaxLength}
					placeholder={t('feedback.form.titlePlaceholder')}
					className={`mt-2 ${fieldClass}`}
					required
				/>
			</div>

			<div className="grid gap-5 sm:grid-cols-2">
				<div>
					<label htmlFor={categoryId} className={labelClass}>
						{t('feedback.form.categoryLabel')}
					</label>
					<select
						id={categoryId}
						value={category}
						onChange={(event) =>
							setCategory((event.target as unknown as { value: FeedbackCategory }).value)
						}
						disabled={submitting}
						className={`mt-2 ${fieldClass}`}
					>
						{FEEDBACK_CATEGORIES.map((entry) => (
							<option key={entry} value={entry}>
								{t(`feedback.categories.${entry}`)}
							</option>
						))}
					</select>
					<p className={hintClass}>{t(`feedback.categoryDescriptions.${category}`)}</p>
				</div>
				<div>
					<label htmlFor={visibilityId} className={labelClass}>
						{t('feedback.form.visibilityLabel')}
					</label>
					<select
						id={visibilityId}
						value={visibility}
						onChange={(event) =>
							setVisibility((event.target as unknown as { value: FeedbackVisibility }).value)
						}
						disabled={submitting}
						className={`mt-2 ${fieldClass}`}
					>
						<option value="public">{t('feedback.form.visibilityPublic')}</option>
						<option value="private">{t('feedback.form.visibilityPrivate')}</option>
					</select>
					<p className={hintClass}>
						{visibility === 'public'
							? t('feedback.form.visibilityPublicHint')
							: t('feedback.form.visibilityPrivateHint')}
					</p>
				</div>
			</div>

			<div>
				<label htmlFor={descriptionId} className={labelClass}>
					{t('feedback.form.descriptionLabel')}
				</label>
				<textarea
					id={descriptionId}
					value={description}
					onChange={(event) => setDescription(targetValue(event))}
					disabled={submitting}
					minLength={FEEDBACK_LIMITS.descriptionMinLength}
					maxLength={FEEDBACK_LIMITS.descriptionMaxLength}
					placeholder={t('feedback.form.descriptionPlaceholder')}
					className={textareaClass}
					required
				/>
				<p className={hintClass}>{t('feedback.form.descriptionHint')}</p>
			</div>

			{showBugFields ? (
				<fieldset className="space-y-5 rounded-card border border-line bg-paper p-4">
					<legend className="px-1 text-sm font-bold text-ink">
						{t('feedback.categories.BUG_REPORT')}
					</legend>
					<div>
						<label htmlFor={reproductionId} className={labelClass}>
							{t('feedback.form.reproductionLabel')}
						</label>
						<textarea
							id={reproductionId}
							value={reproductionSteps}
							onChange={(event) => setReproductionSteps(targetValue(event))}
							disabled={submitting}
							maxLength={FEEDBACK_LIMITS.reproductionStepsMaxLength}
							placeholder={t('feedback.form.reproductionPlaceholder')}
							className={textareaClass}
						/>
					</div>
					<div>
						<label htmlFor={expectedId} className={labelClass}>
							{t('feedback.form.expectedLabel')}
						</label>
						<textarea
							id={expectedId}
							value={expectedBehavior}
							onChange={(event) => setExpectedBehavior(targetValue(event))}
							disabled={submitting}
							maxLength={FEEDBACK_LIMITS.expectedBehaviorMaxLength}
							placeholder={t('feedback.form.expectedPlaceholder')}
							className={textareaClass}
						/>
					</div>
					<div>
						<label htmlFor={actualId} className={labelClass}>
							{t('feedback.form.actualLabel')}
						</label>
						<textarea
							id={actualId}
							value={actualBehavior}
							onChange={(event) => setActualBehavior(targetValue(event))}
							disabled={submitting}
							maxLength={FEEDBACK_LIMITS.actualBehaviorMaxLength}
							placeholder={t('feedback.form.actualPlaceholder')}
							className={textareaClass}
						/>
					</div>
					<p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">
						{t('feedback.form.technicalLegend')}
					</p>
					<div className="grid gap-4 sm:grid-cols-3">
						<div>
							<label htmlFor={browserId} className={labelClass}>
								{t('feedback.form.browserLabel')}
							</label>
							<input
								id={browserId}
								type="text"
								value={browserInfo}
								onChange={(event) => setBrowserInfo(targetValue(event))}
								disabled={submitting}
								maxLength={FEEDBACK_LIMITS.technicalInfoMaxLength}
								placeholder={t('feedback.form.browserPlaceholder')}
								className={`mt-2 ${fieldClass}`}
							/>
						</div>
						<div>
							<label htmlFor={osId} className={labelClass}>
								{t('feedback.form.osLabel')}
							</label>
							<input
								id={osId}
								type="text"
								value={osInfo}
								onChange={(event) => setOsInfo(targetValue(event))}
								disabled={submitting}
								maxLength={FEEDBACK_LIMITS.technicalInfoMaxLength}
								placeholder={t('feedback.form.osPlaceholder')}
								className={`mt-2 ${fieldClass}`}
							/>
						</div>
						<div>
							<label htmlFor={deviceId} className={labelClass}>
								{t('feedback.form.deviceLabel')}
							</label>
							<input
								id={deviceId}
								type="text"
								value={deviceInfo}
								onChange={(event) => setDeviceInfo(targetValue(event))}
								disabled={submitting}
								maxLength={FEEDBACK_LIMITS.technicalInfoMaxLength}
								placeholder={t('feedback.form.devicePlaceholder')}
								className={`mt-2 ${fieldClass}`}
							/>
						</div>
					</div>
				</fieldset>
			) : null}

			{showOutcome && !showBugFields ? (
				<div>
					<label htmlFor={expectedId} className={labelClass}>
						{t('feedback.form.expectedLabel')}
					</label>
					<textarea
						id={expectedId}
						value={expectedBehavior}
						onChange={(event) => setExpectedBehavior(targetValue(event))}
						disabled={submitting}
						maxLength={FEEDBACK_LIMITS.expectedBehaviorMaxLength}
						placeholder={t('feedback.form.expectedPlaceholder')}
						className={textareaClass}
					/>
				</div>
			) : null}

			<div className="grid gap-5 sm:grid-cols-2">
				<div>
					<label htmlFor={evidenceId} className={labelClass}>
						{t('feedback.form.evidenceLabel')}
					</label>
					<textarea
						id={evidenceId}
						value={evidenceText}
						onChange={(event) => setEvidenceText(targetValue(event))}
						disabled={submitting}
						placeholder={t('feedback.form.evidencePlaceholder')}
						className={textareaClass}
					/>
					<p className={hintClass}>{t('feedback.form.evidenceHint')}</p>
				</div>
				<div>
					<label htmlFor={contactId} className={labelClass}>
						{t('feedback.form.contactLabel')}
					</label>
					<input
						id={contactId}
						type="email"
						value={contactEmail}
						onChange={(event) => setContactEmail(targetValue(event))}
						disabled={submitting}
						maxLength={FEEDBACK_LIMITS.contactEmailMaxLength}
						autoComplete="email"
						className={`mt-2 ${fieldClass}`}
					/>
					<p className={hintClass}>{t('feedback.form.contactHint')}</p>
				</div>
			</div>

			<div className="flex flex-wrap items-center gap-2.5">
				<button type="submit" disabled={submitting} className={primaryActionClass}>
					{submitting
						? t(mode === 'edit' ? 'feedback.form.saving' : 'feedback.form.submitting')
						: t(mode === 'edit' ? 'feedback.form.save' : 'feedback.form.submit')}
				</button>
				{mode === 'edit' && onCancel ? (
					<button type="button" onClick={onCancel} className={secondaryButtonClass}>
						{t('feedback.form.cancel')}
					</button>
				) : null}
			</div>
		</form>
	);
}

function targetValue(event: { target: unknown }): string {
	return (event.target as { value: string }).value;
}
