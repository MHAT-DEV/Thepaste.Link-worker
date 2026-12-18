import {
	AUTH_COOKIE_NAMES,
	type AuthAnonymousData,
	type AuthLogoutData,
	type AuthMeSessionData,
	type AuthPasswordChangeData,
	type AuthSessionData,
} from '../../src/shared/auth';
import { API_ERROR_CODES } from '../../src/shared/api';
import { ApiProblem, methodNotAllowed } from '../http/problem';
import { successResponse } from '../http/response';
import { readJsonBody } from '../http/validation';
import {
	cookieHeaders,
	readCookie,
	serializeClearedSessionCookie,
	serializeSessionCookie,
} from '../auth/cookies';
import {
	createFreshCsrfToken,
	ensureCsrfToken,
	validateCsrf,
} from '../auth/csrf';
import { hashPassword, needsPasswordRehash, verifyPassword } from '../auth/password';
import {
	accountRateLimitKey,
	clientIpRateLimitKey,
	enforceRateLimit,
	identifierRateLimitKey,
} from '../auth/rateLimit';
import {
	createSession,
	lookupSession,
	revokeAllSessions,
	revokeOtherSessions,
	revokeSessionByRequest,
} from '../auth/sessions';
import {
	createUser,
	findUserByEmail,
	findUserByIdentifier,
	findUserByUsername,
	isBioUsernameReserved,
	toAuthUser,
	updateLastLogin,
	updateUserPassword,
} from '../auth/users';
import { findMembershipForUser } from '../auth/roles';
import {
	parseLoginPayload,
	parsePasswordChangePayload,
	parseRegisterPayload,
} from '../auth/validation';
import {
	handleDeleteAccountAvatar,
	handleGetAccountAvatar,
	handleUploadAccountAvatar,
} from '../account/avatar';
import { recordSecurityAuditEvent } from '../admin/audit';

/**
 * Valid PBKDF2 hash used only to equalize work when a login identifier does
 * not exist. It never matches any real account.
 */
const DUMMY_PASSWORD_HASH =
	'pbkdf2_sha256$100000$zODswzE-o-5pFyFM1tHWtA$YC1eRYK7QNcfga1dskJNIB8KntLoR6Ue-K26wGvF0uw';

async function handleRegister(request: Request, env: Env, requestId: string): Promise<Response> {
	validateCsrf(request);
	const payload = parseRegisterPayload(await readJsonBody(request));

	await enforceRateLimit(env.DB, clientIpRateLimitKey('register', request), 'register');

	if (
		(await findUserByUsername(env.DB, payload.username)) ||
		(await isBioUsernameReserved(env.DB, payload.username))
	) {
		throw new ApiProblem(409, API_ERROR_CODES.USERNAME_TAKEN);
	}
	if (await findUserByEmail(env.DB, payload.email)) {
		throw new ApiProblem(409, API_ERROR_CODES.EMAIL_TAKEN);
	}

	const passwordHash = await hashPassword(payload.password);
	const now = new Date().toISOString();
	const user = await createUser(env.DB, {
		id: crypto.randomUUID(),
		username: payload.username,
		email: payload.email,
		passwordHash,
		now,
	});
	const session = await createSession(env.DB, user.id);
	const csrf = createFreshCsrfToken();

	const data: AuthSessionData = { user, expiresAt: session.expiresAt };
	return successResponse(data, requestId, {
		status: 201,
		headers: cookieHeaders([serializeSessionCookie(session.token), csrf.cookie]),
	});
}

async function handleLogin(request: Request, env: Env, requestId: string): Promise<Response> {
	validateCsrf(request);
	const payload = parseLoginPayload(await readJsonBody(request));

	await enforceRateLimit(env.DB, clientIpRateLimitKey('login', request), 'login');
	await enforceRateLimit(
		env.DB,
		await identifierRateLimitKey('login', payload.identifier),
		'login',
	);

	const row = await findUserByIdentifier(env.DB, payload.identifier);
	if (!row) {
		// Perform equivalent PBKDF2 work so missing accounts are not obviously faster.
		await verifyPassword(payload.password, DUMMY_PASSWORD_HASH);
		throw new ApiProblem(401, API_ERROR_CODES.INVALID_CREDENTIALS);
	}
	await enforceRateLimit(env.DB, accountRateLimitKey('login', row.id), 'login');

	const passwordValid = await verifyPassword(payload.password, row.password_hash);
	if (!passwordValid) {
		throw new ApiProblem(401, API_ERROR_CODES.INVALID_CREDENTIALS);
	}
	if (row.status !== 'active') {
		throw new ApiProblem(403, API_ERROR_CODES.ACCOUNT_DISABLED);
	}

	const now = new Date().toISOString();
	if (needsPasswordRehash(row.password_hash)) {
		const rehashed = await hashPassword(payload.password);
		await env.DB
			.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
			.bind(rehashed, now, row.id)
			.run();
	}
	await updateLastLogin(env.DB, row.id, now);

	const session = await createSession(env.DB, row.id);
	const csrf = createFreshCsrfToken();
	const data: AuthSessionData = {
		user: toAuthUser(row, await findMembershipForUser(env.DB, row.id)),
		expiresAt: session.expiresAt,
	};
	return successResponse(data, requestId, {
		headers: cookieHeaders([serializeSessionCookie(session.token), csrf.cookie]),
	});
}

async function handleLogout(request: Request, env: Env, requestId: string): Promise<Response> {
	validateCsrf(request);
	const now = new Date().toISOString();
	await revokeSessionByRequest(env.DB, request, now);
	const csrf = createFreshCsrfToken();
	const data: AuthLogoutData = { loggedOut: true };
	return successResponse(data, requestId, {
		headers: cookieHeaders([serializeClearedSessionCookie(), csrf.cookie]),
	});
}

async function handleMe(request: Request, env: Env, requestId: string): Promise<Response> {
	const hasSessionCookie = readCookie(request, AUTH_COOKIE_NAMES.session) !== null;
	const lookup = await lookupSession(env.DB, request);
	const csrf = ensureCsrfToken(request);

	if (lookup.status === 'active') {
		const cookies: string[] = [];
		if (csrf.cookie) cookies.push(csrf.cookie);
		const data: AuthMeSessionData = {
			authenticated: true,
			user: lookup.user,
			expiresAt: lookup.expiresAt,
		};
		return successResponse(data, requestId, { headers: cookieHeaders(cookies) });
	}

	const cookies: string[] = [];
	if (hasSessionCookie) cookies.push(serializeClearedSessionCookie());
	if (csrf.cookie) cookies.push(csrf.cookie);
	const headers = cookieHeaders(cookies);

	if (lookup.status === 'disabled') {
		throw new ApiProblem(403, API_ERROR_CODES.ACCOUNT_DISABLED, { headers });
	}
	if (!hasSessionCookie) {
		// A visitor without any session cookie is anonymous, not rejected.
		const data: AuthAnonymousData = { authenticated: false, user: null };
		return successResponse(data, requestId, { headers });
	}
	throw new ApiProblem(401, API_ERROR_CODES.UNAUTHENTICATED, { headers });
}

async function handlePasswordChange(request: Request, env: Env, requestId: string): Promise<Response> {
	validateCsrf(request);
	const lookup = await lookupSession(env.DB, request);

	if (lookup.status === 'disabled') {
		throw new ApiProblem(403, API_ERROR_CODES.ACCOUNT_DISABLED, {
			headers: cookieHeaders([serializeClearedSessionCookie()]),
		});
	}
	if (lookup.status !== 'active') {
		const hasSessionCookie = readCookie(request, AUTH_COOKIE_NAMES.session) !== null;
		throw new ApiProblem(
			401,
			API_ERROR_CODES.UNAUTHENTICATED,
			hasSessionCookie ? { headers: cookieHeaders([serializeClearedSessionCookie()]) } : {},
		);
	}

	const payload = parsePasswordChangePayload(await readJsonBody(request));
	const user = await env.DB
		.prepare('SELECT password_hash FROM users WHERE id = ? LIMIT 1')
		.bind(lookup.user.id)
		.first<{ password_hash: string }>();
	if (!user) {
		throw new ApiProblem(401, API_ERROR_CODES.UNAUTHENTICATED);
	}
	const currentValid = await verifyPassword(payload.currentPassword, user.password_hash);
	if (!currentValid) {
		throw new ApiProblem(400, API_ERROR_CODES.CURRENT_PASSWORD_INCORRECT);
	}

	const passwordHash = await hashPassword(payload.newPassword);
	const now = new Date().toISOString();
	await updateUserPassword(env.DB, lookup.user.id, passwordHash, now);

	const mandatoryChange = lookup.user.mustChangePassword;
	const revoked = mandatoryChange
		? await revokeAllSessions(env.DB, lookup.user.id, now)
		: await revokeOtherSessions(env.DB, lookup.user.id, lookup.sessionId, now);
	const revokedOtherSessions = mandatoryChange ? Math.max(0, revoked - 1) : revoked;

	await recordSecurityAuditEvent(env.DB, {
		eventType: mandatoryChange ? 'mandatory_password_changed' : 'password_changed',
		actorUserId: lookup.user.id,
		targetUserId: lookup.user.id,
		details: { sessionsRevoked: revoked },
	});

	const data: AuthPasswordChangeData = { passwordChanged: true, revokedOtherSessions };
	return successResponse(data, requestId, {
		...(mandatoryChange
			? { headers: cookieHeaders([serializeClearedSessionCookie()]) }
			: {}),
	});
}

export async function handleAuthRequest(
	request: Request,
	env: Env,
	requestId: string,
	pathname: string,
): Promise<Response | null> {
	switch (pathname) {
		case '/api/auth/register':
			if (request.method !== 'POST') throw methodNotAllowed(['POST']);
			return handleRegister(request, env, requestId);
		case '/api/auth/login':
			if (request.method !== 'POST') throw methodNotAllowed(['POST']);
			return handleLogin(request, env, requestId);
		case '/api/auth/logout':
			if (request.method !== 'POST') throw methodNotAllowed(['POST']);
			return handleLogout(request, env, requestId);
		case '/api/auth/me':
			if (request.method !== 'GET') throw methodNotAllowed(['GET']);
			return handleMe(request, env, requestId);
		case '/api/auth/password':
			if (request.method !== 'POST') throw methodNotAllowed(['POST']);
			return handlePasswordChange(request, env, requestId);
		case '/api/auth/avatar':
			switch (request.method) {
				case 'GET':
				case 'HEAD':
					return handleGetAccountAvatar(request, env, requestId);
				case 'PUT':
					return handleUploadAccountAvatar(request, env, requestId);
				case 'DELETE':
					return handleDeleteAccountAvatar(request, env, requestId);
				default:
					throw methodNotAllowed(['GET', 'HEAD', 'PUT', 'DELETE']);
			}
		default:
			return null;
	}
}
