import { useTranslation } from 'react-i18next';
import { UserRoleManager } from '../components/admin/UserRoleManager';
import { PageHeader } from '../components/ui/PageHeader';
import { Panel } from '../components/ui/Panel';

export function DashboardSystemUsersPage() {
	const { t } = useTranslation();
	return (
		<div className="space-y-6">
			<PageHeader
				eyebrow={t('dashboard.system.eyebrow')}
				title={t('admin.users.title')}
				body={t('admin.users.body')}
			/>
			<Panel variant="flat">
				<UserRoleManager />
			</Panel>
		</div>
	);
}
