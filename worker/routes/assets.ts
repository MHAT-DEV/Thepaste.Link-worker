import { applySecurityHeaders } from '../http/security';

export async function serveAssetFallback(request: Request, env: Env, requestId: string): Promise<Response> {
	const assetResponse = await env.ASSETS.fetch(request);
	const contentType = assetResponse.headers.get('content-type')?.toLowerCase() ?? '';
	const profile = contentType.startsWith('text/html') ? 'html' : 'plain';
	return applySecurityHeaders(assetResponse, profile, requestId);
}
