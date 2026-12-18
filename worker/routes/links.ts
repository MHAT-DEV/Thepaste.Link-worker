import { API_ERROR_CODES } from '../../src/shared/api';
import {
	LINK_SEARCH_MAX_LENGTH,
	type DeleteLinkData,
	type LinkListData,
	type LinkQuotaData,
} from '../../src/shared/links';
import { cookieHeaders } from '../auth/cookies';
import { ApiProblem, methodNotAllowed, validationProblem } from '../http/problem';
import { successResponse } from '../http/response';
import { readJsonBody, VALIDATION_CODES } from '../http/validation';
import { principalCookies, resolveLinkPrincipal } from '../links/identity';
import { markGuestIdentityActivity } from '../abuse/service';
import { enforceLinkRateLimit } from '../links/rateLimit';
import {
	createShortLink,
	deleteShortLink,
	getQuotaInfo,
	getShortLinkById,
	listShortLinks,
	updateShortLink,
} from '../links/service';
import { parseCreateLinkPayload, parseUpdateLinkPayload } from '../links/validation';
import { validateCsrf } from '../auth/csrf';

const LINK_JSON_MAX_BYTES = 16 * 1024;

function parseSearchTerm(url: URL): string | undefined {
	const raw = url.searchParams.get('q');
	if (raw === null) return undefined;
	const trimmed = raw.trim();
	if (trimmed.length > LINK_SEARCH_MAX_LENGTH) {
		throw validationProblem([
			{ path: 'q', code: VALIDATION_CODES.TOO_LONG, params: { max: LINK_SEARCH_MAX_LENGTH } },
		]);
	}
	return trimmed;
}

async function handleCreate(
	request: Request,
	env: Env,
	requestId: string,
	origin: string,
): Promise<Response> {
	validateCsrf(request);
	const payload = parseCreateLinkPayload(await readJsonBody(request, { maxBytes: LINK_JSON_MAX_BYTES }));
	const principal = await resolveLinkPrincipal(env.DB, request, { env });
	await enforceLinkRateLimit(env.DB, 'create', principal, request, env);
	const data = await createShortLink(env.DB, principal, payload, origin);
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
	origin: string,
	url: URL,
): Promise<Response> {
	const search = parseSearchTerm(url);
	const principal = await resolveLinkPrincipal(env.DB, request, { env });
	const links = await listShortLinks(env.DB, principal, origin, search ? { search } : {});
	const data: LinkListData = { links };
	return successResponse(data, requestId, {
		headers: cookieHeaders(principalCookies(principal)),
	});
}

async function handleQuota(
	request: Request,
	env: Env,
	requestId: string,
): Promise<Response> {
	const principal = await resolveLinkPrincipal(env.DB, request, { env });
	const data: LinkQuotaData = await getQuotaInfo(env.DB, principal);
	return successResponse(data, requestId, {
		headers: cookieHeaders(principalCookies(principal)),
	});
}

async function handleGetOne(
	request: Request,
	env: Env,
	requestId: string,
	id: string,
	origin: string,
): Promise<Response> {
	const principal = await resolveLinkPrincipal(env.DB, request, { env });
	const data = await getShortLinkById(env.DB, principal, id, origin);
	return successResponse(data, requestId, {
		headers: cookieHeaders(principalCookies(principal)),
	});
}

async function handleUpdate(
	request: Request,
	env: Env,
	requestId: string,
	id: string,
	origin: string,
): Promise<Response> {
	validateCsrf(request);
	const payload = parseUpdateLinkPayload(await readJsonBody(request, { maxBytes: LINK_JSON_MAX_BYTES }));
	const principal = await resolveLinkPrincipal(env.DB, request, { env });
	await enforceLinkRateLimit(env.DB, 'mutate', principal, request, env);
	const data = await updateShortLink(env.DB, principal, id, payload, origin);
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
	await enforceLinkRateLimit(env.DB, 'mutate', principal, request, env);
	await deleteShortLink(env.DB, principal, id);
	const data: DeleteLinkData = { deleted: true, id };
	return successResponse(data, requestId, {
		headers: cookieHeaders(principalCookies(principal)),
	});
}

export async function handleLinksRequest(
	request: Request,
	env: Env,
	requestId: string,
	pathname: string,
): Promise<Response | null> {
	if (pathname !== '/api/links' && !pathname.startsWith('/api/links/')) {
		return null;
	}

	const url = new URL(request.url);
	const origin = url.origin;

	if (pathname === '/api/links') {
		if (request.method === 'POST') return handleCreate(request, env, requestId, origin);
		if (request.method === 'GET') return handleList(request, env, requestId, origin, url);
		throw methodNotAllowed(['GET', 'POST']);
	}

	if (pathname === '/api/links/quota') {
		if (request.method !== 'GET') throw methodNotAllowed(['GET']);
		return handleQuota(request, env, requestId);
	}

	const id = pathname.slice('/api/links/'.length);
	if (id.length === 0 || id.includes('/') || id.length > 128) {
		throw new ApiProblem(404, API_ERROR_CODES.LINK_NOT_FOUND);
	}

	switch (request.method) {
		case 'GET':
			return handleGetOne(request, env, requestId, id, origin);
		case 'PATCH':
			return handleUpdate(request, env, requestId, id, origin);
		case 'DELETE':
			return handleDelete(request, env, requestId, id);
		default:
			throw methodNotAllowed(['GET', 'PATCH', 'DELETE']);
	}
}
