import { API_ERROR_CODES, type HealthData } from '../../src/shared/api';
import { APP_VERSION, SERVICE_NAME } from '../../src/shared/app';
import { enforcePasswordChangeGate } from '../auth/passwordGate';
import { ApiProblem, methodNotAllowed } from '../http/problem';
import { successResponse } from '../http/response';
import { handleAdminRequest } from './admin';
import { handleAnalyticsRequest } from './analytics';
import { handleAppealsRequest } from './appeals';
import { handleAuthRequest } from './auth';
import { handleBioRequest } from './bio';
import { handleFeedbackRequest } from './feedback';
import { handleLinksRequest } from './links';
import { handlePastesRequest } from './pastes';
import { handlePreferenceRequest } from './preferences';
import { handlePublicRequest } from './public';

export async function handleApiRequest(
	request: Request,
	env: Env,
	requestId: string,
): Promise<Response> {
	const url = new URL(request.url);

	await enforcePasswordChangeGate(request, env, url.pathname);

	if (url.pathname === '/api/auth' || url.pathname.startsWith('/api/auth/')) {
		const authResponse = await handleAuthRequest(request, env, requestId, url.pathname);
		if (authResponse !== null) return authResponse;
	}

	const adminResponse = await handleAdminRequest(request, env, requestId, url.pathname);
	if (adminResponse !== null) return adminResponse;

	const linksResponse = await handleLinksRequest(request, env, requestId, url.pathname);
	if (linksResponse !== null) return linksResponse;

	const analyticsResponse = await handleAnalyticsRequest(request, env, requestId, url.pathname);
	if (analyticsResponse !== null) return analyticsResponse;

	const preferenceResponse = await handlePreferenceRequest(request, env, requestId, url.pathname);
	if (preferenceResponse !== null) return preferenceResponse;

	const bioResponse = await handleBioRequest(request, env, requestId, url.pathname);
	if (bioResponse !== null) return bioResponse;

	const pastesResponse = await handlePastesRequest(request, env, requestId, url.pathname);
	if (pastesResponse !== null) return pastesResponse;

	const appealsResponse = await handleAppealsRequest(request, env, requestId, url.pathname);
	if (appealsResponse !== null) return appealsResponse;

	const feedbackResponse = await handleFeedbackRequest(request, env, requestId, url.pathname);
	if (feedbackResponse !== null) return feedbackResponse;

	const publicResponse = await handlePublicRequest(request, env, requestId, url.pathname);
	if (publicResponse !== null) return publicResponse;

	if (url.pathname === '/api/health') {
		if (request.method !== 'GET') {
			throw methodNotAllowed(['GET']);
		}

		const health: HealthData = {
			status: 'ok',
			service: SERVICE_NAME,
			version: APP_VERSION,
			time: new Date().toISOString(),
		};
		return successResponse(health, requestId);
	}

	throw new ApiProblem(404, API_ERROR_CODES.API_NOT_FOUND);
}
