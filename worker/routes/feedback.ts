import { API_ERROR_CODES } from '../../src/shared/api';
import {
	FEEDBACK_JSON_MAX_BYTES,
	FEEDBACK_LIMITS,
	FEEDBACK_LABEL_PATTERN,
	isFeedbackCategory,
	isFeedbackPriority,
	isFeedbackSort,
	isFeedbackStatus,
	type FeedbackCategory,
	type FeedbackPriority,
	type FeedbackSort,
	type FeedbackStatus,
	type FeedbackMineData,
} from '../../src/shared/feedback';
import { validateCsrf } from '../auth/csrf';
import { cookieHeaders } from '../auth/cookies';
import { requireReviewer } from '../appeals/auth';
import { ApiProblem, methodNotAllowed, validationProblem } from '../http/problem';
import { successResponse } from '../http/response';
import { readJsonBody, VALIDATION_CODES } from '../http/validation';
import { principalCookies } from '../links/identity';
import { resolveFeedbackActor, resolveFeedbackViewer } from '../feedback/identity';
import { enforceFeedbackRateLimit } from '../feedback/rateLimit';
import {
	addFeedbackComment,
	applyFeedbackReviewerUpdate,
	createFeedback,
	getFeedbackDetail,
	listOwnedFeedback,
	listPublicFeedback,
	setFeedbackVote,
	updateFeedbackByOwner,
} from '../feedback/service';
import {
	parseCreateFeedbackPayload,
	parseFeedbackCommentPayload,
	parseFeedbackReference,
	parseFeedbackReviewerPayload,
	parseUpdateFeedbackPayload,
} from '../feedback/validation';

function decodeSegment(raw: string): string {
	try {
		return decodeURIComponent(raw);
	} catch {
		return '';
	}
}

interface ParsedListQuery {
	search?: string;
	category?: FeedbackCategory;
	status?: FeedbackStatus;
	priority?: FeedbackPriority;
	label?: string;
	sort?: FeedbackSort;
	page: number;
	pageSize: number;
}

function withCookiesAndNoStore(cookies: readonly string[]): Headers {
	const headers = cookieHeaders(cookies);
	headers.set('Cache-Control', 'no-store');
	return headers;
}

function parseListQuery(url: URL): ParsedListQuery {
	const issues: Array<{ path: string; code: string; params?: Record<string, string | number> }> = [];
	const raw = url.searchParams.get('q');
	let search: string | undefined;
	if (raw !== null) {
		const trimmed = raw.trim();
		if (trimmed.length > FEEDBACK_LIMITS.searchMaxLength) {
			issues.push({
				path: 'q',
				code: VALIDATION_CODES.TOO_LONG,
				params: { max: FEEDBACK_LIMITS.searchMaxLength },
			});
		} else if (trimmed.length > 0) {
			search = trimmed;
		}
	}
	const categoryRaw = url.searchParams.get('category');
	let category: FeedbackCategory | undefined;
	if (categoryRaw !== null && categoryRaw.trim() !== '') {
		const value = categoryRaw.trim().toUpperCase();
		if (!isFeedbackCategory(value)) {
			issues.push({ path: 'category', code: VALIDATION_CODES.UNSUPPORTED_CATEGORY });
		} else {
			category = value;
		}
	}
	const statusRaw = url.searchParams.get('status');
	let status: FeedbackStatus | undefined;
	if (statusRaw !== null && statusRaw.trim() !== '') {
		const value = statusRaw.trim().toUpperCase();
		if (!isFeedbackStatus(value)) {
			issues.push({ path: 'status', code: VALIDATION_CODES.UNSUPPORTED_STATUS });
		} else {
			status = value;
		}
	}
	const priorityRaw = url.searchParams.get('priority');
	let priority: FeedbackPriority | undefined;
	if (priorityRaw !== null && priorityRaw.trim() !== '') {
		const value = priorityRaw.trim().toUpperCase();
		if (!isFeedbackPriority(value)) {
			issues.push({ path: 'priority', code: VALIDATION_CODES.UNSUPPORTED_PRIORITY });
		} else {
			priority = value;
		}
	}
	const labelRaw = url.searchParams.get('label');
	let label: string | undefined;
	if (labelRaw !== null && labelRaw.trim() !== '') {
		const value = labelRaw.trim().toLowerCase();
		if (!FEEDBACK_LABEL_PATTERN.test(value)) {
			issues.push({ path: 'label', code: VALIDATION_CODES.UNSUPPORTED_LABEL });
		} else {
			label = value;
		}
	}
	const sortRaw = url.searchParams.get('sort');
	let sort: FeedbackSort | undefined;
	if (sortRaw !== null && sortRaw.trim() !== '') {
		const value = sortRaw.trim().toLowerCase();
		if (!isFeedbackSort(value)) issues.push({ path: 'sort', code: VALIDATION_CODES.PATTERN });
		else sort = value;
	}
	const pageRaw = url.searchParams.get('page');
	let page = 1;
	if (pageRaw !== null && pageRaw.trim() !== '') {
		const parsed = Number(pageRaw);
		if (!Number.isInteger(parsed) || parsed < 1) {
			issues.push({ path: 'page', code: VALIDATION_CODES.OUT_OF_RANGE });
		} else {
			page = parsed;
		}
	}
	const pageSizeRaw = url.searchParams.get('pageSize');
	let pageSize: number = FEEDBACK_LIMITS.listPageSizeDefault;
	if (pageSizeRaw !== null && pageSizeRaw.trim() !== '') {
		const parsed = Number(pageSizeRaw);
		if (
			!Number.isInteger(parsed) ||
			parsed < 1 ||
			parsed > FEEDBACK_LIMITS.listPageSizeMax
		) {
			issues.push({ path: 'pageSize', code: VALIDATION_CODES.OUT_OF_RANGE });
		} else {
			pageSize = parsed;
		}
	}
	if (issues.length > 0) throw validationProblem(issues);
	return { search, category, status, priority, label, sort, page, pageSize };
}

async function handleCreate(request: Request, env: Env, requestId: string): Promise<Response> {
	validateCsrf(request);
	const actor = await resolveFeedbackActor(env.DB, request, { mintGuest: true, env });
	if (!actor) throw new ApiProblem(500, API_ERROR_CODES.INTERNAL_ERROR);
	const body = await readJsonBody(request, { maxBytes: FEEDBACK_JSON_MAX_BYTES });
	const payload = parseCreateFeedbackPayload(body);
	await enforceFeedbackRateLimit(env.DB, 'create', actor.principal, request, env);
	const data = await createFeedback(env.DB, actor.principal, payload);
	return successResponse(data, requestId, {
		status: 201,
		headers: withCookiesAndNoStore(principalCookies(actor.principal)),
	});
}

async function handleList(url: URL, env: Env, requestId: string): Promise<Response> {
	const query = parseListQuery(url);
	const data = await listPublicFeedback(env.DB, query);
	return successResponse(data, requestId, {
		headers: { 'Cache-Control': 'no-store' },
	});
}

async function handleMineRequest(
	request: Request,
	url: URL,
	env: Env,
	requestId: string,
): Promise<Response> {
	const actor = await resolveFeedbackActor(env.DB, request, { mintGuest: false });
	if (!actor) {
		const data: FeedbackMineData = {
			accountType: 'none',
			items: [],
			page: 1,
			pageSize: FEEDBACK_LIMITS.listPageSizeDefault,
			total: 0,
			totalPages: 0,
			sort: 'newest',
		};
		return successResponse(data, requestId, { headers: { 'Cache-Control': 'no-store' } });
	}
	const query = parseListQuery(url);
	const list = await listOwnedFeedback(env.DB, actor.principal, {
		page: query.page,
		pageSize: query.pageSize,
		search: query.search,
	});
	const data: FeedbackMineData = {
		accountType: actor.principal.accountType,
		...list,
	};
	return successResponse(data, requestId, {
		headers: withCookiesAndNoStore(principalCookies(actor.principal)),
	});
}

async function handleGetOne(
	request: Request,
	reference: string,
	env: Env,
	requestId: string,
): Promise<Response> {
	const viewer = await resolveFeedbackViewer(env.DB, request);
	const data = await getFeedbackDetail(env.DB, reference, viewer);
	return successResponse(data, requestId, {
		headers: { 'Cache-Control': 'no-store' },
	});
}

async function handleUpdate(
	request: Request,
	reference: string,
	env: Env,
	requestId: string,
): Promise<Response> {
	validateCsrf(request);
	const actor = await resolveFeedbackActor(env.DB, request, { mintGuest: false });
	if (!actor) throw new ApiProblem(404, API_ERROR_CODES.FEEDBACK_NOT_FOUND);
	const body = await readJsonBody(request, { maxBytes: FEEDBACK_JSON_MAX_BYTES });
	const payload = parseUpdateFeedbackPayload(body);
	await enforceFeedbackRateLimit(env.DB, 'edit', actor.principal, request, env);
	const data = await updateFeedbackByOwner(env.DB, actor.principal, reference, payload);
	return successResponse(data, requestId, {
		headers: { 'Cache-Control': 'no-store' },
	});
}

async function handleComment(
	request: Request,
	reference: string,
	env: Env,
	requestId: string,
): Promise<Response> {
	validateCsrf(request);
	const actor = await resolveFeedbackActor(env.DB, request, { mintGuest: true, env });
	if (!actor) throw new ApiProblem(500, API_ERROR_CODES.INTERNAL_ERROR);
	const body = await readJsonBody(request, { maxBytes: FEEDBACK_JSON_MAX_BYTES });
	const payload = parseFeedbackCommentPayload(body);
	await enforceFeedbackRateLimit(env.DB, 'comment', actor.principal, request, env);
	const data = await addFeedbackComment(env.DB, actor, reference, payload);
	return successResponse(data, requestId, {
		status: 201,
		headers: withCookiesAndNoStore(principalCookies(actor.principal)),
	});
}

async function handleVote(
	request: Request,
	reference: string,
	env: Env,
	requestId: string,
	vote: boolean,
): Promise<Response> {
	validateCsrf(request);
	const actor = await resolveFeedbackActor(env.DB, request, { mintGuest: true, env });
	if (!actor) throw new ApiProblem(500, API_ERROR_CODES.INTERNAL_ERROR);
	await enforceFeedbackRateLimit(env.DB, 'vote', actor.principal, request, env);
	const data = await setFeedbackVote(env.DB, actor.principal, reference, vote);
	return successResponse(data, requestId, {
		headers: withCookiesAndNoStore(principalCookies(actor.principal)),
	});
}

async function handleReviewerGet(
	request: Request,
	reference: string,
	env: Env,
	requestId: string,
): Promise<Response> {
	await requireReviewer(request, env);
	const data = await getFeedbackDetail(env.DB, reference, {
		principal: null,
		isReviewer: true,
	});
	return successResponse(data, requestId, { headers: { 'Cache-Control': 'no-store' } });
}

async function handleReviewerTransition(
	request: Request,
	reference: string,
	env: Env,
	requestId: string,
): Promise<Response> {
	validateCsrf(request);
	const reviewer = await requireReviewer(request, env);
	const body = await readJsonBody(request, { maxBytes: FEEDBACK_JSON_MAX_BYTES });
	const payload = parseFeedbackReviewerPayload(body);
	await enforceFeedbackRateLimit(
		env.DB,
		'reviewerMutation',
		{ quotaKey: `reviewer:${reviewer.userId}` },
		request,
		env,
	);
	await applyFeedbackReviewerUpdate(env.DB, reviewer, reference, payload);
	const data = await getFeedbackDetail(env.DB, reference, {
		principal: null,
		isReviewer: true,
	});
	return successResponse(data, requestId, { headers: { 'Cache-Control': 'no-store' } });
}

export async function handleFeedbackRequest(
	request: Request,
	env: Env,
	requestId: string,
	pathname: string,
): Promise<Response | null> {
	if (pathname !== '/api/feedback' && !pathname.startsWith('/api/feedback/')) return null;
	const method = request.method;
	const url = new URL(request.url);

	if (pathname === '/api/feedback') {
		if (method === 'GET') return handleList(url, env, requestId);
		if (method === 'POST') return handleCreate(request, env, requestId);
		throw methodNotAllowed(['GET', 'POST']);
	}
	if (pathname === '/api/feedback/mine') {
		if (method !== 'GET') throw methodNotAllowed(['GET']);
		return handleMineRequest(request, url, env, requestId);
	}
	if (pathname.startsWith('/api/feedback/reviewer/')) {
		const rest = pathname.slice('/api/feedback/reviewer/'.length);
		const [rawReference, action, ...extra] = rest.split('/');
		if (!rawReference || extra.length > 0) throw new ApiProblem(404, API_ERROR_CODES.API_NOT_FOUND);
		const reference = parseFeedbackReference(decodeSegment(rawReference));
		if (!reference) throw new ApiProblem(404, API_ERROR_CODES.FEEDBACK_NOT_FOUND);
		if (action === undefined || action === '') {
			if (method !== 'GET') throw methodNotAllowed(['GET']);
			return handleReviewerGet(request, reference, env, requestId);
		}
		if (action === 'transition') {
			if (method !== 'POST') throw methodNotAllowed(['POST']);
			return handleReviewerTransition(request, reference, env, requestId);
		}
		throw new ApiProblem(404, API_ERROR_CODES.API_NOT_FOUND);
	}

	const rest = pathname.slice('/api/feedback/'.length);
	const segments = rest.split('/');
	if (segments.length === 0 || !segments[0] || segments.length > 2) {
		throw new ApiProblem(404, API_ERROR_CODES.API_NOT_FOUND);
	}
	const reference = parseFeedbackReference(decodeSegment(segments[0]));
	if (!reference) throw new ApiProblem(404, API_ERROR_CODES.FEEDBACK_NOT_FOUND);
	if (segments.length === 1) {
		if (method === 'GET') return handleGetOne(request, reference, env, requestId);
		if (method === 'PATCH') return handleUpdate(request, reference, env, requestId);
		throw methodNotAllowed(['GET', 'PATCH']);
	}
	if (segments[1] === 'comments') {
		if (method !== 'POST') throw methodNotAllowed(['POST']);
		return handleComment(request, reference, env, requestId);
	}
	if (segments[1] === 'vote') {
		if (method === 'POST') return handleVote(request, reference, env, requestId, true);
		if (method === 'DELETE') return handleVote(request, reference, env, requestId, false);
		throw methodNotAllowed(['POST', 'DELETE']);
	}
	throw new ApiProblem(404, API_ERROR_CODES.API_NOT_FOUND);
}
