import { API_ERROR_CODES } from '../../src/shared/api';
import { validateCsrf } from '../auth/csrf';
import { sha256Hex } from '../auth/tokens';
import {
	optionalActiveUserId,
	requireReviewer,
} from '../appeals/auth';
import { enforceAppealRateLimit, appealIpRateLimitKey } from '../appeals/rateLimit';
import {
	applyReviewerTransition,
	createDomainOwnerAppeal,
	createServiceUserAppeal,
	getPublicAppealStatus,
	getReviewerAppealData,
	manuallyVerifyDomain,
	verifyDomainChallenge,
	withdrawAppealByReference,
} from '../appeals/service';
import {
	parseAppealReferenceBody,
	parseCreateDomainAppealPayload,
	parseCreateUserAppealPayload,
	parseReviewerReasonPayload,
	parseReviewerTransitionPayload,
} from '../appeals/validation';
import { ApiProblem, methodNotAllowed, validationProblem } from '../http/problem';
import { successResponse } from '../http/response';
import { readJsonBody, VALIDATION_CODES } from '../http/validation';

const APPEAL_JSON_MAX_BYTES = 32 * 1024;

function decodeSegment(segment: string): string | null {
	try {
		const decoded = decodeURIComponent(segment);
		if (decoded.length === 0 || decoded.length > 128 || decoded.includes('/')) return null;
		return decoded;
	} catch {
		return null;
	}
}

async function handleUserSubmit(
	request: Request,
	env: Env,
	requestId: string,
): Promise<Response> {
	validateCsrf(request);
	await enforceAppealRateLimit(env.DB, 'userSubmit', appealIpRateLimitKey('userSubmit', request));
	const body = await readJsonBody(request, { maxBytes: APPEAL_JSON_MAX_BYTES });
	const payload = parseCreateUserAppealPayload(body);
	const submitterUserId = await optionalActiveUserId(env.DB, request);
	const data = await createServiceUserAppeal(env.DB, payload, { submitterUserId });
	return successResponse(data, requestId, { status: 201 });
}

async function handleDomainSubmit(
	request: Request,
	env: Env,
	requestId: string,
): Promise<Response> {
	validateCsrf(request);
	await enforceAppealRateLimit(
		env.DB,
		'domainSubmit',
		appealIpRateLimitKey('domainSubmit', request),
	);
	const body = await readJsonBody(request, { maxBytes: APPEAL_JSON_MAX_BYTES });
	const payload = parseCreateDomainAppealPayload(body);
	const submitterUserId = await optionalActiveUserId(env.DB, request);
	const data = await createDomainOwnerAppeal(env.DB, payload, { submitterUserId });
	return successResponse(data, requestId, { status: 201 });
}

async function handleStatusLookup(
	request: Request,
	env: Env,
	requestId: string,
): Promise<Response> {
	const body = await readJsonBody(request, { maxBytes: 4 * 1024 });
	await enforceAppealRateLimit(
		env.DB,
		'statusLookup',
		appealIpRateLimitKey('statusLookup', request),
	);
	const reference = parseAppealReferenceBody(body);
	const data = await getPublicAppealStatus(env.DB, reference);
	return successResponse(data, requestId);
}

async function handleWithdraw(
	request: Request,
	env: Env,
	requestId: string,
): Promise<Response> {
	validateCsrf(request);
	await enforceAppealRateLimit(env.DB, 'withdraw', appealIpRateLimitKey('withdraw', request));
	const body = await readJsonBody(request, { maxBytes: 4 * 1024 });
	const reference = parseAppealReferenceBody(body);
	const data = await withdrawAppealByReference(env.DB, reference);
	return successResponse(data, requestId);
}

async function handleDomainVerify(
	request: Request,
	env: Env,
	requestId: string,
): Promise<Response> {
	validateCsrf(request);
	const body = await readJsonBody(request, { maxBytes: 4 * 1024 });
	const reference = parseAppealReferenceBody(body);
	await enforceAppealRateLimit(
		env.DB,
		'domainVerify',
		appealIpRateLimitKey('domainVerify', request),
	);
	await enforceAppealRateLimit(
		env.DB,
		'domainVerify',
		`appeal:domainVerify:reference:${await sha256Hex(reference)}`,
	);
	const outcome = await verifyDomainChallenge(env.DB, reference);
	if (!outcome.matched) {
		throw new ApiProblem(422, API_ERROR_CODES.APPEAL_VERIFICATION_FAILED);
	}
	return successResponse(outcome.result, requestId);
}

async function handleReviewerGet(
	request: Request,
	env: Env,
	requestId: string,
	reference: string,
): Promise<Response> {
	await requireReviewer(request, env);
	const data = await getReviewerAppealData(env.DB, reference);
	return successResponse(data, requestId);
}

async function handleReviewerTransition(
	request: Request,
	env: Env,
	requestId: string,
	reference: string,
): Promise<Response> {
	validateCsrf(request);
	const reviewer = await requireReviewer(request, env);
	await enforceAppealRateLimit(
		env.DB,
		'reviewerMutation',
		`appeal:reviewer:${reviewer.userId}`,
	);
	const body = await readJsonBody(request, { maxBytes: APPEAL_JSON_MAX_BYTES });
	const payload = parseReviewerTransitionPayload(body);
	const data = await applyReviewerTransition(env.DB, reference, reviewer, payload);
	return successResponse(data, requestId);
}

async function handleReviewerVerifyDomain(
	request: Request,
	env: Env,
	requestId: string,
	reference: string,
): Promise<Response> {
	validateCsrf(request);
	const reviewer = await requireReviewer(request, env);
	await enforceAppealRateLimit(
		env.DB,
		'reviewerMutation',
		`appeal:reviewer:${reviewer.userId}`,
	);
	const body = await readJsonBody(request, { maxBytes: 8 * 1024 });
	const reason = parseReviewerReasonPayload(body);
	const data = await manuallyVerifyDomain(env.DB, reference, reviewer, reason);
	return successResponse(data, requestId);
}

export async function handleAppealsRequest(
	request: Request,
	env: Env,
	requestId: string,
	pathname: string,
): Promise<Response | null> {
	if (!pathname.startsWith('/api/appeals')) return null;

	if (pathname === '/api/appeals/user') {
		if (request.method !== 'POST') throw methodNotAllowed(['POST']);
		return handleUserSubmit(request, env, requestId);
	}
	if (pathname === '/api/appeals/domain-owner') {
		if (request.method !== 'POST') throw methodNotAllowed(['POST']);
		return handleDomainSubmit(request, env, requestId);
	}
	if (pathname === '/api/appeals/domain-owner/verify') {
		if (request.method !== 'POST') throw methodNotAllowed(['POST']);
		return handleDomainVerify(request, env, requestId);
	}
	if (pathname === '/api/appeals/status') {
		if (request.method !== 'POST') throw methodNotAllowed(['POST']);
		return handleStatusLookup(request, env, requestId);
	}
	if (pathname === '/api/appeals/withdraw') {
		if (request.method !== 'POST') throw methodNotAllowed(['POST']);
		return handleWithdraw(request, env, requestId);
	}

	if (pathname.startsWith('/api/appeals/reviewer/')) {
		const rest = pathname.slice('/api/appeals/reviewer/'.length);
		const parts = rest.split('/');
		const reference = decodeSegment(parts[0] ?? '');
		if (!reference) throw new ApiProblem(404, API_ERROR_CODES.APPEAL_NOT_FOUND);
		if (parts.length === 1) {
			if (request.method !== 'GET') throw methodNotAllowed(['GET']);
			return handleReviewerGet(request, env, requestId, reference);
		}
		if (parts.length === 2 && parts[1] === 'transition') {
			if (request.method !== 'POST') throw methodNotAllowed(['POST']);
			return handleReviewerTransition(request, env, requestId, reference);
		}
		if (parts.length === 2 && parts[1] === 'verify-domain') {
			if (request.method !== 'POST') throw methodNotAllowed(['POST']);
			return handleReviewerVerifyDomain(request, env, requestId, reference);
		}
		if (parts.length !== 0 && parts.length > 2) {
			throw new ApiProblem(404, API_ERROR_CODES.API_NOT_FOUND);
		}
	}

	if (pathname.startsWith('/api/appeals/')) {
		const rest = pathname.slice('/api/appeals/'.length);
		if (rest.length > 0) {
			// Validate reference format for reviewer path early so malformed paths
			// return the generic not-found response after auth when applicable.
			throw new ApiProblem(404, API_ERROR_CODES.API_NOT_FOUND);
		}
	}

	// Fall through to validation for known paths handled above; this point is
	// only reachable for unsupported method/enumeration shapes.
	throw new ApiProblem(404, API_ERROR_CODES.API_NOT_FOUND);
}
