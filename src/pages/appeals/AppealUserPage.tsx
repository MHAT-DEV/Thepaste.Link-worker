import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { FormBanner } from '../../components/auth/FormBanner';
import { primaryActionClass } from '../../components/auth/AuthLayout';
import { AppealShell } from '../../components/appeals/AppealShell';
import { translateApiError, translateValidationIssue } from '../../i18n/apiErrors';
import { normalizeApiError, submitUserAppeal } from '../../lib/api';
import { fieldClass, secondaryButtonClass } from '../../lib/ui';
import {
	SERVICE_USER_APPEAL_CATEGORIES,
	type AppealSubmissionResult,
} from '../../shared/appeals';

export function AppealUserPage() {
	const { t } = useTranslation();
	const [category, setCategory] = useState<string>(SERVICE_USER_APPEAL_CATEGORIES[0]);
	const [subject, setSubject] = useState('');
	const [explanation, setExplanation] = useState('');
	const [contactEmail, setContactEmail] = useState('');
	const [evidence, setEvidence] = useState('');
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [result, setResult] = useState<AppealSubmissionResult | null>(null);

	const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (busy) return;
		setError(null);
		setBusy(true);
		try {
			const created = await submitUserAppeal({
				category,
				explanation: explanation.trim(),
				...(subject.trim() ? { subject: subject.trim() } : {}),
				...(contactEmail.trim() ? { contactEmail: contactEmail.trim() } : {}),
				evidenceReferences: evidence
					.split(/\r?\n/)
					.map((line) => line.trim())
					.filter((line) => line.length > 0),
			});
			setResult(created);
		} catch (caught) {
			const normalized = normalizeApiError(caught);
			const issue = normalized.issues?.[0];
			setError(issue ? translateValidationIssue(t, issue) : translateApiError(t, normalized.code, normalized.params));
		} finally {
			setBusy(false);
		}
	};

	return (
		<AppealShell title={t('appeals.user.title')} body={t('appeals.user.body')}>
			{result ? (
				<div role="status" className="space-y-4">
					<FormBanner tone="success">{t('appeals.submitted')}</FormBanner>
					<p className="text-sm text-muted">{t('appeals.referenceLabel')}</p>
					<p className="break-all rounded-card border border-line bg-paper p-3 font-mono text-lg font-bold text-ink">
						{result.reference}
					</p>
					<p className="text-sm leading-relaxed text-muted">{t('appeals.keepReference')}</p>
					<div className="flex flex-wrap gap-3">
						<Link to="/appeal/status" className={primaryActionClass}>
							{t('appeals.checkStatus')}
						</Link>
						<button type="button" onClick={() => setResult(null)} className={secondaryButtonClass}>
							{t('appeals.anotherAppeal')}
						</button>
					</div>
				</div>
			) : (
				<form noValidate onSubmit={(event) => void handleSubmit(event)} className="space-y-5">
					{error ? <FormBanner tone="error">{error}</FormBanner> : null}
					<div>
						<label htmlFor="appeal-user-category" className="block text-sm font-semibold text-ink">
							{t('appeals.fields.category')}
						</label>
						<select
							id="appeal-user-category"
							value={category}
							onChange={(event) =>
								setCategory((event.target as unknown as { value: string }).value)
							}
							className={`mt-2 ${fieldClass}`}
						>
							{SERVICE_USER_APPEAL_CATEGORIES.map((value) => (
								<option key={value} value={value}>
									{t(`appeals.categories.${value}`)}
								</option>
							))}
						</select>
					</div>
					<div>
						<label htmlFor="appeal-user-subject" className="block text-sm font-semibold text-ink">
							{t('appeals.fields.subject')}
						</label>
						<input
							id="appeal-user-subject"
							value={subject}
							maxLength={512}
							onChange={(event) =>
								setSubject((event.target as unknown as { value: string }).value)
							}
							className={`mt-2 ${fieldClass}`}
						/>
					</div>
					<div>
						<label htmlFor="appeal-user-explanation" className="block text-sm font-semibold text-ink">
							{t('appeals.fields.explanation')}
						</label>
						<textarea
							id="appeal-user-explanation"
							required
							value={explanation}
							maxLength={4000}
							rows={6}
							onChange={(event) =>
								setExplanation((event.target as unknown as { value: string }).value)
							}
							className={`mt-2 ${fieldClass}`}
						/>
					</div>
					<div>
						<label htmlFor="appeal-user-email" className="block text-sm font-semibold text-ink">
							{t('appeals.fields.contactEmail')}
						</label>
						<input
							id="appeal-user-email"
							type="email"
							value={contactEmail}
							maxLength={320}
							onChange={(event) =>
								setContactEmail((event.target as unknown as { value: string }).value)
							}
							className={`mt-2 ${fieldClass}`}
						/>
					</div>
					<div>
						<label htmlFor="appeal-user-evidence" className="block text-sm font-semibold text-ink">
							{t('appeals.fields.evidence')}
						</label>
						<textarea
							id="appeal-user-evidence"
							value={evidence}
							rows={4}
							onChange={(event) =>
								setEvidence((event.target as unknown as { value: string }).value)
							}
							className={`mt-2 ${fieldClass}`}
						/>
						<p className="mt-1.5 text-xs leading-relaxed text-muted">{t('appeals.fields.evidenceHint')}</p>
					</div>
					<button type="submit" disabled={busy} className={primaryActionClass}>
						{busy ? t('appeals.submitting') : t('appeals.user.submit')}
					</button>
				</form>
			)}
		</AppealShell>
	);
}
