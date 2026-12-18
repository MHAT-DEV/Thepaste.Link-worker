import { MembershipPanel } from '../components/auth/MembershipPanel';
import { PageHeader } from '../components/ui/PageHeader';
import { useTranslation } from 'react-i18next';

export function DashboardUsagePage() {
	const { t } = useTranslation();
	return (
		<div className="space-y-6">
			<PageHeader
				eyebrow={t('dashboard.usage.eyebrow')}
				title={t('dashboard.usage.title')}
				body={t('dashboard.usage.body')}
			/>
			<MembershipPanel />
		</div>
	);
}
