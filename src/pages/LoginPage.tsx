import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { AuthField } from '../components/auth/AuthField';
import { AuthLayout, primaryActionClass, textLinkClass } from '../components/auth/AuthLayout';
import { FormBanner } from '../components/auth/FormBanner';
import { translateApiError, translateValidationIssue } from '../i18n/apiErrors';
import { useAuth } from '../lib/auth';
import {
	getSafeDashboardRedirect,
	issuesToFieldMap,
	validateLoginForm,
} from '../lib/authForm';
import { normalizeApiError } from '../lib/api';
import { API_ERROR_CODES, type ApiErrorParams, type ValidationIssue } from '../shared/api';

export function LoginPage() {
	const { t } = useTranslation();
	const { status, user, signIn } = useAuth();
	const navigate = useNavigate();
	const location = useLocation();
	const [identifier, setIdentifier] = useState('');
	const [password, setPassword] = useState('');
	const [submitting, setSubmitting] = useState(false);
	const [issues, setIssues] = useState<ValidationIssue[]>([]);
	const [formError, setFormError] = useState<{ code: string; params?: ApiErrorParams } | null>(null);

	const fieldErrors = issuesToFieldMap(issues);
	const knownPaths = ['identifier', 'password'];
	const errorFor = (path: string): string | undefined => {
		const issue = fieldErrors[path];
		return issue ? translateValidationIssue(t, issue) : undefined;
	};
	const formErrorText = formError
		? translateApiError(t, formError.code, formError.params)
		: issues.length > 0 && !issues.some((issue) => knownPaths.includes(issue.path))
			? translateApiError(t, API_ERROR_CODES.VALIDATION_FAILED)
			: null;

	const destination = getSafeDashboardRedirect(location.state);
	const passwordChanged =
		typeof location.state === 'object' &&
		location.state !== null &&
		(location.state as { passwordChanged?: unknown }).passwordChanged === true;

	if (status === 'authenticated') {
		return <Navigate to={user?.mustChangePassword ? '/change-password' : destination} replace />;
	}

	const clearErrorsFor = (path: string) => {
		setIssues((current) => current.filter((issue) => issue.path !== path));
		setFormError(null);
	};

	const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setFormError(null);
		const nextIssues = validateLoginForm({ identifier, password });
		setIssues(nextIssues);
		if (nextIssues.length > 0) return;

		setSubmitting(true);
		try {
			const session = await signIn({ identifier: identifier.trim(), password });
			navigate(
				session.user.mustChangePassword ? '/change-password' : destination,
				{ replace: true },
			);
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
		<AuthLayout
			eyebrow={t('auth.login.eyebrow')}
			title={t('auth.login.title')}
			body={t('auth.login.body')}
			bullets={[
				t('auth.shared.guestNote'),
				t('auth.login.guestBullet'),
				t('auth.shared.memberBullet'),
				t('auth.shared.privacyBullet'),
			]}
			sheetEyebrow={t('auth.login.sheetEyebrow')}
		>
			<form
				noValidate
				aria-label={t('auth.login.formLabel')}
				aria-busy={submitting}
				onSubmit={(event) => void handleSubmit(event)}
				className="mt-5 space-y-5"
			>
				{passwordChanged ? (
					<FormBanner tone="success">{t('passwordChange.signInAgain')}</FormBanner>
				) : null}
				{formErrorText ? <FormBanner tone="error">{formErrorText}</FormBanner> : null}
				<AuthField
					id="login-identifier"
					label={t('auth.fields.identifierLabel')}
					value={identifier}
					onChange={(value) => {
						setIdentifier(value);
						clearErrorsFor('identifier');
					}}
					autoComplete="username"
					hint={t('auth.fields.identifierHint')}
					error={errorFor('identifier')}
					disabled={submitting}
					maxLength={254}
				/>
				<AuthField
					id="login-password"
					label={t('auth.fields.passwordLabel')}
					type="password"
					value={password}
					onChange={(value) => {
						setPassword(value);
						clearErrorsFor('password');
					}}
					autoComplete="current-password"
					error={errorFor('password')}
					disabled={submitting}
					maxLength={128}
				/>
				<button type="submit" disabled={submitting} className={`${primaryActionClass} w-full`}>
					{submitting ? t('auth.login.submitting') : t('auth.login.submit')}
				</button>
				<p className="border-t border-dashed border-line pt-4 text-sm text-muted">
					{t('auth.login.newHere')}{' '}
					<Link to="/register" className={textLinkClass}>
						{t('auth.login.registerLink')}
					</Link>
				</p>
			</form>
		</AuthLayout>
	);
}
