import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useNavigate } from 'react-router';
import { AuthField } from '../components/auth/AuthField';
import { AuthLayout, primaryActionClass, textLinkClass } from '../components/auth/AuthLayout';
import { FormBanner } from '../components/auth/FormBanner';
import { translateApiError, translateValidationIssue } from '../i18n/apiErrors';
import { useAuth } from '../lib/auth';
import { issuesToFieldMap, validateRegisterForm } from '../lib/authForm';
import { normalizeApiError } from '../lib/api';
import { API_ERROR_CODES, type ApiErrorParams, type ValidationIssue } from '../shared/api';
import { AUTH_EMAIL_MAX_LENGTH, AUTH_USERNAME_MAX_LENGTH } from '../shared/auth';

export function RegisterPage() {
	const { t } = useTranslation();
	const { status, signUp } = useAuth();
	const navigate = useNavigate();
	const [username, setUsername] = useState('');
	const [email, setEmail] = useState('');
	const [password, setPassword] = useState('');
	const [confirmPassword, setConfirmPassword] = useState('');
	const [submitting, setSubmitting] = useState(false);
	const [signedUp, setSignedUp] = useState(false);
	const [issues, setIssues] = useState<ValidationIssue[]>([]);
	const [formError, setFormError] = useState<{ code: string; params?: ApiErrorParams } | null>(null);

	const fieldErrors = issuesToFieldMap(issues);
	const knownPaths = ['username', 'email', 'password', 'confirmPassword'];
	const errorFor = (path: string): string | undefined => {
		const issue = fieldErrors[path];
		return issue ? translateValidationIssue(t, issue) : undefined;
	};
	const formErrorText = formError
		? translateApiError(t, formError.code, formError.params)
		: issues.length > 0 && !issues.some((issue) => knownPaths.includes(issue.path))
			? translateApiError(t, API_ERROR_CODES.VALIDATION_FAILED)
			: null;

	if (status === 'authenticated' && !signedUp) {
		return <Navigate to="/dashboard" replace />;
	}

	const clearErrorsFor = (path: string) => {
		setIssues((current) => current.filter((issue) => issue.path !== path));
		setFormError(null);
	};

	const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setFormError(null);
		const nextIssues = validateRegisterForm({ username, email, password, confirmPassword });
		setIssues(nextIssues);
		if (nextIssues.length > 0) return;

		setSubmitting(true);
		try {
			await signUp({ username: username.trim(), email: email.trim(), password });
			setSignedUp(true);
			navigate('/dashboard', { replace: true, state: { justRegistered: true } });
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
			eyebrow={t('auth.register.eyebrow')}
			title={t('auth.register.title')}
			body={t('auth.register.body')}
			bullets={[
				t('auth.shared.guestNote'),
				t('auth.register.guestBullet'),
				t('auth.shared.memberBullet'),
				t('auth.shared.privacyBullet'),
			]}
			sheetEyebrow={t('auth.register.sheetEyebrow')}
		>
			<form
				noValidate
				aria-label={t('auth.register.formLabel')}
				aria-busy={submitting}
				onSubmit={(event) => void handleSubmit(event)}
				className="mt-5 space-y-5"
			>
				{formErrorText ? <FormBanner tone="error">{formErrorText}</FormBanner> : null}
				<AuthField
					id="register-username"
					label={t('auth.fields.usernameLabel')}
					value={username}
					onChange={(value) => {
						setUsername(value);
						clearErrorsFor('username');
					}}
					autoComplete="username"
					hint={t('auth.fields.usernameHint')}
					error={errorFor('username')}
					disabled={submitting}
					maxLength={AUTH_USERNAME_MAX_LENGTH}
				/>
				<AuthField
					id="register-email"
					label={t('auth.fields.emailLabel')}
					type="email"
					value={email}
					onChange={(value) => {
						setEmail(value);
						clearErrorsFor('email');
					}}
					autoComplete="email"
					hint={t('auth.fields.emailHint')}
					error={errorFor('email')}
					disabled={submitting}
					maxLength={AUTH_EMAIL_MAX_LENGTH}
				/>
				<AuthField
					id="register-password"
					label={t('auth.fields.passwordLabel')}
					type="password"
					value={password}
					onChange={(value) => {
						setPassword(value);
						clearErrorsFor('password');
					}}
					autoComplete="new-password"
					hint={t('auth.fields.passwordHint')}
					error={errorFor('password')}
					disabled={submitting}
					maxLength={128}
				/>
				<AuthField
					id="register-confirm-password"
					label={t('auth.fields.confirmPasswordLabel')}
					type="password"
					value={confirmPassword}
					onChange={(value) => {
						setConfirmPassword(value);
						clearErrorsFor('confirmPassword');
					}}
					autoComplete="new-password"
					error={errorFor('confirmPassword')}
					disabled={submitting}
					maxLength={128}
				/>
				<FormBanner tone="success">{t('auth.register.verificationNote')}</FormBanner>
				<button type="submit" disabled={submitting} className={`${primaryActionClass} w-full`}>
					{submitting ? t('auth.register.submitting') : t('auth.register.submit')}
				</button>
				<p className="border-t border-dashed border-line pt-4 text-sm text-muted">
					{t('auth.register.haveAccount')}{' '}
					<Link to="/login" className={textLinkClass}>
						{t('auth.register.loginLink')}
					</Link>
				</p>
			</form>
		</AuthLayout>
	);
}
