import { API_ERROR_CODES } from '../../src/shared/api';
import { lookupSession } from './sessions';
import { ApiProblem } from '../http/problem';

const PASSWORD_CHANGE_EXEMPT_PATHS = new Set([
	'/api/auth/login',
	'/api/auth/logout',
	'/api/auth/me',
	'/api/auth/password',
	'/api/admin/bootstrap/claim',
	'/api/health',
]);

export function isPasswordChangeExemptPath(pathname: string): boolean {
	return PASSWORD_CHANGE_EXEMPT_PATHS.has(pathname);
}

/**
 * A session flagged by the initial-admin bootstrap may only read its own
 * identity, log out, or change the password. Every other API surface returns
 * PASSWORD_CHANGE_REQUIRED before routing or touching application data.
 */
export async function enforcePasswordChangeGate(
	request: Request,
	env: Env,
	pathname: string,
): Promise<void> {
	if (isPasswordChangeExemptPath(pathname)) return;
	const session = await lookupSession(env.DB, request);
	if (session.status === 'active' && session.user.mustChangePassword) {
		throw new ApiProblem(403, API_ERROR_CODES.PASSWORD_CHANGE_REQUIRED);
	}
}
