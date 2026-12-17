import { KeyRound } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { translateApiError } from '../i18n/apiErrors';
import { normalizeApiError } from '../lib/api';
import { buttonClass, panelClass, plainEyebrowClass } from '../lib/ui';
import { PASSWORD_MAX_LENGTH } from '../shared/password';
import { FormBanner } from './auth/FormBanner';
import { Input } from './ui/Field';

interface PasswordGateProps {
	title: string;
	body: string;
	submitLabel: string;
	onSubmit: (password: string) => Promise<void>;
}

/**
 * Client-side presentation of the server password gate. The browser never
 * receives protected content before the server verifies the password and sets
 * the item-scoped grant cookie.
 */
export function PasswordGate({ title, body, submitLabel, onSubmit }: PasswordGateProps) {
	const { t } = useTranslation();
	const [password, setPassword] = useState('');
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (busy || password.length === 0) return;
		setBusy(true);
		setError(null);
		try {
			await onSubmit(password);
			setPassword('');
		} catch (caught) {
			const normalized = normalizeApiError(caught);
			setError(translateApiError(t, normalized.code, normalized.params));
		} finally {
			setBusy(false);
		}
	};

	return (
		<section
			aria-labelledby="password-gate-title"
			className="tp-page-enter mx-auto w-full max-w-[38rem] pb-20 pt-4 sm:pb-24"
		>
			<div className={`${panelClass} tp-sheen glass rounded-panel shadow-[var(--shadow-sheet)]`}>
				<p className={plainEyebrowClass}>
					<KeyRound className="mr-1.5 inline size-3.5" aria-hidden="true" />
					{t('passwordGate.eyebrow')}
				</p>
				<h1
					id="password-gate-title"
					className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-ink sm:text-3xl"
				>
					{title}
				</h1>
				<p className="mt-3 text-sm leading-relaxed text-muted">{body}</p>
				<form onSubmit={(event) => void handleSubmit(event)} className="mt-5 space-y-4">
				{error ? <FormBanner tone="error">{error}</FormBanner> : null}
				<div>
					<label htmlFor="password-gate-input" className="block text-sm font-semibold text-ink">
						{t('passwordGate.label')}
					</label>
					<Input
						id="password-gate-input"
						name="password"
						type="password"
						autoComplete="current-password"
						required
						maxLength={PASSWORD_MAX_LENGTH}
						value={password}
						onChange={(event) => setPassword((event.target as unknown as { value: string }).value)}
						disabled={busy}
						className="mt-2"
					/>
				</div>
				<button
					type="submit"
					disabled={busy || password.length === 0}
					className={buttonClass('primary', 'lg', 'w-full')}
				>
					{busy ? t('passwordGate.submitting') : submitLabel}
				</button>
				</form>
			</div>
		</section>
	);
}
