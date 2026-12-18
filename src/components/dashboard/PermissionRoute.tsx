import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router';
import { useAuth } from '../../lib/auth';
import { hasPermission, type Permission } from '../../shared/permissions';
import { Alert } from '../ui/Alert';
import { Spinner } from '../ui/Spinner';

/**
 * Client-side visibility guard only. Every protected API re-checks the same
 * permission server-side from the session and user_roles.
 */
export function PermissionRoute({
	permission,
	children,
}: {
	permission: Permission;
	children: ReactNode;
}) {
	const { t } = useTranslation();
	const { status, user } = useAuth();

	if (status === 'loading') {
		return (
			<div role="status" aria-live="polite" className="py-10">
				<Spinner label={t('dashboard.permissionChecking')} />
			</div>
		);
	}
	if (status !== 'authenticated' || !user) {
		return <Navigate to="/login" replace />;
	}
	if (!hasPermission(user.membership, permission)) {
		return (
			<Alert tone="error" title={t('dashboard.forbiddenTitle')}>
				{t('dashboard.forbiddenBody')}
			</Alert>
		);
	}
	return <>{children}</>;
}
