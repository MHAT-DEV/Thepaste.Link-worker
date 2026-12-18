import { LogIn, LogOut, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { useAuth } from '../../lib/auth';
import { buttonClass } from '../../lib/ui';
import { MembershipBadge } from './MembershipBadge';

export function UserMenu() {
	const { t } = useTranslation();
	const { status, user, signOut } = useAuth();
	const navigate = useNavigate();
	const [pending, setPending] = useState(false);
	const [failed, setFailed] = useState(false);

	const handleSignOut = async () => {
		setPending(true);
		setFailed(false);
		try {
			await signOut();
			navigate('/login', { replace: true });
		} catch {
			setFailed(true);
		} finally {
			setPending(false);
		}
	};

	if (status === 'loading') {
		return (
			<span role="status" className="sr-only">
				{t('auth.shared.loadingSession')}
			</span>
		);
	}

	if (status === 'authenticated' && user) {
		return (
			<div
				role="group"
				aria-label={t('auth.menu.regionLabel')}
				className="flex flex-wrap items-center justify-end gap-2"
			>
				<MembershipBadge membership={user.membership} />
				<Link
					to="/dashboard"
					aria-label={t('auth.menu.signedInAs', { username: user.username })}
					className="inline-flex min-h-10 max-w-[12rem] items-center truncate rounded-pill border border-line bg-surface/70 px-3 font-mono text-xs font-medium tracking-[-0.02em] text-ink underline-offset-4 backdrop-blur-md transition-colors hover:border-line-strong hover:bg-surface-2 hover:underline"
				>
					@{user.username}
				</Link>
				<button
					type="button"
					onClick={() => void handleSignOut()}
					disabled={pending}
					className={buttonClass('ghost', 'sm', 'min-h-10 px-3')}
				>
					<LogOut className="size-4" aria-hidden="true" />
					{pending ? t('auth.menu.signingOut') : t('auth.menu.signOut')}
				</button>
				{failed ? (
					<p role="alert" className="w-full text-xs font-medium text-danger">
						{t('auth.menu.signOutError')}
					</p>
				) : null}
			</div>
		);
	}

	return (
		<div
			role="group"
			aria-label={t('auth.menu.regionLabel')}
			className="flex flex-wrap items-center justify-end gap-2"
		>
			<Link to="/login" className={buttonClass('ghost', 'sm', 'min-h-10 px-3')}>
				<LogIn className="size-4" aria-hidden="true" />
				{t('auth.menu.login')}
			</Link>
			<Link to="/register" className={buttonClass('primary', 'sm', 'min-h-10')}>
				<UserPlus className="size-4" aria-hidden="true" />
				{t('auth.menu.register')}
			</Link>
		</div>
	);
}
