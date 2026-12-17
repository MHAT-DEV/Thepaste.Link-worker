import { ArrowLeft, FileQuestion } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { buttonClass } from '../lib/ui';
import { StatusSheet } from '../components/ui/StatusSheet';

export function NotFoundPage() {
	const { t } = useTranslation();

	return (
		<StatusSheet
			eyebrow={t('notFound.code')}
			icon={FileQuestion}
			title={t('notFound.title')}
			body={t('notFound.body')}
			action={
				<Link to="/" className={buttonClass('primary', 'lg')}>
					<ArrowLeft className="size-4" aria-hidden="true" />
					{t('notFound.action')}
				</Link>
			}
		/>
	);
}
