import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useLocation } from 'react-router';
import { translateApiError } from '../../i18n/apiErrors';
import { useAuth } from '../../lib/auth';
import { primaryButtonClass, plainEyebrowClass } from '../../lib/ui';
import { Spinner } from '../ui/Spinner';

interface StatusSheetProps {
	title: string;
	body?: string;
	detail?: string;
	loading?: boolean;
	action?: ReactNode;
}

function StatusSheet({ title, body, detail, loading = false, action }: StatusSheetProps) {
	const { t } = useTranslation();

	return (
		<section className="mx-auto w-full max-w-[38rem] pb-20 pt-4 sm:pb-24">
			<div className="tp-sheen glass relative overflow-hidden rounded-panel p-6 shadow-[var(--shadow-sheet)] sm:p-8">
				<p className={plainEyebrowClass}>{t('auth.shared.statusEyebrow')}</p>
				<h1 className="mt-3 text-3xl font-semibold leading-tight tracking-[-0.035em] text-ink sm:text-4xl">
					{title}
				</h1>
				{body ? <p className="mt-4 text-base leading-relaxed text-muted">{body}</p> : null}
				{detail ? <p className="mt-3 text-sm font-medium text-ink">{detail}</p> : null}
				{loading ? (
					<div className="mt-5">
						<Spinner />
					</div>
				) : null}
				{action ? <div className="mt-6">{action}</div> : null}
			</div>
		</section>
	);
}

export function ProtectedRoute({ children }: { children: ReactNode }) {
	const { t } = useTranslation();
	const { status, errorCode, errorParams, retry } = useAuth();
	const location = useLocation();

	if (status === 'loading') {
		return (
			<div role="status" aria-live="polite">
				<StatusSheet title={t('auth.shared.loadingSession')} loading />
			</div>
		);
	}

	if (status === 'error') {
		return (
			<StatusSheet
				title={t('auth.dashboard.loadErrorTitle')}
				body={t('auth.dashboard.loadErrorBody')}
				detail={translateApiError(t, errorCode, errorParams)}
				action={
					<button type="button" onClick={retry} className={primaryButtonClass}>
						{t('auth.shared.retry')}
					</button>
				}
			/>
		);
	}

	if (status !== 'authenticated') {
		return <Navigate to="/login" replace state={{ from: location.pathname }} />;
	}

	return <>{children}</>;
}
