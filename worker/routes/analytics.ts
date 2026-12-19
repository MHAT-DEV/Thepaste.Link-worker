import { API_ERROR_CODES } from '../../src/shared/api';
import {
	ANALYTICS_CONTENT_TYPES,
	analyticsWindowIssues,
	resolveAnalyticsWindow,
	type AnalyticsContentType,
	type AnalyticsWindow,
} from '../../src/shared/analytics';
import { methodNotAllowed, validationProblem, ApiProblem } from '../http/problem';
import { successResponse } from '../http/response';
import {
	resolveAdminAnalyticsItem,
	resolveAnalyticsPrincipal,
	resolveOwnedAnalyticsItem,
} from '../analytics/access';
import { queryAnalyticsItem, queryAnalyticsReport } from '../analytics/query';
import { runAnalyticsMaintenanceIfDue } from '../analytics/service';

/**
 * Parses only the reporting period and optional custom dates. Any other
 * parameter (for example `cutoff`, `now`, or `includeRecent`) is ignored, so a
 * client can never move the server-computed 24-hour cutoff.
 */
export function analyticsWindowFromUrl(url: URL): AnalyticsWindow {
	const result = resolveAnalyticsWindow({
		period: url.searchParams.get('period'),
		from: url.searchParams.get('from'),
		to: url.searchParams.get('to'),
	});
	if (!result.ok) throw validationProblem(analyticsWindowIssues(result));
	return result.window;
}

function parseContentType(segment: string): AnalyticsContentType {
	let decoded: string;
	try {
		decoded = decodeURIComponent(segment);
	} catch {
		throw new ApiProblem(404, API_ERROR_CODES.API_NOT_FOUND);
	}
	if ((ANALYTICS_CONTENT_TYPES as readonly string[]).includes(decoded)) {
		return decoded as AnalyticsContentType;
	}
	throw new ApiProblem(404, API_ERROR_CODES.API_NOT_FOUND);
}

function parseItemId(segment: string): string {
	let decoded: string;
	try {
		decoded = decodeURIComponent(segment);
	} catch {
		throw new ApiProblem(404, API_ERROR_CODES.API_NOT_FOUND);
	}
	if (decoded.length === 0 || decoded.length > 128 || decoded.includes('/')) {
		throw new ApiProblem(404, API_ERROR_CODES.API_NOT_FOUND);
	}
	return decoded;
}

export async function handleAnalyticsRequest(
	request: Request,
	env: Env,
	requestId: string,
	pathname: string,
): Promise<Response | null> {
	if (pathname !== '/api/analytics' && !pathname.startsWith('/api/analytics/')) {
		return null;
	}

	const url = new URL(request.url);

	if (pathname === '/api/analytics/overview') {
		if (request.method !== 'GET') throw methodNotAllowed(['GET']);
		const principal = await resolveAnalyticsPrincipal(env.DB, request);
		const window = analyticsWindowFromUrl(url);
		const report = await queryAnalyticsReport(
			env.DB,
			{ ownerUserId: principal.ownerUserId, guestKeyHash: principal.guestKeyHash },
			window,
		);
		// Retention is enforced opportunistically at most once per day; there
		// is no Cron Trigger in this deployment.
		await runAnalyticsMaintenanceIfDue(env.DB);
		return successResponse(report, requestId, { headers: { 'Cache-Control': 'no-store' } });
	}

	const itemMatch = /^\/api\/analytics\/items\/([^/]+)\/([^/]+)$/.exec(pathname);
	if (itemMatch) {
		if (request.method !== 'GET') throw methodNotAllowed(['GET']);
		const contentType = parseContentType(itemMatch[1] ?? '');
		const id = parseItemId(itemMatch[2] ?? '');
		const window = analyticsWindowFromUrl(url);
		const principal = await resolveAnalyticsPrincipal(env.DB, request);

		const owned = await resolveOwnedAnalyticsItem(env.DB, principal, contentType, id);
		const isAdmin = principal.membership === 'admin';
		const identity =
			owned ?? (isAdmin ? await resolveAdminAnalyticsItem(env.DB, contentType, id) : null);
		if (!identity) {
			if (contentType === 'short_link') {
				throw new ApiProblem(404, API_ERROR_CODES.LINK_NOT_FOUND);
			}
			if (contentType === 'paste') {
				throw new ApiProblem(404, API_ERROR_CODES.PASTE_NOT_FOUND);
			}
			throw new ApiProblem(404, API_ERROR_CODES.BIO_NOT_FOUND);
		}

		const report = await queryAnalyticsItem(
			env.DB,
			{ contentType, id, label: identity.label },
			window,
		);
		return successResponse(report, requestId, { headers: { 'Cache-Control': 'no-store' } });
	}

	throw new ApiProblem(404, API_ERROR_CODES.API_NOT_FOUND);
}
