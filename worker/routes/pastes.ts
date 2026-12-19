import { API_ERROR_CODES } from '../../src/shared/api';
import { validateCsrf } from '../auth/csrf';
import { cookieHeaders } from '../auth/cookies';
import { ApiProblem, methodNotAllowed, validationProblem } from '../http/problem';
import { successResponse } from '../http/response';
import { readJsonBody, VALIDATION_CODES } from '../http/validation';
import { principalCookies, resolveLinkPrincipal } from '../links/identity';
import { enforceGuestCreationRestriction, markGuestIdentityActivity } from '../abuse/service';
import {
	PASTE_ID_PATTERN,
	PASTE_LIMITS,
	PASTE_MAX_JSON_BYTES,
	type DeletePasteData,
	type PasteListData,
} from '../../src/shared/pastes';
import { resolveExistingPastePrincipal } from '../pastes/identity';
import { enforcePasteRateLimit } from '../pastes/rateLimit';
import {
	enforcePasswordAttemptLimit,
	invalidPasswordProblem,
	issueAccessGrant,
	verifyItemPassword,
} from '../access/password';
import { ACCESS_GRANT_TTL_SECONDS, isUnlockInput } from '../../src/shared/password';
import {
	createPaste,
	deletePaste,
	findPasteAccessTarget,
	getPasteById,
	listOwnedPastes,
	updatePaste,
} from '../pastes/service';
import { parseCreatePastePayload, parseUpdatePastePayload } from '../pastes/validation';
import { recordAnalyticsEvent } from '../analytics/service';

function parseSearchTerm(url: URL): string | undefined {
	const raw = url.searchParams.get('q');
	if (raw === null) return undefined;
	const trimmed = raw.trim();
	if (trimmed.length > PASTE_LIMITS.searchMaxLength) {
		throw validationProblem([
			{
				path: 'q',
				code: VALIDATION_CODES.TOO_LONG,
				params: { max: PASTE_LIMITS.searchMaxLength },
			},
		]);
	}
	return trimmed;
}

function parsePasteId(segment: string): string {
	if (!PASTE_ID_PATTERN.test(segment)) {
		throw new ApiProblem(404, API_ERROR_CODES.PASTE_NOT_FOUND);
	}
	return segment;
}

async function handleCreate(
	request: Request,
	env: Env,
	requestId: string,
): Promise<Response> {
	validateCsrf(request);
	const principal = await resolveLinkPrincipal(env.DB, request, { env });
	await enforceGuestCreationRestriction(env.DB, request, env, principal.guestKeyHash);
	const body = await readJsonBody(request, { maxBytes: PASTE_MAX_JSON_BYTES });
	const payload = parseCreatePastePayload(body, {
		accountType: principal.accountType,
		membership: principal.membership ?? 'free',
	});
	await enforcePasteRateLimit(env.DB, 'create', principal, request, env);
	const data = await createPaste(env.DB, principal, payload);
	await markGuestIdentityActivity(env.DB, principal);
	return successResponse(data, requestId, {
		status: 201,
		headers: cookieHeaders(principalCookies(principal)),
	});
}

async function handleList(
	request: Request,
	env: Env,
	requestId: string,
	url: URL,
): Promise<Response> {
	const search = parseSearchTerm(url);
	const principal = await resolveLinkPrincipal(env.DB, request, { env });
	const pastes = await listOwnedPastes(env.DB, principal, search ? { search } : {});
	const data: PasteListData = { accountType: principal.accountType, pastes };
	return successResponse(data, requestId, {
		headers: cookieHeaders(principalCookies(principal)),
	});
}

async function handleGetOne(
	request: Request,
	env: Env,
	requestId: string,
	id: string,
): Promise<Response> {
	const principal = await resolveExistingPastePrincipal(env.DB, request);
	const view: { scope: { ownerUserId: string | null; guestKeyHash: string | null } | null } = {
		scope: null,
	};
	const data = await getPasteById(env.DB, principal, id, Date.now(), {
		request,
		onView: (scope) => {
			view.scope = scope;
		},
	});
	if (view.scope) {
		await recordAnalyticsEvent(env.DB, env, request, {
			eventType: 'view',
			contentType: 'paste',
			contentId: data.id,
			ownerUserId: view.scope.ownerUserId,
			guestKeyHash: view.scope.guestKeyHash,
		});
	}
	return successResponse(data, requestId, {
		headers: {
			// Private and owner-scoped responses must never be stored by shared caches.
			'Cache-Control': data.visibility === 'private' ? 'private, no-store' : 'no-store',
		},
	});
}

async function handleUpdate(
	request: Request,
	env: Env,
	requestId: string,
	id: string,
): Promise<Response> {
	validateCsrf(request);
	const principal = await resolveLinkPrincipal(env.DB, request, { env });
	const body = await readJsonBody(request, { maxBytes: PASTE_MAX_JSON_BYTES });
	const payload = parseUpdatePastePayload(body, {
		accountType: principal.accountType,
		membership: principal.membership ?? 'free',
	});
	await enforcePasteRateLimit(env.DB, 'mutate', principal, request, env);
	const data = await updatePaste(env.DB, principal, id, payload);
	return successResponse(data, requestId, {
		headers: cookieHeaders(principalCookies(principal)),
	});
}

async function handleDelete(
	request: Request,
	env: Env,
	requestId: string,
	id: string,
): Promise<Response> {
	validateCsrf(request);
	const principal = await resolveLinkPrincipal(env.DB, request, { env });
	await enforcePasteRateLimit(env.DB, 'mutate', principal, request, env);
	await deletePaste(env.DB, principal, id);
	const data: DeletePasteData = { deleted: true, id };
	return successResponse(data, requestId, {
		headers: cookieHeaders(principalCookies(principal)),
	});
}

async function handleUnlockPaste(
	request: Request,
	env: Env,
	requestId: string,
	id: string,
): Promise<Response> {
	const principal = await resolveExistingPastePrincipal(env.DB, request);
	const target = await findPasteAccessTarget(env.DB, principal, id);
	const body = await readJsonBody(request, { maxBytes: PASTE_MAX_JSON_BYTES });
	if (!isUnlockInput(body) || body.password.length === 0 || body.password.length > 128) {
		throw validationProblem([{ path: 'password', code: VALIDATION_CODES.REQUIRED }]);
	}
	if (target.passwordHash === null) {
		return successResponse(
			{ unlocked: true, expiresInSeconds: ACCESS_GRANT_TTL_SECONDS },
			requestId,
		);
	}
	await enforcePasswordAttemptLimit(env.DB, { itemType: 'paste', itemId: target.id }, request);
	const valid = await verifyItemPassword(body.password, target.passwordHash);
	if (!valid) throw invalidPasswordProblem();
	const cookie = await issueAccessGrant(
		env.DB,
		{ itemType: 'paste', itemId: target.id },
		target.passwordVersion,
	);
	return successResponse(
		{ unlocked: true, expiresInSeconds: ACCESS_GRANT_TTL_SECONDS },
		requestId,
		{ headers: cookieHeaders([cookie]) },
	);
}

export async function handlePastesRequest(
	request: Request,
	env: Env,
	requestId: string,
	pathname: string,
): Promise<Response | null> {
	if (pathname !== '/api/pastes' && !pathname.startsWith('/api/pastes/')) {
		return null;
	}

	const url = new URL(request.url);
	if (pathname === '/api/pastes') {
		if (request.method === 'POST') return handleCreate(request, env, requestId);
		if (request.method === 'GET') return handleList(request, env, requestId, url);
		throw methodNotAllowed(['GET', 'POST']);
	}

	const rest = pathname.slice('/api/pastes/'.length);
	if (rest.endsWith('/unlock')) {
		if (request.method !== 'POST') throw methodNotAllowed(['POST']);
		const unlockId = parsePasteId(rest.slice(0, -'/unlock'.length));
		return handleUnlockPaste(request, env, requestId, unlockId);
	}
	const id = parsePasteId(rest);
	switch (request.method) {
		case 'GET':
			return handleGetOne(request, env, requestId, id);
		case 'PATCH':
			return handleUpdate(request, env, requestId, id);
		case 'DELETE':
			return handleDelete(request, env, requestId, id);
		default:
			throw methodNotAllowed(['GET', 'PATCH', 'DELETE']);
	}
}
