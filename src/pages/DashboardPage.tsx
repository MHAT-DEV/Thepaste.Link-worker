import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { AuthField } from '../components/auth/AuthField';
import { primaryActionClass } from '../components/auth/AuthLayout';
import { FormBanner } from '../components/auth/FormBanner';
import { translateApiError, translateValidationIssue } from '../i18n/apiErrors';
import { formatDateTime } from '../i18n/format';
import { useAuth } from '../lib/auth';
import { issuesToFieldMap, validatePasswordChangeForm } from '../lib/authForm';
import { normalizeApiError } from '../lib/api';
import { API_ERROR_CODES, type ApiErrorParams, type ValidationIssue } from '../shared/api';

export function DashboardPage() {
	const { t, i18n } = useTranslation();
	const location = useLocation();
	const { status, user, expiresAt, changePassword } = useAuth();
	const [currentPassword, setCurrentPassword] = useState('');
	const [newPassword, setNewPassword] = useState('');
	const [confirmNewPassword, setConfirmNewPassword] = useState('');
	const [submitting, setSubmitting] = useState(false);
	const [issues, setIssues] = useState<ValidationIssue[]>([]);
	const [formError, setFormError] = useState<{ code: string; params?: ApiErrorParams } | null>(null);
	const [successSessions, setSuccessSessions] = useState<number | null>(null);

	const justRegistered =
		typeof location.state === 'object' &&
		location.state !== null &&
		(location.state as { justRegistered?: unknown }).justRegistered === true;

	const fieldErrors = issuesToFieldMap(issues);
	const knownPaths = ['currentPassword', 'newPassword', 'confirmNewPassword'];
	const errorFor = (path: string): string | undefined => {
		const issue = fieldErrors[path];
		return issue ? translateValidationIssue(t, issue) : undefined;
	};
	const formErrorText = formError
		? translateApiError(t, formError.code, formError.params)
		: issues.length > 0 && !issues.some((issue) => knownPaths.includes(issue.path))
			? translateApiError(t, API_ERROR_CODES.VALIDATION_FAILED)
			: null;

	if (status !== 'authenticated' || !user) return null;

	const locale = i18n.resolvedLanguage ?? i18n.language;
	const formatDate = (value: string): string =>
		formatDateTime(value, locale, { dateStyle: 'medium', timeStyle: 'short' });

	const clearErrorsFor = (path: string) => {
		setIssues((current) => current.filter((issue) => issue.path !== path));
		setFormError(null);
	};

	const handlePasswordSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setFormError(null);
		setSuccessSessions(null);
		const nextIssues = validatePasswordChangeForm({
			currentPassword,
			newPassword,
			confirmNewPassword,
		});
		setIssues(nextIssues);
		if (nextIssues.length > 0) return;

		setSubmitting(true);
		try {
			const result = await changePassword({ currentPassword, newPassword });
			setSuccessSessions(result.revokedOtherSessions);
			setCurrentPassword('');
			setNewPassword('');
			setConfirmNewPassword('');
		} catch (error) {
			const apiError = normalizeApiError(error);
			if (
				apiError.code === API_ERROR_CODES.VALIDATION_FAILED &&
				apiError.issues &&
				apiError.issues.length > 0
			) {
				setIssues(apiError.issues);
			} else {
				setFormError({ code: apiError.code, params: apiError.params });
			}
		} finally {
			setSubmitting(false);
		}
	};

	return (
		<section className="space-y-8 pb-20 sm:space-y-10 sm:pb-24 lg:pb-28">
			<header className="max-w-[52rem]">
				<p className="inline-flex items-center gap-2 rounded-pill border border-brand/25 bg-brand-soft px-3 py-1 font-mono text-[0.7rem] font-semibold uppercase tracking-[0.14em] text-brand">
					{t('auth.dashboard.eyebrow')}
				</p>
				<h1 className="mt-5 text-balance text-4xl font-bold leading-[1.05] tracking-[-0.045em] text-ink sm:text-5xl">
					{t('auth.dashboard.title', { username: user.username })}
				</h1>
				<p className="mt-4 max-w-[56ch] text-lg leading-relaxed text-muted">
					{t('auth.dashboard.body')}
				</p>
				<div className="mt-6 flex flex-wrap items-center gap-3">
					<Link to="/dashboard/links" className={primaryActionClass}>
						{t('auth.dashboard.linksAction')}
					</Link>
					<Link
						to="/dashboard/pages"
						className="inline-flex min-h-12 items-center justify-center rounded-control border border-line bg-surface px-5 py-2.5 text-base font-semibold text-ink underline-offset-4 transition-colors hover:bg-surface-2 hover:underline"
					>
						{t('auth.dashboard.bioAction')}
					</Link>
					<Link
						to="/dashboard/pastes"
						className="inline-flex min-h-12 items-center justify-center rounded-control border border-line bg-surface px-5 py-2.5 text-base font-semibold text-ink underline-offset-4 transition-colors hover:bg-surface-2 hover:underline"
					>
						{t('auth.dashboard.pastesAction')}
					</Link>
				</div>
			</header>

			{justRegistered ? (
				<FormBanner tone="success">{t('auth.dashboard.registeredSuccess')}</FormBanner>
			) : null}

			<div className="grid gap-8 lg:grid-cols-12 lg:gap-8">
				<article className="relative rounded-card border border-line bg-surface p-6 pt-10 shadow-[var(--shadow-sheet)] sm:p-8 sm:pt-11 lg:col-span-7">
					<p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-brand">
						{t('auth.dashboard.profileEyebrow')}
					</p>
					<h2 className="mt-2 text-2xl font-bold tracking-[-0.03em] text-ink sm:text-3xl">
						{t('auth.dashboard.profileTitle')}
					</h2>
					<dl className="mt-6 divide-y divide-dashed divide-line border-y border-dashed border-line text-sm">
						<div className="grid gap-1 py-3 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)] sm:gap-4">
							<dt className="font-medium text-muted">{t('auth.dashboard.username')}</dt>
							<dd className="break-all font-mono font-semibold text-ink">@{user.username}</dd>
						</div>
						<div className="grid gap-1 py-3 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)] sm:gap-4">
							<dt className="font-medium text-muted">{t('auth.dashboard.email')}</dt>
							<dd className="break-all font-mono font-semibold text-ink">{user.email}</dd>
						</div>
						<div className="grid gap-1 py-3 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)] sm:gap-4">
							<dt className="font-medium text-muted">{t('auth.dashboard.status')}</dt>
							<dd>
								<span className="inline-flex items-center rounded-card border border-line bg-paper px-2 py-0.5 text-xs font-semibold text-ink">
									{t(`auth.status.${user.status}`)}
								</span>
							</dd>
						</div>
						<div className="grid gap-1 py-3 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)] sm:gap-4">
							<dt className="font-medium text-muted">{t('auth.dashboard.emailVerification')}</dt>
							<dd className="text-ink">
								{user.emailVerifiedAt ? (
									<time dateTime={user.emailVerifiedAt}>{formatDate(user.emailVerifiedAt)}</time>
								) : (
									t('auth.dashboard.emailUnverified')
								)}
							</dd>
						</div>
						<div className="grid gap-1 py-3 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)] sm:gap-4">
							<dt className="font-medium text-muted">{t('auth.dashboard.createdAt')}</dt>
							<dd className="text-ink">
								<time dateTime={user.createdAt}>{formatDate(user.createdAt)}</time>
							</dd>
						</div>
						<div className="grid gap-1 py-3 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)] sm:gap-4">
							<dt className="font-medium text-muted">{t('auth.dashboard.passwordChangedAt')}</dt>
							<dd className="text-ink">
								{user.passwordChangedAt ? (
									<time dateTime={user.passwordChangedAt}>
										{formatDate(user.passwordChangedAt)}
									</time>
								) : (
									<span className="text-muted">{t('auth.dashboard.passwordNeverChanged')}</span>
								)}
							</dd>
						</div>
						{expiresAt ? (
							<div className="grid gap-1 py-3 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)] sm:gap-4">
								<dt className="font-medium text-muted">{t('auth.dashboard.sessionExpires')}</dt>
								<dd className="text-ink">
									<time dateTime={expiresAt}>{formatDate(expiresAt)}</time>
								</dd>
							</div>
						) : null}
					</dl>
					<p className="mt-5 border-l-2 border-accent pl-3 text-xs leading-relaxed text-muted">
						{t('auth.dashboard.verificationNote')}
					</p>
				</article>

				<article className="relative rounded-card border border-line bg-surface p-6 pt-10 shadow-[var(--shadow-sheet)] sm:p-8 sm:pt-11 lg:col-span-5">
					<p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-brand">
						{t('auth.dashboard.passwordEyebrow')}
					</p>
					<h2 className="mt-2 text-2xl font-bold tracking-[-0.03em] text-ink sm:text-3xl">
						{t('auth.dashboard.passwordTitle')}
					</h2>
					<p className="mt-3 text-sm leading-relaxed text-muted">
						{t('auth.dashboard.passwordBody')}
					</p>
					<form
						noValidate
						aria-label={t('auth.dashboard.passwordFormLabel')}
						aria-busy={submitting}
						onSubmit={(event) => void handlePasswordSubmit(event)}
						className="mt-6 space-y-5"
					>
						{successSessions !== null ? (
							<FormBanner tone="success">
								{t('auth.dashboard.passwordSuccess', { sessions: successSessions })}
							</FormBanner>
						) : null}
						{formErrorText ? <FormBanner tone="error">{formErrorText}</FormBanner> : null}
						<AuthField
							id="dashboard-current-password"
							label={t('auth.fields.currentPasswordLabel')}
							type="password"
							value={currentPassword}
							onChange={(value) => {
								setCurrentPassword(value);
								clearErrorsFor('currentPassword');
							}}
							autoComplete="current-password"
							error={errorFor('currentPassword')}
							disabled={submitting}
							maxLength={128}
						/>
						<AuthField
							id="dashboard-new-password"
							label={t('auth.fields.newPasswordLabel')}
							type="password"
							value={newPassword}
							onChange={(value) => {
								setNewPassword(value);
								clearErrorsFor('newPassword');
							}}
							autoComplete="new-password"
							hint={t('auth.fields.newPasswordHint')}
							error={errorFor('newPassword')}
							disabled={submitting}
							maxLength={128}
						/>
						<AuthField
							id="dashboard-confirm-new-password"
							label={t('auth.fields.confirmNewPasswordLabel')}
							type="password"
							value={confirmNewPassword}
							onChange={(value) => {
								setConfirmNewPassword(value);
								clearErrorsFor('confirmNewPassword');
							}}
							autoComplete="new-password"
							error={errorFor('confirmNewPassword')}
							disabled={submitting}
							maxLength={128}
						/>
						<button type="submit" disabled={submitting} className={`${primaryActionClass} w-full`}>
							{submitting
								? t('auth.dashboard.passwordSubmitting')
								: t('auth.dashboard.passwordSubmit')}
						</button>
					</form>
				</article>
			</div>
		</section>
	);
}
