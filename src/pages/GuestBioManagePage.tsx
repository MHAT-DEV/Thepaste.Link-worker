import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router';
import { BioEditor } from '../components/bio/BioEditor';
import { buttonClass } from '../lib/ui';
import { useAuth } from '../lib/auth';
import { StatusSheet } from '../components/ui/StatusSheet';

export function GuestBioManagePage() {
	const { t } = useTranslation();
	const { status, retry } = useAuth();

	if (status === 'authenticated') {
		return <Navigate to="/dashboard/pages" replace />;
	}
	if (status === 'loading') {
		return (
			<StatusSheet
				eyebrow={t('auth.shared.statusEyebrow')}
				title={t('auth.shared.loadingSession')}
				loading
			/>
		);
	}
	if (status === 'error') {
		return (
			<StatusSheet
				eyebrow={t('auth.shared.statusEyebrow')}
				title={t('bio.editor.loadErrorTitle')}
				tone="error"
				action={
					<button type="button" onClick={retry} className={buttonClass('primary', 'md')}>
						{t('auth.shared.retry')}
					</button>
				}
			/>
		);
	}
	return <BioEditor />;
}
