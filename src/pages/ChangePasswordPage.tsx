import { ShieldAlert } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useNavigate } from 'react-router';
import { AuthField } from '../components/auth/AuthField';
import { AuthLayout, primaryActionClass } from '../components/auth/AuthLayout';
import { FormBanner } from '../components/auth/FormBanner';
import { Alert } from '../components/ui/Alert';
import { translateApiError, translateValidationIssue } from '../i18n/apiErrors';
import { useAuth } from '../lib/auth';
import { issuesToFieldMap, validatePasswordChangeForm } from '../lib/authForm';
import { normalizeApiError } from '../lib/api';
import { API_ERROR_CODES, type ApiErrorParams, type ValidationIssue } from '../shared/api';

export function ChangePasswordPage() {
	const { t } = useTranslation();
	const { status, user, changePassword } = useAuth();
	const navigate = useNavigate();
	const [currentPassword, setCurrentPassword] = useState('');
	const [newPassword, setNewPassword] = useState('');
	const [confirmNewPassword, setConfirmNewPassword] = useState('');
	const [issues, setIssues] = useState<ValidationIssue[]>([]);
	const [formError, setFormError] = useState<{ code: string; params?: ApiErrorParams } | null>(
		null,
	);
	const [submitting, setSubmitting] = useState(false);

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

	if (status === 'loading') return null;
	if (status !== 'authenticated' || !user) {
		return <Navigate to="/login" replace />;
	}
	if (!user.mustChangePassword) {
		return <Navigate to="/dashboard" replace />;
	}

	const clearErrorsFor = (path: string) => {
		setIssues((current) => current.filter((issue) => issue.path !== path));
		setFormError(null);
	};

	const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setFormError(null);
		const nextIssues = validatePasswordChangeForm({
			currentPassword,
			newPassword,
			confirmNewPassword,
		});
		setIssues(nextIssues);
		if (nextIssues.length > 0) return;

		setSubmitting(true);
		try {
			await changePassword({ currentPassword, newPassword });
			navigate('/login', {
				replace: true,
				state: { from: '/dashboard/system', passwordChanged: true },
			});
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
			eyebrow={t('passwordChange.eyebrow')}
			title={t('passwordChange.title')}
			body={t('passwordChange.body')}
			bullets={[
				t('passwordChange.warningBody'),
				t('auth.shared.privacyBullet'),
				t('auth.shared.memberBullet'),
			]}
			sheetEyebrow={t('passwordChange.eyebrow')}
		>
			<Alert tone="warning" title={t('passwordChange.warningTitle')}>
				{t('passwordChange.warningBody')}
			</Alert>
			<form
				noValidate
				aria-label={t('passwordChange.title')}
				aria-busy={submitting}
				onSubmit={(event) => void handleSubmit(event)}
				className="mt-5 space-y-5"
			>
				{formErrorText ? <FormBanner tone="error">{formErrorText}</FormBanner> : null}
				<AuthField
					id="mandatory-current-password"
					label={t('passwordChange.currentLabel')}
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
					id="mandatory-new-password"
					label={t('passwordChange.newLabel')}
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
					id="mandatory-confirm-password"
					label={t('passwordChange.confirmLabel')}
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
					<ShieldAlert className="size-4" aria-hidden="true" />
					{submitting ? t('passwordChange.submitting') : t('passwordChange.submit')}
				</button>
			</form>
		</AuthLayout>
	);
}
