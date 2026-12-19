import { API_ERROR_CODES } from '../src/shared/api';
import { isApiPath } from '../src/shared/routing';
import { ensureInitialAdmin } from './admin/bootstrap';
import { ApiProblem } from './http/problem';
import { failureResponse } from './http/response';
import { applySecurityHeaders } from './http/security';
import { handleApiRequest } from './routes/api';
import { serveAssetFallback } from './routes/assets';
import { handleLegacyRoute } from './routes/legacy';
import { handlePageMetadataRoute } from './routes/pageMeta';
import { handleShortLinkRoute } from './routes/redirect';
import { handleSeoRoute } from './routes/seo';

async function route(
	request: Request,
	env: Env,
	requestId: string,
	ctx: ExecutionContext,
): Promise<Response> {
	const url = new URL(request.url);

	// One-time, D1-guarded initial administrator check. The result is cached
	// per isolate; concurrent isolates are serialized by the bootstrap batch.
	await ensureInitialAdmin(env);

	if (isApiPath(url.pathname)) {
		return handleApiRequest(request, env, requestId);
	}

	const seoResponse = handleSeoRoute(request, requestId);
	if (seoResponse !== null) return seoResponse;

	const legacyResponse = handleLegacyRoute(url);
	if (legacyResponse !== null) {
		return applySecurityHeaders(legacyResponse, 'plain', requestId);
	}

	// Public dynamic pages get server-readable social metadata while keeping
	// the SPA shell. Restricted content receives generic noindex tags only.
	const pageMetaResponse = await handlePageMetadataRoute(request, env, requestId);
	if (pageMetaResponse !== null) return pageMetaResponse;

	// Root-level `/:code` paths are resolved by the Worker before asset fallback
	// so short links redirect (or return a plain 404) instead of loading the SPA.
	const shortLinkResponse = await handleShortLinkRoute(request, env, requestId, ctx);
	if (shortLinkResponse !== null) return shortLinkResponse;

	// `/test-bindings` was intentionally removed and now falls through to the
	// regular not-found handling without touching D1 or R2.
	return serveAssetFallback(request, env, requestId);
}

export default {
	async fetch(request, env, ctx): Promise<Response> {
		const requestId = crypto.randomUUID();
		const url = new URL(request.url);

		try {
			return await route(request, env, requestId, ctx);
		} catch (error) {
			if (error instanceof ApiProblem) {
				if (isApiPath(url.pathname)) {
					return failureResponse(error, requestId);
				}
				return applySecurityHeaders(
					new Response(error.code, {
						status: error.status,
						headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
					}),
					'plain',
					requestId,
				);
			}

			console.error(
				JSON.stringify({
					level: 'error',
					message: 'Unhandled Worker error',
					requestId,
					method: request.method,
					path: url.pathname,
					error: error instanceof Error ? error.message : String(error),
				}),
			);

			if (isApiPath(url.pathname)) {
				return failureResponse(new ApiProblem(500, API_ERROR_CODES.INTERNAL_ERROR), requestId);
			}
			return applySecurityHeaders(
				new Response('Internal Server Error', {
					status: 500,
					headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
				}),
				'plain',
				requestId,
			);
		}
	},
} satisfies ExportedHandler<Env>;
