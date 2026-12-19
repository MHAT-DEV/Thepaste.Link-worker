import { API_ERROR_CODES } from '../../src/shared/api';
import {
	BIO_AVATAR_MAX_BYTES,
	isBioAvatarType,
	type DeleteBioLinkData,
	type DeleteBioPageData,
} from '../../src/shared/bio';
import { validateCsrf } from '../auth/csrf';
import {
	avatarContentTypeForKey,
	detectAvatarImageType,
} from '../bio/avatar';
import {
	bioOwner,
	bioPrincipalCookies,
	getExistingGuestKeyHash,
	requireClaimMemberId,
	resolveBioPrincipal,
	type BioPrincipal,
} from '../bio/auth';
import { enforceBioRateLimit } from '../bio/rateLimit';
import { enforceGuestCreationRestriction, markGuestIdentityActivity } from '../abuse/service';
import { deriveRequestSignals } from '../abuse/signals';
import { enforceFixedWindowRateLimit } from '../auth/rateLimit';
import { recordAnalyticsEvent } from '../analytics/service';
import { ANALYTICS_RATE_LIMITS } from '../../src/shared/analytics';
import { normalizeDestinationUrl } from '../../src/shared/links';
import {
	claimGuestBioPage,
	createBioLink,
	createBioPage,
	deleteBioLink,
	deleteBioPageForOwner,
	findProtectedBioTarget,
	findPublicBioAvatarTarget,
	findPublicBioLinkTarget,
	getBioPageForOwner,
	getOwnedBioAvatarKey,
	getPublicBioPage,
	listBioLinksForOwner,
	listBioPagesForOwner,
	removeBioAvatar,
	saveBioAvatar,
	updateBioLink,
	updateBioPage,
} from '../bio/service';
import {
	parseCreateBioLinkPayload,
	parseCreateBioPagePayload,
	parseUpdateBioLinkPayload,
	parseUpdateBioPagePayload,
} from '../bio/validation';
import { cookieHeaders } from '../auth/cookies';
import { lookupSession } from '../auth/sessions';
import {
	enforcePasswordAttemptLimit,
	hasValidAccessGrant,
	invalidPasswordProblem,
	issueAccessGrant,
	passwordRequiredProblem,
	verifyItemPassword,
} from '../access/password';
import {
	ACCESS_GRANT_TTL_SECONDS,
	isUnlockInput,
} from '../../src/shared/password';
import { ApiProblem, methodNotAllowed, validationProblem } from '../http/problem';
import { successResponse } from '../http/response';
import { applySecurityHeaders } from '../http/security';
import { readJsonBody, VALIDATION_CODES } from '../http/validation';

const BIO_JSON_MAX_BYTES = 16 * 1024;

async function readBoundedBytes(request: Request, maxBytes: number): Promise<Uint8Array> {
	const reader = request.body?.getReader();
	if (!reader) return new Uint8Array();
	const chunks: Uint8Array[] = [];
	let total = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		if (!value) continue;
		total += value.byteLength;
		if (total > maxBytes) {
			await reader.cancel();
			throw new ApiProblem(413, API_ERROR_CODES.PAYLOAD_TOO_LARGE, {
				params: { maxBytes },
			});
		}
		chunks.push(value);
	}
	const bytes = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return bytes;
}

function decodeSegment(segment: string): string | null {
	if (segment.length === 0 || segment.includes('/')) return null;
	try {
		const decoded = decodeURIComponent(segment);
		return decoded.length > 0 && !decoded.includes('/') ? decoded : null;
	} catch {
		return null;
	}
}

function avatarResponse(object: R2ObjectBody, key: string, requestId: string): Response {
	const contentType = avatarContentTypeForKey(key);
	if (!contentType) throw new ApiProblem(404, API_ERROR_CODES.BIO_NOT_FOUND);
	const headers = new Headers({
		'Content-Type': contentType,
		'Content-Length': String(object.size),
		'Cache-Control': 'no-store',
		'Content-Disposition': 'inline',
	});
	const response = new Response(object.body, { status: 200, headers });
	return applySecurityHeaders(response, 'image', requestId);
}

function principalHeaders(principal: BioPrincipal): Headers {
	return cookieHeaders(bioPrincipalCookies(principal));
}

function rethrowWithPrincipalCookies(error: unknown, principal: BioPrincipal): never {
	if (error instanceof ApiProblem && principal.guestCookie) {
		const headers = new Headers(error.headers);
		headers.append('Set-Cookie', principal.guestCookie);
		throw new ApiProblem(error.status, error.code, {
			params: error.params,
			issues: error.issues,
			headers,
		});
	}
	throw error;
}

async function withPagePrincipal(
	request: Request,
	env: Env,
	pageId: string | null,
): Promise<BioPrincipal> {
	const principal = await resolveBioPrincipal(env.DB, request, { env });
	return { ...principal, pageId };
}

async function handleGetMe(request: Request, env: Env, requestId: string, origin: string, pageId: string | null = null): Promise<Response> {
	const principal = await withPagePrincipal(request, env, pageId);
	try {
		const data = await getBioPageForOwner(env.DB, bioOwner(principal), origin);
		return successResponse(data, requestId, { headers: principalHeaders(principal) });
	} catch (error) {
		rethrowWithPrincipalCookies(error, principal);
	}
}

async function handleCreatePage(
	request: Request,
	env: Env,
	requestId: string,
	origin: string,
	pageId: string | null = null,
): Promise<Response> {
	validateCsrf(request);
	const principal = await withPagePrincipal(request, env, pageId);
	try {
		await enforceGuestCreationRestriction(env.DB, request, env, principal.guestKeyHash);
		const payload = parseCreateBioPagePayload(
			await readJsonBody(request, { maxBytes: BIO_JSON_MAX_BYTES }),
		);
		await enforceBioRateLimit(env.DB, 'page', principal.rateLimitKey, request, env);
		const data = await createBioPage(env.DB, bioOwner(principal), payload, origin);
		await markGuestIdentityActivity(env.DB, principal);
		return successResponse(data, requestId, {
			status: 201,
			headers: principalHeaders(principal),
		});
	} catch (error) {
		rethrowWithPrincipalCookies(error, principal);
	}
}

async function handleUpdatePage(
	request: Request,
	env: Env,
	requestId: string,
	origin: string,
	pageId: string | null = null,
): Promise<Response> {
	validateCsrf(request);
	const principal = await withPagePrincipal(request, env, pageId);
	try {
		const payload = parseUpdateBioPagePayload(
			await readJsonBody(request, { maxBytes: BIO_JSON_MAX_BYTES }),
		);
		await enforceBioRateLimit(env.DB, 'page', principal.rateLimitKey, request, env);
		const data = await updateBioPage(env.DB, bioOwner(principal), payload, origin);
		return successResponse(data, requestId, { headers: principalHeaders(principal) });
	} catch (error) {
		rethrowWithPrincipalCookies(error, principal);
	}
}

async function handleDeletePage(
	request: Request,
	env: Env,
	requestId: string,
	pageId: string | null = null,
): Promise<Response> {
	validateCsrf(request);
	const principal = await withPagePrincipal(request, env, pageId);
	try {
		await enforceBioRateLimit(env.DB, 'page', principal.rateLimitKey, request, env);
		await deleteBioPageForOwner(env.DB, env.BUCKET, bioOwner(principal));
		const data: DeleteBioPageData = { deleted: true };
		return successResponse(data, requestId, { headers: principalHeaders(principal) });
	} catch (error) {
		rethrowWithPrincipalCookies(error, principal);
	}
}

async function handleListPages(
	request: Request,
	env: Env,
	requestId: string,
	origin: string,
): Promise<Response> {
	const principal = await resolveBioPrincipal(env.DB, request, { env });
	try {
		const data = await listBioPagesForOwner(env.DB, bioOwner(principal), origin);
		return successResponse(
			{ accountType: principal.ownerType, ...data },
			requestId,
			{ headers: principalHeaders(principal) },
		);
	} catch (error) {
		rethrowWithPrincipalCookies(error, principal);
	}
}

async function handleClaim(
	request: Request,
	env: Env,
	requestId: string,
	origin: string,
): Promise<Response> {
	validateCsrf(request);
	const userId = await requireClaimMemberId(request, env.DB);
	const session = await lookupSession(env.DB, request);
	const membership = session.status === 'active' ? session.user.membership : 'free';
	const guestKeyHash = await getExistingGuestKeyHash(request);
	await enforceBioRateLimit(env.DB, 'page', `user:${userId}`, request, env);
	const data = await claimGuestBioPage(
		env.DB,
		userId,
		guestKeyHash,
		origin,
		Date.now(),
		membership,
	);
	return successResponse(data, requestId);
}

async function handleListLinks(
	request: Request,
	env: Env,
	requestId: string,
	pageId: string | null = null,
): Promise<Response> {
	const principal = await withPagePrincipal(request, env, pageId);
	try {
		const links = await listBioLinksForOwner(env.DB, bioOwner(principal));
		return successResponse({ links }, requestId, { headers: principalHeaders(principal) });
	} catch (error) {
		rethrowWithPrincipalCookies(error, principal);
	}
}

async function handleCreateLink(
	request: Request,
	env: Env,
	requestId: string,
	pageId: string | null = null,
): Promise<Response> {
	validateCsrf(request);
	const principal = await withPagePrincipal(request, env, pageId);
	try {
		const payload = parseCreateBioLinkPayload(
			await readJsonBody(request, { maxBytes: BIO_JSON_MAX_BYTES }),
		);
		await enforceBioRateLimit(env.DB, 'link', principal.rateLimitKey, request, env);
		const data = await createBioLink(env.DB, bioOwner(principal), payload);
		return successResponse(data, requestId, {
			status: 201,
			headers: principalHeaders(principal),
		});
	} catch (error) {
		rethrowWithPrincipalCookies(error, principal);
	}
}

async function handleUpdateLink(
	request: Request,
	env: Env,
	requestId: string,
	linkId: string,
	pageId: string | null = null,
): Promise<Response> {
	validateCsrf(request);
	const principal = await withPagePrincipal(request, env, pageId);
	try {
		const payload = parseUpdateBioLinkPayload(
			await readJsonBody(request, { maxBytes: BIO_JSON_MAX_BYTES }),
		);
		await enforceBioRateLimit(env.DB, 'link', principal.rateLimitKey, request, env);
		const data = await updateBioLink(env.DB, bioOwner(principal), linkId, payload);
		return successResponse(data, requestId, { headers: principalHeaders(principal) });
	} catch (error) {
		rethrowWithPrincipalCookies(error, principal);
	}
}

async function handleDeleteLink(
	request: Request,
	env: Env,
	requestId: string,
	linkId: string,
	pageId: string | null = null,
): Promise<Response> {
	validateCsrf(request);
	const principal = await withPagePrincipal(request, env, pageId);
	try {
		await enforceBioRateLimit(env.DB, 'link', principal.rateLimitKey, request, env);
		await deleteBioLink(env.DB, bioOwner(principal), linkId);
		const data: DeleteBioLinkData = { deleted: true, id: linkId };
		return successResponse(data, requestId, { headers: principalHeaders(principal) });
	} catch (error) {
		rethrowWithPrincipalCookies(error, principal);
	}
}

async function handleUploadAvatar(
	request: Request,
	env: Env,
	requestId: string,
	origin: string,
	pageId: string | null = null,
): Promise<Response> {
	validateCsrf(request);
	const principal = await withPagePrincipal(request, env, pageId);
	try {
		await enforceBioRateLimit(env.DB, 'avatar', principal.rateLimitKey, request, env);

		const rawType = request.headers.get('content-type');
		const mediaType = rawType?.split(';', 1)[0]?.trim().toLowerCase() ?? '';
		if (!isBioAvatarType(mediaType)) {
			throw new ApiProblem(415, API_ERROR_CODES.UNSUPPORTED_MEDIA_TYPE);
		}

		const declaredLength = request.headers.get('content-length');
		if (declaredLength !== null) {
			const declared = Number(declaredLength);
			if (Number.isFinite(declared) && declared > BIO_AVATAR_MAX_BYTES) {
				throw new ApiProblem(413, API_ERROR_CODES.PAYLOAD_TOO_LARGE, {
					params: { maxBytes: BIO_AVATAR_MAX_BYTES },
				});
			}
		}

		const bytes = await readBoundedBytes(request, BIO_AVATAR_MAX_BYTES);
		if (bytes.byteLength === 0) {
			throw validationProblem([{ path: 'avatar', code: VALIDATION_CODES.INVALID_IMAGE }]);
		}

		const detected = detectAvatarImageType(bytes);
		if (!detected || detected !== mediaType) {
			throw validationProblem([{ path: 'avatar', code: VALIDATION_CODES.INVALID_IMAGE }]);
		}

		const data = await saveBioAvatar(
			env.DB,
			env.BUCKET,
			bioOwner(principal),
			bytes,
			detected,
			origin,
		);
		return successResponse(data, requestId, { headers: principalHeaders(principal) });
	} catch (error) {
		rethrowWithPrincipalCookies(error, principal);
	}
}

async function handleDeleteAvatar(
	request: Request,
	env: Env,
	requestId: string,
	origin: string,
	pageId: string | null = null,
): Promise<Response> {
	validateCsrf(request);
	const principal = await withPagePrincipal(request, env, pageId);
	try {
		await enforceBioRateLimit(env.DB, 'avatar', principal.rateLimitKey, request, env);
		const data = await removeBioAvatar(env.DB, env.BUCKET, bioOwner(principal), origin);
		return successResponse(data, requestId, { headers: principalHeaders(principal) });
	} catch (error) {
		rethrowWithPrincipalCookies(error, principal);
	}
}

async function handleOwnAvatar(
	request: Request,
	env: Env,
	requestId: string,
	pageId: string | null = null,
): Promise<Response> {
	const principal = await withPagePrincipal(request, env, pageId);
	try {
		const key = await getOwnedBioAvatarKey(env.DB, bioOwner(principal));
		if (!key) throw new ApiProblem(404, API_ERROR_CODES.BIO_NOT_FOUND);
		const object = await env.BUCKET.get(key);
		if (!object) throw new ApiProblem(404, API_ERROR_CODES.BIO_NOT_FOUND);
		return avatarResponse(object, key, requestId);
	} catch (error) {
		rethrowWithPrincipalCookies(error, principal);
	}
}

async function handlePublicAvatar(
	request: Request,
	env: Env,
	requestId: string,
	segment: string,
): Promise<Response> {
	const username = decodeSegment(segment);
	if (!username) throw new ApiProblem(404, API_ERROR_CODES.BIO_NOT_FOUND);
	const target = await findPublicBioAvatarTarget(env.DB, username);
	if (!target) throw new ApiProblem(404, API_ERROR_CODES.BIO_NOT_FOUND);
	const session = await lookupSession(env.DB, request);
	const viewerId = session.status === 'active' ? session.user.id : null;
	const isOwner = target.ownerUserId !== null && target.ownerUserId === viewerId;
	if (target.passwordHash !== null && !isOwner) {
		const authorized = await hasValidAccessGrant(
			env.DB,
			request,
			{ itemType: target.itemType, itemId: target.itemId },
			target.passwordVersion,
		);
		if (!authorized) throw passwordRequiredProblem();
	}
	if (!target.avatarKey) throw new ApiProblem(404, API_ERROR_CODES.BIO_NOT_FOUND);
	const object = await env.BUCKET.get(target.avatarKey);
	if (!object) throw new ApiProblem(404, API_ERROR_CODES.BIO_NOT_FOUND);
	return avatarResponse(object, target.avatarKey, requestId);
}

async function handlePublicProfile(
	request: Request,
	env: Env,
	requestId: string,
	segment: string,
	origin: string,
): Promise<Response> {
	const username = decodeSegment(segment);
	if (!username) throw new ApiProblem(404, API_ERROR_CODES.BIO_NOT_FOUND);
	const session = await lookupSession(env.DB, request);
	const viewerId = session.status === 'active' ? session.user.id : null;
	const view: {
		info: { pageId: string; ownerUserId: string | null; guestKeyHash: string | null } | null;
	} = { info: null };
	const data = await getPublicBioPage(env.DB, username, origin, { request, userId: viewerId }, (info) => {
		view.info = info;
	});
	if (view.info) {
		const info = view.info;
		await recordAnalyticsEvent(env.DB, env, request, {
			eventType: 'view',
			contentType: 'bio',
			contentId: info.pageId,
			ownerUserId: info.ownerUserId,
			guestKeyHash: info.guestKeyHash,
		});
	}
	return successResponse(data, requestId);
}

async function handleUnlock(
	request: Request,
	env: Env,
	requestId: string,
	segment: string,
): Promise<Response> {
	const username = decodeSegment(segment);
	if (!username) throw new ApiProblem(404, API_ERROR_CODES.BIO_NOT_FOUND);
	const body = await readJsonBody(request, { maxBytes: BIO_JSON_MAX_BYTES });
	if (!isUnlockInput(body) || body.password.length === 0 || body.password.length > 128) {
		throw validationProblem([{ path: 'password', code: VALIDATION_CODES.REQUIRED }]);
	}
	const target = await findProtectedBioTarget(env.DB, username);
	if (!target) throw new ApiProblem(404, API_ERROR_CODES.BIO_NOT_FOUND);
	if (target.passwordHash !== null) {
		await enforcePasswordAttemptLimit(
			env.DB,
			{ itemType: target.itemType, itemId: target.itemId },
			request,
		);
		const valid = await verifyItemPassword(body.password, target.passwordHash);
		if (!valid) throw invalidPasswordProblem();
	}
	const headers =
		target.passwordHash === null
			? undefined
			: cookieHeaders([
					await issueAccessGrant(
						env.DB,
						{ itemType: target.itemType, itemId: target.itemId },
						target.passwordVersion,
					),
				]);
	return successResponse(
		{ unlocked: true, expiresInSeconds: ACCESS_GRANT_TTL_SECONDS },
		requestId,
		headers ? { headers } : undefined,
	);
}

/**
 * First-party click tracking for public Bio links. The destination is always
 * read from the stored link row after ownership/publish/password checks, so a
 * caller cannot supply a redirect target.
 */
async function handleBioLinkClick(
	request: Request,
	env: Env,
	requestId: string,
	usernameSegment: string,
	linkIdSegment: string,
): Promise<Response> {
	const username = decodeSegment(usernameSegment);
	const linkId = decodeSegment(linkIdSegment);
	if (!username || !linkId || linkId.length > 128) {
		throw new ApiProblem(404, API_ERROR_CODES.BIO_LINK_NOT_FOUND);
	}

	const { ipKey } = await deriveRequestSignals(request, env);
	await enforceFixedWindowRateLimit(
		env.DB,
		`analytics_bio_click:ip:${ipKey}`,
		'analytics_bio_click',
		ANALYTICS_RATE_LIMITS.bioLinkClick,
	);

	const target = await findPublicBioLinkTarget(env.DB, username, linkId);
	if (!target) throw new ApiProblem(404, API_ERROR_CODES.BIO_LINK_NOT_FOUND);

	const session = await lookupSession(env.DB, request);
	const viewerId = session.status === 'active' ? session.user.id : null;
	const isOwner = target.ownerUserId !== null && target.ownerUserId === viewerId;
	if (target.passwordHash !== null && !isOwner) {
		const authorized = await hasValidAccessGrant(
			env.DB,
			request,
			{
				itemType: target.ownerUserId !== null ? 'member_bio_page' : 'guest_bio_page',
				itemId: target.pageId,
			},
			target.passwordVersion,
		);
		if (!authorized) throw passwordRequiredProblem();
	}

	const destination = normalizeDestinationUrl(target.destinationUrl);
	if (!destination.ok) throw new ApiProblem(404, API_ERROR_CODES.BIO_LINK_NOT_FOUND);

	// Best effort: a failed analytics write never blocks the click.
	await recordAnalyticsEvent(env.DB, env, request, {
		eventType: 'bio_link_click',
		contentType: 'bio',
		contentId: target.pageId,
		bioLinkId: target.linkId,
		ownerUserId: target.ownerUserId,
		guestKeyHash: target.guestKeyHash,
	});

	const headers = new Headers({
		Location: destination.url,
		'Cache-Control': 'no-store',
		'Referrer-Policy': 'no-referrer',
	});
	return applySecurityHeaders(
		new Response(null, { status: 302, headers }),
		'redirect',
		requestId,
	);
}

export async function handleBioRequest(
	request: Request,
	env: Env,
	requestId: string,
	pathname: string,
): Promise<Response | null> {
	if (pathname !== '/api/bio' && !pathname.startsWith('/api/bio/')) return null;

	const url = new URL(request.url);
	const origin = url.origin;

	if (pathname === '/api/bio') {
		switch (request.method) {
			case 'POST':
				return handleCreatePage(request, env, requestId, origin);
			case 'PATCH':
				return handleUpdatePage(request, env, requestId, origin);
			case 'DELETE':
				return handleDeletePage(request, env, requestId);
			default:
				throw methodNotAllowed(['POST', 'PATCH', 'DELETE']);
		}
	}

	if (pathname === '/api/bio/pages') {
		if (request.method === 'GET') return handleListPages(request, env, requestId, origin);
		if (request.method === 'POST') return handleCreatePage(request, env, requestId, origin);
		throw methodNotAllowed(['GET', 'POST']);
	}

	if (pathname.startsWith('/api/bio/pages/')) {
		const rest = pathname.slice('/api/bio/pages/'.length);
		const parts = rest.split('/');
		const pageId = decodeSegment(parts[0] ?? '');
		if (!pageId || pageId.length > 128) {
			throw new ApiProblem(404, API_ERROR_CODES.BIO_NOT_FOUND);
		}
		if (parts.length === 1) {
			switch (request.method) {
				case 'GET':
					return handleGetMe(request, env, requestId, origin, pageId);
				case 'PATCH':
					return handleUpdatePage(request, env, requestId, origin, pageId);
				case 'DELETE':
					return handleDeletePage(request, env, requestId, pageId);
				default:
					throw methodNotAllowed(['GET', 'PATCH', 'DELETE']);
			}
		}
		if (parts.length === 2 && parts[1] === 'avatar') {
			switch (request.method) {
				case 'GET':
					return handleOwnAvatar(request, env, requestId, pageId);
				case 'PUT':
					return handleUploadAvatar(request, env, requestId, origin, pageId);
				case 'DELETE':
					return handleDeleteAvatar(request, env, requestId, origin, pageId);
				default:
					throw methodNotAllowed(['GET', 'PUT', 'DELETE']);
			}
		}
		if (parts.length === 2 && parts[1] === 'links') {
			if (request.method === 'GET') return handleListLinks(request, env, requestId, pageId);
			if (request.method === 'POST') return handleCreateLink(request, env, requestId, pageId);
			throw methodNotAllowed(['GET', 'POST']);
		}
		if (parts.length === 3 && parts[1] === 'links') {
			const linkId = decodeSegment(parts[2] ?? '');
			if (!linkId || linkId.length > 128) {
				throw new ApiProblem(404, API_ERROR_CODES.BIO_LINK_NOT_FOUND);
			}
			switch (request.method) {
				case 'PATCH':
					return handleUpdateLink(request, env, requestId, linkId, pageId);
				case 'DELETE':
					return handleDeleteLink(request, env, requestId, linkId, pageId);
				default:
					throw methodNotAllowed(['PATCH', 'DELETE']);
			}
		}
		throw new ApiProblem(404, API_ERROR_CODES.API_NOT_FOUND);
	}

	if (pathname === '/api/bio/claim') {
		if (request.method !== 'POST') throw methodNotAllowed(['POST']);
		return handleClaim(request, env, requestId, origin);
	}

	if (pathname === '/api/bio/me') {
		if (request.method !== 'GET') throw methodNotAllowed(['GET']);
		return handleGetMe(request, env, requestId, origin);
	}

	if (pathname === '/api/bio/me/avatar') {
		if (request.method !== 'GET') throw methodNotAllowed(['GET']);
		return handleOwnAvatar(request, env, requestId);
	}

	if (pathname === '/api/bio/links') {
		if (request.method === 'GET') return handleListLinks(request, env, requestId);
		if (request.method === 'POST') return handleCreateLink(request, env, requestId);
		throw methodNotAllowed(['GET', 'POST']);
	}

	if (pathname.startsWith('/api/bio/links/')) {
		const linkId = decodeSegment(pathname.slice('/api/bio/links/'.length));
		if (!linkId || linkId.length > 128) {
			throw new ApiProblem(404, API_ERROR_CODES.BIO_LINK_NOT_FOUND);
		}
		switch (request.method) {
			case 'PATCH':
				return handleUpdateLink(request, env, requestId, linkId);
			case 'DELETE':
				return handleDeleteLink(request, env, requestId, linkId);
			default:
				throw methodNotAllowed(['PATCH', 'DELETE']);
		}
	}

	if (pathname === '/api/bio/avatar') {
		if (request.method === 'PUT') return handleUploadAvatar(request, env, requestId, origin);
		if (request.method === 'DELETE') return handleDeleteAvatar(request, env, requestId, origin);
		throw methodNotAllowed(['PUT', 'DELETE']);
	}

	if (pathname.startsWith('/api/bio/click/')) {
		const rest = pathname.slice('/api/bio/click/'.length);
		const parts = rest.split('/');
		if (parts.length !== 2) throw new ApiProblem(404, API_ERROR_CODES.BIO_LINK_NOT_FOUND);
		if (request.method !== 'GET') throw methodNotAllowed(['GET']);
		return handleBioLinkClick(request, env, requestId, parts[0] ?? '', parts[1] ?? '');
	}

	if (pathname.startsWith('/api/bio/avatar/')) {
		if (request.method !== 'GET') throw methodNotAllowed(['GET']);
		return handlePublicAvatar(
			request,
			env,
			requestId,
			pathname.slice('/api/bio/avatar/'.length),
		);
	}

	if (pathname.startsWith('/api/bio/profile/')) {
		const rest = pathname.slice('/api/bio/profile/'.length);
		const parts = rest.split('/');
		if (parts.length === 2 && parts[1] === 'unlock') {
			if (request.method !== 'POST') throw methodNotAllowed(['POST']);
			return handleUnlock(request, env, requestId, parts[0] ?? '');
		}
		if (request.method !== 'GET') throw methodNotAllowed(['GET']);
		return handlePublicProfile(request, env, requestId, rest, origin);
	}

	const segment = pathname.slice('/api/bio/'.length);
	if (segment.length > 0 && !segment.includes('/')) {
		if (request.method !== 'GET') throw methodNotAllowed(['GET']);
		return handlePublicProfile(request, env, requestId, segment, origin);
	}

	throw new ApiProblem(404, API_ERROR_CODES.API_NOT_FOUND);
}
