import { useTranslation } from 'react-i18next';
import { Spinner } from './Spinner';

/** Accessible placeholder shown while a lazy route chunk loads. */
export function RouteFallback({ className = 'py-10' }: { className?: string }) {
	const { t } = useTranslation();
	return (
		<div className={className}>
			<Spinner label={t('navigation.loadingPage')} />
		</div>
	);
}
