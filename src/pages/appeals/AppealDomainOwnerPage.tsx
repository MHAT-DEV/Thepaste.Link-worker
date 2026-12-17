import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { FormBanner } from '../../components/auth/FormBanner';
import { primaryActionClass } from '../../components/auth/AuthLayout';
import { AppealShell } from '../../components/appeals/AppealShell';
import { translateApiError, translateValidationIssue } from '../../i18n/apiErrors';
import {
	normalizeApiError,
	submitDomainAppeal,
	verifyDomainAppeal,
} from '../../lib/api';
import { fieldClass, secondaryButtonClass } from '../../lib/ui';
import type {
	AppealScope,
	AppealScopeType,
	AppealSubmissionResult,
	AppealVerificationResult,
} from '../../shared/appeals';

const SCOPE_TYPES: readonly AppealScopeType[] = [
	'GLOBAL',
	'COUNTRY',
	'POLICY_GROUP',
	'RESOURCE_ENFORCEMENT',
];

export function AppealDomainOwnerPage() {
	const { t } = useTranslation();
	const [domain, setDomain] = useState('');
	const [scopeType, setScopeType] = useState<AppealScopeType>('GLOBAL');
	const [scopeValue, setScopeValue] = useState('');
	const [explanation, setExplanation] = useState('');
	const [contactEmail, setContactEmail] = useState('');
	const [evidence, setEvidence] = useState('');
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [result, setResult] = useState<AppealSubmissionResult | null>(null);
	const [verification, setVerification] = useState<AppealVerificationResult | null>(null);
	const [verifyError, setVerifyError] = useState<string | null>(null);

	const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (busy) return;
		setError(null);
		setBusy(true);
		try {
			const scope: AppealScope =
				scopeType === 'GLOBAL'
					? { type: 'GLOBAL' }
					: { type: scopeType, value: scopeValue.trim() };
			const created = await submitDomainAppeal({
				domain: domain.trim(),
				scopes: [scope],
				explanation: explanation.trim(),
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

	const handleVerify = async () => {
		if (!result || busy) return;
		setBusy(true);
		setVerifyError(null);
		try {
			const verified = await verifyDomainAppeal(result.reference);
			setVerification(verified);
		} catch (caught) {
			setVerifyError(translateApiError(t, normalizeApiError(caught).code));
		} finally {
			setBusy(false);
		}
	};

	return (
		<AppealShell title={t('appeals.domainOwner.title')} body={t('appeals.domainOwner.body')}>
			{result ? (
				<div role="status" className="space-y-5">
					<FormBanner tone="success">{t('appeals.submitted')}</FormBanner>
					<p className="text-sm text-muted">{t('appeals.referenceLabel')}</p>
					<p className="break-all rounded-card border border-line bg-paper p-3 font-mono text-lg font-bold text-ink">
						{result.reference}
					</p>
					{result.verification ? (
						<div className="space-y-3 rounded-card border border-line bg-paper p-4">
							<h2 className="text-lg font-semibold text-ink">
								{t('appeals.domainOwner.verifyTitle')}
							</h2>
							<p className="text-sm leading-relaxed text-muted">
								{t('appeals.domainOwner.verifyBody')}
							</p>
							<dl className="grid gap-2 text-sm">
								<div>
									<dt className="font-semibold text-ink">{t('appeals.domainOwner.recordName')}</dt>
									<dd className="break-all font-mono text-ink">{result.verification.recordName}</dd>
								</div>
								<div>
									<dt className="font-semibold text-ink">{t('appeals.domainOwner.recordValue')}</dt>
									<dd className="break-all font-mono text-ink">{result.verification.recordValue}</dd>
								</div>
							</dl>
							{verifyError ? <FormBanner tone="error">{verifyError}</FormBanner> : null}
							{verification ? (
								<FormBanner tone={verification.verificationStatus === 'verified' ? 'success' : 'error'}>
									{t(
										verification.verificationStatus === 'verified'
											? 'appeals.domainOwner.verified'
											: 'appeals.domainOwner.notVerified',
									)}
								</FormBanner>
							) : null}
							<div className="flex flex-wrap gap-3">
								<button
									type="button"
									disabled={busy}
									onClick={() => void handleVerify()}
									className={primaryActionClass}
								>
									{busy ? t('appeals.submitting') : t('appeals.domainOwner.verifyAction')}
								</button>
								<Link to="/appeal/status" className={secondaryButtonClass}>
									{t('appeals.checkStatus')}
								</Link>
							</div>
						</div>
					) : null}
					<p className="text-sm leading-relaxed text-muted">{t('appeals.keepReference')}</p>
				</div>
			) : (
				<form noValidate onSubmit={(event) => void handleSubmit(event)} className="space-y-5">
					{error ? <FormBanner tone="error">{error}</FormBanner> : null}
					<div>
						<label htmlFor="appeal-domain-name" className="block text-sm font-semibold text-ink">
							{t('appeals.fields.domain')}
						</label>
						<input
							id="appeal-domain-name"
							required
							value={domain}
							maxLength={253}
							placeholder={t('appeals.fields.domainPlaceholder')}
							onChange={(event) =>
								setDomain((event.target as unknown as { value: string }).value)
							}
							className={`mt-2 ${fieldClass}`}
						/>
						<p className="mt-1.5 text-xs text-muted">{t('appeals.domainOwner.emailNotEnough')}</p>
					</div>
					<div className="grid gap-4 sm:grid-cols-2">
						<div>
							<label htmlFor="appeal-domain-scope" className="block text-sm font-semibold text-ink">
								{t('appeals.fields.scope')}
							</label>
							<select
								id="appeal-domain-scope"
								value={scopeType}
								onChange={(event) => {
									setScopeType(
										(event.target as unknown as { value: string }).value as AppealScopeType,
									);
									setScopeValue('');
								}}
								className={`mt-2 ${fieldClass}`}
							>
								{SCOPE_TYPES.map((value) => (
									<option key={value} value={value}>
										{t(`appeals.scopes.${value}`)}
									</option>
								))}
							</select>
						</div>
						{scopeType !== 'GLOBAL' ? (
							<div>
								<label htmlFor="appeal-domain-scope-value" className="block text-sm font-semibold text-ink">
									{t('appeals.fields.scopeValue')}
								</label>
								<input
									id="appeal-domain-scope-value"
									value={scopeValue}
									maxLength={512}
									onChange={(event) =>
										setScopeValue((event.target as unknown as { value: string }).value)
									}
									className={`mt-2 ${fieldClass}`}
								/>
							</div>
						) : null}
					</div>
					<div>
						<label htmlFor="appeal-domain-explanation" className="block text-sm font-semibold text-ink">
							{t('appeals.fields.explanation')}
						</label>
						<textarea
							id="appeal-domain-explanation"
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
						<label htmlFor="appeal-domain-email" className="block text-sm font-semibold text-ink">
							{t('appeals.fields.contactEmail')}
						</label>
						<input
							id="appeal-domain-email"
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
						<label htmlFor="appeal-domain-evidence" className="block text-sm font-semibold text-ink">
							{t('appeals.fields.evidence')}
						</label>
						<textarea
							id="appeal-domain-evidence"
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
						{busy ? t('appeals.submitting') : t('appeals.domainOwner.submit')}
					</button>
				</form>
			)}
		</AppealShell>
	);
}
