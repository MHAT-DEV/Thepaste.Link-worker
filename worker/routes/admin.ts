import { API_ERROR_CODES } from '../../src/shared/api';
import {
	ADMIN_BOOTSTRAP_HEADER,
	ADMIN_RATE_LIMITS,
	ADMIN_USER_SEARCH_MAX_LENGTH,
	isAdminMembershipAction,
	type AdminAuditListData,
	type AdminMembershipUpdateData,
	type AdminStatusData,
	type AdminUserListData,
	type AdminUserSummary,
} from '../../src/shared/admin';
import { PERMISSIONS } from '../../src/shared/permissions';
import {
	memberTierFromRole,
	MODERATOR_STORED_ROLE,
	type MemberTier,
} from '../../src/shared/membership';
import { deriveRequestSignals } from '../abuse/signals';
import { requireAdminSession } from '../admin/auth';
import { queryAdminAnalytics } from '../analytics/query';
import { runAnalyticsMaintenanceIfDue } from '../analytics/service';
import { analyticsWindowFromUrl } from './analytics';
import {
	claimInitialAdminCredentials,
	getAdminBootstrapStatus,
} from '../admin/bootstrap';
import { validateCsrf } from '../auth/csrf';
import { enforceFixedWindowRateLimit } from '../auth/rateLimit';
import { ApiProblem, methodNotAllowed, validationProblem } from '../http/problem';
import { successResponse } from '../http/response';
import { readJsonBody, VALIDATION_CODES } from '../http/validation';

export interface AdminBootstrapCredentialsData {
	username: string;
	email: string;
	password: string;
	mustChangePassword: true;
}

interface AdminUserRow {
	id: string;
	username: string;
	email: string;
	created_at: string;
	role: string | null;
}

const ADMIN_USER_LIST_LIMIT = 50;

function toAdminUserSummary(row: AdminUserRow, actorUserId: string): AdminUserSummary {
	return {
		id: row.id,
		username: row.username,
		email: row.email,
		membership: memberTierFromRole(row.role),
		isSelf: row.id === actorUserId,
		createdAt: row.created_at,
	};
}

function parseSearchQuery(request: Request): string {
	const query = (new URL(request.url).searchParams.get('q') ?? '').trim();
	if (query.length > ADMIN_USER_SEARCH_MAX_LENGTH) {
		throw validationProblem([
			{
				path: 'q',
				code: VALIDATION_CODES.TOO_LONG,
				params: { max: ADMIN_USER_SEARCH_MAX_LENGTH },
			},
		]);
	}
	return query;
}

async function handleBootstrapClaim(
	request: Request,
	env: Env,
	requestId: string,
): Promise<Response> {
	const { ipKey } = await deriveRequestSignals(request, env);
	await enforceFixedWindowRateLimit(
		env.DB,
		`admin_bootstrap_claim:ip:${ipKey}`,
		'admin_bootstrap_claim',
		ADMIN_RATE_LIMITS.bootstrapClaim,
	);
	const supplied = request.headers.get(ADMIN_BOOTSTRAP_HEADER) ?? '';
	const credentials = await claimInitialAdminCredentials(env, supplied);
	const data: AdminBootstrapCredentialsData = {
		...credentials,
		mustChangePassword: true,
	};
	return successResponse(data, requestId, {
		headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache' },
	});
}

async function handleAdminStatus(
	request: Request,
	env: Env,
	requestId: string,
): Promise<Response> {
	await requireAdminSession(request, env);
	const data: AdminStatusData = {
		role: 'admin',
		mustChangePassword: false,
		bootstrap: await getAdminBootstrapStatus(env.DB),
	};
	return successResponse(data, requestId, {
		headers: { 'Cache-Control': 'no-store' },
	});
}

async function handleAdminUserList(
	request: Request,
	env: Env,
	requestId: string,
): Promise<Response> {
	const identity = await requireAdminSession(request, env, PERMISSIONS.usersRead);
	const query = parseSearchQuery(request);
	const columns = `u.id, u.username, u.email, u.created_at, ur.role`;
	const rows = query
		? await env.DB.prepare(
				`SELECT ${columns}
				 FROM users u
				 LEFT JOIN user_roles ur ON ur.user_id = u.id
				 WHERE instr(lower(u.username), ?) > 0 OR instr(lower(u.email), ?) > 0
				 ORDER BY u.created_at DESC, u.id ASC
				 LIMIT ?`,
			)
				.bind(query.toLowerCase(), query.toLowerCase(), ADMIN_USER_LIST_LIMIT)
				.all<AdminUserRow>()
		: await env.DB.prepare(
				`SELECT ${columns}
				 FROM users u
				 LEFT JOIN user_roles ur ON ur.user_id = u.id
				 ORDER BY u.created_at DESC, u.id ASC
				 LIMIT ?`,
			)
				.bind(ADMIN_USER_LIST_LIMIT)
				.all<AdminUserRow>();
	const data: AdminUserListData = {
		users: (rows.results ?? []).map((row) => toAdminUserSummary(row, identity.userId)),
		query,
	};
	return successResponse(data, requestId, { headers: { 'Cache-Control': 'no-store' } });
}

async function readMembershipAction(request: Request) {
	const body = await readJsonBody(request, { maxBytes: 4 * 1024 });
	const action =
		typeof body === 'object' && body !== null && !Array.isArray(body)
			? (body as Record<string, unknown>).action
			: undefined;
	if (!isAdminMembershipAction(action)) {
		throw validationProblem([
			{ path: 'action', code: VALIDATION_CODES.UNSUPPORTED_STATUS },
		]);
	}
	return action;
}

async function handleAdminMembershipUpdate(
	request: Request,
	env: Env,
	requestId: string,
	targetUserId: string,
): Promise<Response> {
	validateCsrf(request);
	const identity = await requireAdminSession(request, env, PERMISSIONS.usersManageRoles);
	if (targetUserId === identity.userId) {
		throw new ApiProblem(403, API_ERROR_CODES.FORBIDDEN);
	}
	await enforceFixedWindowRateLimit(
		env.DB,
		`admin_role_change:user:${identity.userId}`,
		'admin_role_change',
		ADMIN_RATE_LIMITS.roleChange,
	);
	const action = await readMembershipAction(request);

	const target = await env.DB.prepare(
		`SELECT u.id, ur.role
		 FROM users u
		 LEFT JOIN user_roles ur ON ur.user_id = u.id
		 WHERE u.id = ?
		 LIMIT 1`,
	)
		.bind(targetUserId)
		.first<{ id: string; role: string | null }>();
	if (!target) throw new ApiProblem(404, API_ERROR_CODES.ADMIN_USER_NOT_FOUND);
	if (target.role === 'admin') {
		throw new ApiProblem(403, API_ERROR_CODES.FORBIDDEN);
	}

	const now = new Date().toISOString();
	const oldTier: MemberTier = memberTierFromRole(target.role);
	const nextTier: MemberTier = action === 'promote' ? 'mod' : 'free';
	let changed = false;

	if (oldTier !== nextTier) {
		const auditId = crypto.randomUUID();
		const details = JSON.stringify({
			oldRole: oldTier,
			newRole: nextTier,
			storedRole: action === 'promote' ? MODERATOR_STORED_ROLE : null,
			action,
		});
		const results =
			action === 'promote'
				? await env.DB.batch([
						env.DB.prepare(
							`INSERT INTO user_roles (user_id, role, created_at)
							 SELECT ?, ?, ?
							 WHERE NOT EXISTS (
								SELECT 1 FROM user_roles WHERE user_id = ?
							 )`,
						).bind(targetUserId, MODERATOR_STORED_ROLE, now, targetUserId),
						env.DB.prepare(
							`INSERT INTO security_audit_events
								(id, event_type, actor_user_id, target_user_id, details, created_at)
							 SELECT ?, 'membership_promoted', ?, ?, ?, ?
							 WHERE EXISTS (
								SELECT 1 FROM user_roles WHERE user_id = ? AND role = ?
							 )`,
						).bind(
							auditId,
							identity.userId,
							targetUserId,
							details,
							now,
							targetUserId,
							MODERATOR_STORED_ROLE,
						),
					])
				: await env.DB.batch([
						env.DB.prepare(
							`DELETE FROM user_roles WHERE user_id = ? AND role = ?`,
						).bind(targetUserId, MODERATOR_STORED_ROLE),
						env.DB.prepare(
							`INSERT INTO security_audit_events
								(id, event_type, actor_user_id, target_user_id, details, created_at)
							 SELECT ?, 'membership_demoted', ?, ?, ?, ?
							 WHERE NOT EXISTS (
								SELECT 1 FROM user_roles WHERE user_id = ?
							 )`,
						).bind(auditId, identity.userId, targetUserId, details, now, targetUserId),
					]);
		changed = (results[0]?.meta.changes ?? 0) > 0;
	}

	const currentRole = await env.DB.prepare(
		'SELECT role FROM user_roles WHERE user_id = ? LIMIT 1',
	)
		.bind(targetUserId)
		.first<{ role: string }>();
	const data: AdminMembershipUpdateData = {
		userId: targetUserId,
		membership: memberTierFromRole(currentRole?.role),
		changed,
	};
	return successResponse(data, requestId, { headers: { 'Cache-Control': 'no-store' } });
}

async function handleAdminAuditList(
	request: Request,
	env: Env,
	requestId: string,
): Promise<Response> {	await requireAdminSession(request, env, PERMISSIONS.auditRead);
	const rows = await env.DB.prepare(
		`SELECT e.id, e.event_type, e.details, e.created_at,
			actor.username AS actor_username,
			target.username AS target_username
		 FROM security_audit_events e
		 LEFT JOIN users actor ON actor.id = e.actor_user_id
		 LEFT JOIN users target ON target.id = e.target_user_id
		 ORDER BY e.created_at DESC, e.id DESC
		 LIMIT 100`,
	).all<{
		id: string;
		event_type: string;
		details: string | null;
		created_at: string;
		actor_username: string | null;
		target_username: string | null;
	}>();
	const data: AdminAuditListData = {
		events: (rows.results ?? []).map((row) => ({
			id: row.id,
			eventType: row.event_type,
			actorUsername: row.actor_username,
			targetUsername: row.target_username,
			details: row.details,
			createdAt: row.created_at,
		})),
	};
	return successResponse(data, requestId, { headers: { 'Cache-Control': 'no-store' } });
}

async function handleAdminAnalytics(
	request: Request,
	env: Env,
	requestId: string,
): Promise<Response> {
	await requireAdminSession(request, env, PERMISSIONS.systemRead);
	const window = analyticsWindowFromUrl(new URL(request.url));
	// Opportunistic retention pass: the deployment has no Cron Trigger, so
	// aggregate-and-prune runs at most once a day. Failures are swallowed by
	// the helper and never block the report.
	await runAnalyticsMaintenanceIfDue(env.DB);
	const data = await queryAdminAnalytics(env.DB, window);
	return successResponse(data, requestId, { headers: { 'Cache-Control': 'no-store' } });
}

export async function handleAdminRequest(
	request: Request,
	env: Env,
	requestId: string,
	pathname: string,
): Promise<Response | null> {
	if (!pathname.startsWith('/api/admin/')) return null;

	if (pathname === '/api/admin/bootstrap/claim') {
		if (request.method !== 'POST') throw methodNotAllowed(['POST']);
		return handleBootstrapClaim(request, env, requestId);
	}

	if (pathname === '/api/admin/status') {
		if (request.method !== 'GET') throw methodNotAllowed(['GET']);
		return handleAdminStatus(request, env, requestId);
	}

	if (pathname === '/api/admin/users') {
		if (request.method !== 'GET') throw methodNotAllowed(['GET']);
		return handleAdminUserList(request, env, requestId);
	}

	if (pathname === '/api/admin/audit') {
		if (request.method !== 'GET') throw methodNotAllowed(['GET']);
		return handleAdminAuditList(request, env, requestId);
	}

	if (pathname === '/api/admin/analytics') {
		if (request.method !== 'GET') throw methodNotAllowed(['GET']);
		return handleAdminAnalytics(request, env, requestId);
	}

	const membershipMatch = /^\/api\/admin\/users\/([^/]+)\/membership$/.exec(pathname);
	if (membershipMatch) {
		if (request.method !== 'PATCH') throw methodNotAllowed(['PATCH']);
		let targetUserId: string;
		try {
			targetUserId = decodeURIComponent(membershipMatch[1] ?? '');
		} catch {
			throw new ApiProblem(404, API_ERROR_CODES.ADMIN_USER_NOT_FOUND);
		}
		return handleAdminMembershipUpdate(request, env, requestId, targetUserId);
	}

	throw new ApiProblem(404, API_ERROR_CODES.API_NOT_FOUND);
}
