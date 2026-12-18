import {
	PERMISSIONS,
	type Permission,
} from '../../src/shared/permissions';
import { requirePermission } from '../auth/permissions';

export interface AdminIdentity {
	userId: string;
	username: string;
	membership: 'admin';
}

/**
 * Server-side Administrator gate. Kept as the admin route entry point so every
 * protected admin endpoint checks a named centralized permission.
 */
export async function requireAdminSession(
	request: Request,
	env: Env,
	permission: Permission = PERMISSIONS.systemRead,
): Promise<AdminIdentity> {
	const session = await requirePermission(request, env, permission);
	return {
		userId: session.user.id,
		username: session.user.username,
		membership: 'admin',
	};
}
