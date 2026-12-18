import { Image as ImageIcon, Trash2 } from 'lucide-react';
import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { LanguageSelector } from '../components/LanguageSelector';
import { ThemeSelector } from '../components/ThemeSelector';
import { AuthField } from '../components/auth/AuthField';
import { primaryActionClass } from '../components/auth/AuthLayout';
import { FormBanner } from '../components/auth/FormBanner';
import { MembershipPanel } from '../components/auth/MembershipPanel';
import { translateApiError, translateValidationIssue } from '../i18n/apiErrors';
import { formatDateTime } from '../i18n/format';
import { useAuth } from '../lib/auth';
import { issuesToFieldMap, validatePasswordChangeForm } from '../lib/authForm';
import { deleteAccountAvatar, normalizeApiError, uploadAccountAvatar } from '../lib/api';
import { checkAvatarFile } from '../lib/bio';
import { panelClass, plainEyebrowClass, secondaryButtonClass, sectionTitleClass } from '../lib/ui';
import { API_ERROR_CODES, type ApiErrorParams, type ValidationIssue } from '../shared/api';
import { BIO_AVATAR_MAX_BYTES, BIO_AVATAR_TYPES } from '../shared/bio';

export function DashboardSettingsPage() {
	const { t, i18n } = useTranslation();
	const { status, user, changePassword } = useAuth();
	const [currentPassword, setCurrentPassword] = useState('');
	const [newPassword, setNewPassword] = useState('');
	const [confirmNewPassword, setConfirmNewPassword] = useState('');
	const [submitting, setSubmitting] = useState(false);
	const [issues, setIssues] = useState<ValidationIssue[]>([]);
	const [formError, setFormError] = useState<{ code: string; params?: ApiErrorParams } | null>(
		null,
	);
	const [successSessions, setSuccessSessions] = useState<number | null>(null);

	const [avatarVersion, setAvatarVersion] = useState(Date.now());
	const [avatarFailed, setAvatarFailed] = useState(false);
	const [avatarError, setAvatarError] = useState<string | null>(null);
	const [avatarBusy, setAvatarBusy] = useState(false);

	useEffect(() => {
		setAvatarFailed(false);
	}, [avatarVersion]);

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

	const handleAvatarChange = async (event: ChangeEvent<HTMLInputElement>) => {
		const input = event.target as unknown as { files?: ArrayLike<File> | null; value: string };
		const file = input.files?.[0];
		if (!file) return;
		setAvatarError(null);
		const check = checkAvatarFile(file, BIO_AVATAR_MAX_BYTES, BIO_AVATAR_TYPES);
		if (!check.ok) {
			setAvatarError(
				check.kind === 'type'
					? t('bio.editor.avatar.invalidType')
					: t('bio.editor.avatar.tooLarge', { maxMb: BIO_AVATAR_MAX_BYTES / (1024 * 1024) }),
			);
			input.value = '';
			return;
		}
		setAvatarBusy(true);
		try {
			await uploadAccountAvatar(file);
			setAvatarVersion(Date.now());
		} catch (error) {
			setAvatarError(translateApiError(t, normalizeApiError(error).code));
		} finally {
			setAvatarBusy(false);
			input.value = '';
		}
	};

	const handleRemoveAvatar = async () => {
		setAvatarBusy(true);
		setAvatarError(null);
		try {
			await deleteAccountAvatar();
			setAvatarVersion(Date.now());
		} catch (error) {
			setAvatarError(translateApiError(t, normalizeApiError(error).code));
		} finally {
			setAvatarBusy(false);
		}
	};

	return (
		<div className="grid gap-6 lg:grid-cols-2 lg:items-start">
			<section className={panelClass} aria-labelledby="settings-account">
				<p className={plainEyebrowClass}>{t('dashboard.settings.accountEyebrow')}</p>
				<h2 id="settings-account" className={`mt-2 ${sectionTitleClass}`}>
					{t('dashboard.settings.accountTitle')}
				</h2>
				<dl className="mt-4 divide-y divide-line text-sm">
					<div className="grid gap-1 py-3 sm:grid-cols-[9rem_1fr]">
						<dt className="font-medium text-muted">{t('auth.dashboard.usernameLabel')}</dt>
						<dd className="break-all font-mono font-semibold text-ink">@{user.username}</dd>
					</div>
					<div className="grid gap-1 py-3 sm:grid-cols-[9rem_1fr]">
						<dt className="font-medium text-muted">{t('auth.dashboard.emailLabel')}</dt>
						<dd className="break-all text-ink">{user.email}</dd>
					</div>
					<div className="grid gap-1 py-3 sm:grid-cols-[9rem_1fr]">
						<dt className="font-medium text-muted">{t('auth.dashboard.memberSinceLabel')}</dt>
						<dd className="text-ink">
							<time dateTime={user.createdAt}>{formatDate(user.createdAt)}</time>
						</dd>
					</div>
				</dl>
			</section>

			<MembershipPanel />

			<section className={panelClass} aria-labelledby="settings-avatar">
				<p className={plainEyebrowClass}>{t('dashboard.settings.avatarEyebrow')}</p>
				<h2 id="settings-avatar" className={`mt-2 ${sectionTitleClass}`}>
					{t('dashboard.settings.avatarTitle')}
				</h2>
				<p className="mt-2 text-sm leading-relaxed text-muted">
					{t('dashboard.settings.avatarBody')}
				</p>
				<div className="mt-4 flex flex-wrap items-center gap-4">
					<div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-full border border-line bg-paper text-xl font-bold text-ink">
						{avatarFailed ? (
							user.username.slice(0, 1).toUpperCase()
						) : (
							<img
								src={`/api/auth/avatar?v=${avatarVersion}`}
								alt={t('dashboard.settings.avatarAlt')}
								width={64}
								height={64}
								loading="lazy"
								decoding="async"
								className="size-full object-cover"
								onError={() => setAvatarFailed(true)}
							/>
						)}
					</div>
					<div className="flex flex-wrap gap-2">
						<label
							className={`${secondaryButtonClass} cursor-pointer ${avatarBusy ? 'pointer-events-none opacity-60' : ''}`}
						>
							<ImageIcon className="size-4" aria-hidden="true" />
							{t('dashboard.settings.avatarUpload')}
							<input
								type="file"
								accept={BIO_AVATAR_TYPES.join(',')}
								className="sr-only"
								disabled={avatarBusy}
								onChange={(event) => void handleAvatarChange(event)}
							/>
						</label>
						<button
							type="button"
							onClick={() => void handleRemoveAvatar()}
							disabled={avatarBusy}
							className={secondaryButtonClass}
						>
							<Trash2 className="size-4" aria-hidden="true" />
							{t('dashboard.settings.avatarRemove')}
						</button>
					</div>
				</div>
				<p className="mt-3 text-xs text-muted">
					{t('dashboard.settings.avatarHint', {
						maxMb: BIO_AVATAR_MAX_BYTES / (1024 * 1024),
					})}
				</p>
				{avatarError ? (
					<p role="alert" className="mt-2 text-sm font-medium text-danger">
						{avatarError}
					</p>
				) : null}
			</section>

			<section className={panelClass} aria-labelledby="settings-password">
				<p className={plainEyebrowClass}>{t('auth.dashboard.passwordEyebrow')}</p>
				<h2 id="settings-password" className={`mt-2 ${sectionTitleClass}`}>
					{t('auth.dashboard.passwordTitle')}
				</h2>
				<p className="mt-2 text-sm leading-relaxed text-muted">
					{t('auth.dashboard.passwordBody')}
				</p>
				<form
					noValidate
					aria-label={t('auth.dashboard.passwordFormLabel')}
					aria-busy={submitting}
					onSubmit={(event) => void handlePasswordSubmit(event)}
					className="mt-5 space-y-4"
				>
					{successSessions !== null ? (
						<FormBanner tone="success">
							{t('auth.dashboard.passwordSuccess', { sessions: successSessions })}
						</FormBanner>
					) : null}
					{formErrorText ? <FormBanner tone="error">{formErrorText}</FormBanner> : null}
					<AuthField
						id="settings-current-password"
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
						id="settings-new-password"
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
						id="settings-confirm-new-password"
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
			</section>

			<section className={panelClass} aria-labelledby="settings-preferences">
				<p className={plainEyebrowClass}>{t('dashboard.settings.preferencesEyebrow')}</p>
				<h2 id="settings-preferences" className={`mt-2 ${sectionTitleClass}`}>
					{t('dashboard.settings.preferencesTitle')}
				</h2>
				<div className="mt-5 space-y-6">
					<div>
						<h3 className="text-sm font-semibold text-ink">
							{t('dashboard.settings.languageTitle')}
						</h3>
						<p className="mt-1 text-sm text-muted">{t('dashboard.settings.languageBody')}</p>
						<div className="mt-3 max-w-xs">
							<LanguageSelector />
						</div>
					</div>
					<div>
						<h3 className="text-sm font-semibold text-ink">
							{t('dashboard.settings.themeTitle')}
						</h3>
						<p className="mt-1 text-sm text-muted">{t('dashboard.settings.themeBody')}</p>
						<div className="mt-3">
							<ThemeSelector />
						</div>
					</div>
				</div>
			</section>
		</div>
	);
}
