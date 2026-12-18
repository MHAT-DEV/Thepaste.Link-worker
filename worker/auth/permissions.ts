import { API_ERROR_CODES } from '../../src/shared/api';
import {
	hasPermission,
	type Permission,
} from '../../src/shared/permissions';
import { cookieHeaders, serializeClearedSessionCookie } from './cookies';
import { lookupSession, type SessionLookupResult } from './sessions';
import { ApiProblem } from '../http/problem';

export type ActiveSession = Extract<SessionLookupResult, { status: 'active' }>;

/**
 * Authorizes a request from the authenticated session and server-side role
 * data only. URL, body, cookies beyond the signed session token, and frontend
 * permission state are never trusted.
 */
export async function requirePermission(
	request: Request,
	env: Env,
	permission: Permission,
): Promise<ActiveSession> {
	const session = await lookupSession(env.DB, request);
	if (session.status === 'disabled') {
		throw new ApiProblem(403, API_ERROR_CODES.ACCOUNT_DISABLED, {
			headers: cookieHeaders([serializeClearedSessionCookie()]),
		});
	}
	if (session.status !== 'active') {
		throw new ApiProblem(401, API_ERROR_CODES.UNAUTHENTICATED);
	}
	if (session.user.mustChangePassword) {
		throw new ApiProblem(403, API_ERROR_CODES.PASSWORD_CHANGE_REQUIRED);
	}
	if (!hasPermission(session.user.membership, permission)) {
		throw new ApiProblem(403, API_ERROR_CODES.FORBIDDEN);
	}
	return session;
}
