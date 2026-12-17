import { createExecutionContext, env, SELF, waitOnExecutionContext } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import worker from '../worker';
import type { ApiFailure, ApiSuccess, HealthData } from '../src/shared/api';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

describe('API foundation', () => {
	it('GET /api/health returns the success envelope and security headers', async () => {
		const request = new Request<unknown, IncomingRequestCfProperties>('http://example.com/api/health');
		const ctx = createExecutionContext();
		const response = await worker.fetch(request, env, ctx);
		await waitOnExecutionContext(ctx);

		expect(response.status).toBe(200);
		expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8');
		expect(response.headers.get('cache-control')).toBe('no-store');

		const requestId = response.headers.get('x-request-id');
		expect(requestId).toMatch(UUID_PATTERN);
		expect(response.headers.get('x-content-type-options')).toBe('nosniff');
		expect(response.headers.get('x-frame-options')).toBe('DENY');
		expect(response.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
		expect(response.headers.get('strict-transport-security')).toBe('max-age=31536000');
		expect(response.headers.get('content-security-policy')).toContain("default-src 'none'");

		const body = (await response.json()) as ApiSuccess<HealthData>;
		expect(body.ok).toBe(true);
		expect(body.data.status).toBe('ok');
		expect(body.data.service).toBe('thepaste-worker');
		expect(body.data.version).toBe('0.1.0');
		expect(Number.isNaN(Date.parse(body.data.time))).toBe(false);
		expect(body.meta.requestId).toBe(requestId);
	});

	it('GET /api/health works through the integration entrypoint', async () => {
		const response = await SELF.fetch(new Request('http://example.com/api/health'));
		expect(response.status).toBe(200);
		expect(response.headers.get('x-request-id')).toMatch(UUID_PATTERN);

		const body = (await response.json()) as ApiSuccess<HealthData>;
		expect(body.ok).toBe(true);
		expect(body.data).toMatchObject({ status: 'ok', service: 'thepaste-worker' });
	});

	it('rejects unsupported methods with 405 and Allow: GET', async () => {
		const response = await SELF.fetch(new Request('http://example.com/api/health', { method: 'POST' }));

		expect(response.status).toBe(405);
		expect(response.headers.get('allow')).toBe('GET');
		expect(response.headers.get('cache-control')).toBe('no-store');

		const body = (await response.json()) as ApiFailure;
		expect(body.ok).toBe(false);
		expect(body.error.code).toBe('METHOD_NOT_ALLOWED');
		expect(body.meta.requestId).toBe(response.headers.get('x-request-id'));
	});

	it('returns 404 JSON for unknown API routes', async () => {
		for (const pathname of ['/api/unknown', '/api', '/api/']) {
			const response = await SELF.fetch(new Request(`http://example.com${pathname}`));
			expect(response.status).toBe(404);
			expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8');

			const body = (await response.json()) as ApiFailure;
			expect(body.ok).toBe(false);
			expect(body.error.code).toBe('API_NOT_FOUND');
			expect(body.meta.requestId).toMatch(UUID_PATTERN);
		}
	});

	it('does not expose /test-bindings and never touches D1 or R2 for it', async () => {
		const guardedEnv = {
			get DB(): never {
				throw new Error('D1 must not be accessed by /test-bindings');
			},
			get BUCKET(): never {
				throw new Error('R2 must not be accessed by /test-bindings');
			},
			ASSETS: {
				fetch: async () =>
					new Response('<!doctype html><html><body>spa fallback</body></html>', {
						status: 200,
						headers: { 'content-type': 'text/html; charset=utf-8' },
					}),
			},
		} as unknown as Env;

		const ctx = createExecutionContext();
		const response = await worker.fetch(
			new Request<unknown, IncomingRequestCfProperties>('http://example.com/test-bindings'),
			guardedEnv,
			ctx,
		);
		await waitOnExecutionContext(ctx);

		expect(response.status).toBe(200);
		expect(await response.text()).toContain('spa fallback');
		expect(response.headers.get('x-request-id')).toMatch(UUID_PATTERN);
		expect(response.headers.get('content-security-policy')).toContain("default-src 'self'");
		expect(response.headers.get('x-frame-options')).toBe('DENY');
	});
});
