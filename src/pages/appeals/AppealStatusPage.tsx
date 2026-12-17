import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { FormBanner } from '../../components/auth/FormBanner';
import { primaryActionClass } from '../../components/auth/AuthLayout';
import { AppealShell } from '../../components/appeals/AppealShell';
import { translateApiError } from '../../i18n/apiErrors';
import {
	fetchAppealStatus,
	normalizeApiError,
	withdrawAppeal,
} from '../../lib/api';
import { fieldClass, secondaryButtonClass } from '../../lib/ui';
import {
	APPEAL_WITHDRAWABLE_STATUSES,
	type AppealStatusData,
} from '../../shared/appeals';

export function AppealStatusPage() {
	const { t, i18n } = useTranslation();
	const [reference, setReference] = useState('');
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [result, setResult] = useState<AppealStatusData | null>(null);

	const handleLookup = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (busy) return;
		setError(null);
		setBusy(true);
		try {
			const data = await fetchAppealStatus(reference.trim());
			setResult(data);
		} catch (caught) {
			setResult(null);
			setError(translateApiError(t, normalizeApiError(caught).code));
		} finally {
			setBusy(false);
		}
	};

	const handleWithdraw = async () => {
		if (!result || busy) return;
		setBusy(true);
		setError(null);
		try {
			const updated = await withdrawAppeal(result.reference);
			setResult(updated);
		} catch (caught) {
			setError(translateApiError(t, normalizeApiError(caught).code));
		} finally {
			setBusy(false);
		}
	};

	const formatDate = (value: string): string => {
		const date = new Date(value);
		if (Number.isNaN(date.getTime())) return value;
		return new Intl.DateTimeFormat(i18n.resolvedLanguage ?? i18n.language, {
			dateStyle: 'medium',
			timeStyle: 'short',
		}).format(date);
	};

	return (
		<AppealShell title={t('appeals.status.title')} body={t('appeals.status.body')}>
			<form noValidate onSubmit={(event) => void handleLookup(event)} className="space-y-4">
				<label htmlFor="appeal-status-reference" className="block text-sm font-semibold text-ink">
					{t('appeals.referenceLabel')}
				</label>
				<input
					id="appeal-status-reference"
					required
					value={reference}
					maxLength={128}
					autoComplete="off"
					onChange={(event) =>
						setReference((event.target as unknown as { value: string }).value)
					}
					className={fieldClass}
				/>
				<p className="text-xs leading-relaxed text-muted">{t('appeals.status.privacyNote')}</p>
				<button type="submit" disabled={busy || reference.trim().length === 0} className={primaryActionClass}>
					{busy ? t('appeals.submitting') : t('appeals.status.lookup')}
				</button>
			</form>

			{error ? (
				<div className="mt-5">
					<FormBanner tone="error">{error}</FormBanner>
				</div>
			) : null}

			{result ? (
				<div role="status" className="mt-6 space-y-5 border-t border-dashed border-line pt-5">
					<dl className="grid gap-3 text-sm sm:grid-cols-2">
						<div>
							<dt className="font-semibold text-muted">{t('appeals.referenceLabel')}</dt>
							<dd className="break-all font-mono text-ink">{result.reference}</dd>
						</div>
						<div>
							<dt className="font-semibold text-muted">{t('appeals.status.status')}</dt>
							<dd className="font-semibold text-ink">{t(`appeals.statuses.${result.status}`)}</dd>
						</div>
						<div>
							<dt className="font-semibold text-muted">{t('appeals.status.type')}</dt>
							<dd className="text-ink">{t(`appeals.types.${result.appealType}`)}</dd>
						</div>
						<div>
							<dt className="font-semibold text-muted">{t('appeals.status.category')}</dt>
							<dd className="text-ink">{t(`appeals.categories.${result.category}`)}</dd>
						</div>
						<div>
							<dt className="font-semibold text-muted">{t('appeals.status.created')}</dt>
							<dd className="text-ink">{formatDate(result.createdAt)}</dd>
						</div>
						<div>
							<dt className="font-semibold text-muted">{t('appeals.status.updated')}</dt>
							<dd className="text-ink">{formatDate(result.updatedAt)}</dd>
						</div>
					</dl>

					{result.domainVerification ? (
						<div className="rounded-card border border-line bg-paper p-4 text-sm">
							<p className="font-semibold text-ink">{t('appeals.status.verification')}</p>
							<p className="mt-1 text-muted">
								{t(`appeals.verificationStatuses.${result.domainVerification.status}`)}
							</p>
							<p className="mt-1 break-all font-mono text-ink">{result.domainVerification.recordName}</p>
						</div>
					) : null}

					{result.decision ? (
						<div className="rounded-card border border-line bg-paper p-4 text-sm">
							<p className="font-semibold text-ink">{t('appeals.status.decision')}</p>
							<p className="mt-1 text-ink">{result.decision.reason}</p>
							<p className="mt-2 text-muted">
								{t('appeals.status.countries')}: {result.decision.countries.join(', ') || '—'}
							</p>
							<p className="text-muted">
								{t('appeals.status.policies')}: {result.decision.policies.join(', ') || '—'}
							</p>
							<p className="mt-2 text-muted">{t('appeals.status.decided')}: {formatDate(result.decision.decidedAt)}</p>
						</div>
					) : null}

					{result.history.length > 0 ? (
						<div>
							<h2 className="text-sm font-semibold text-ink">{t('appeals.status.history')}</h2>
							<ol className="mt-2 space-y-2 text-sm" role="list">
								{result.history.map((entry, index) => (
									<li key={`${entry.status}-${entry.createdAt}-${index}`} className="flex flex-wrap justify-between gap-2 border-b border-line pb-2">
										<span className="font-semibold text-ink">{t(`appeals.statuses.${entry.status}`)}</span>
										<time className="font-mono text-xs text-muted" dateTime={entry.createdAt}>
											{formatDate(entry.createdAt)}
										</time>
									</li>
								))}
							</ol>
						</div>
					) : null}

					{APPEAL_WITHDRAWABLE_STATUSES.has(result.status) ? (
						<button
							type="button"
							disabled={busy}
							onClick={() => void handleWithdraw()}
							className={secondaryButtonClass}
						>
							{t('appeals.status.withdraw')}
						</button>
					) : null}
				</div>
			) : null}
		</AppealShell>
	);
}
