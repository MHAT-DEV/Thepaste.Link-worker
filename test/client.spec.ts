import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError, fetchHealth, normalizeApiError } from '../src/lib/api';
import { API_ERROR_CODES, CLIENT_ERROR_CODES } from '../src/shared/api';
import { resolveTheme } from '../src/shared/theme';

function jsonResponse(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json' },
	});
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('frontend API client', () => {
	it('returns validated health data and the request ID', async () => {
		const fetchMock = vi.fn(async () =>
			jsonResponse({
				ok: true,
				data: {
					status: 'ok',
					service: 'thepaste-worker',
					version: '0.1.0',
					time: '2026-12-16T12:00:00.000Z',
				},
				meta: { requestId: 'req-123' },
			}),
		);
		vi.stubGlobal('fetch', fetchMock);

		const result = await fetchHealth();
		expect(result.requestId).toBe('req-123');
		expect(result.health.service).toBe('thepaste-worker');
		expect(fetchMock).toHaveBeenCalledWith(
			'/api/health',
			expect.objectContaining({ method: 'GET', headers: { Accept: 'application/json' } }),
		);
	});

	it('maps server error envelopes to ApiClientError', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () =>
				jsonResponse(
					{
						ok: false,
						error: { code: API_ERROR_CODES.API_NOT_FOUND },
						meta: { requestId: 'req-404' },
					},
					404,
				),
			),
		);

		await expect(fetchHealth()).rejects.toMatchObject({
			name: 'ApiClientError',
			code: API_ERROR_CODES.API_NOT_FOUND,
			status: 404,
		});
	});

	it('preserves error params from server envelopes', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () =>
				jsonResponse(
					{
						ok: false,
						error: {
							code: API_ERROR_CODES.VALIDATION_FAILED,
							params: { count: 2 },
							issues: [{ path: 'title', code: 'REQUIRED' }],
						},
						meta: { requestId: 'req-422' },
					},
					422,
				),
			),
		);

		const error = await fetchHealth().catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(ApiClientError);
		expect((error as ApiClientError).params).toEqual({ count: 2 });
	});

	it('rejects malformed success payloads with INVALID_RESPONSE', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () =>
				jsonResponse({ ok: true, data: { status: 'ok' }, meta: { requestId: 'req-bad' } }),
			),
		);

		await expect(fetchHealth()).rejects.toMatchObject({
			code: CLIENT_ERROR_CODES.INVALID_RESPONSE,
			status: 200,
		});
	});

	it('returns null-like invalid responses for non-JSON bodies', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => new Response('<html>not json</html>', { status: 200 })),
		);

		await expect(fetchHealth()).rejects.toMatchObject({
			code: CLIENT_ERROR_CODES.INVALID_RESPONSE,
		});
	});

	it('maps transport failures to NETWORK_ERROR', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => {
				throw new TypeError('offline');
			}),
		);

		await expect(fetchHealth()).rejects.toMatchObject({
			code: CLIENT_ERROR_CODES.NETWORK_ERROR,
		});
	});

	it('normalizes unknown errors for translation fallback', () => {
		const unknown = normalizeApiError(new Error('unexpected'));
		expect(unknown.code).toBe(CLIENT_ERROR_CODES.UNKNOWN);
		expect(normalizeApiError(unknown)).toBe(unknown);
	});

	it('resolves stored or system theme preferences', () => {
		expect(resolveTheme('dark', false)).toBe('dark');
		expect(resolveTheme('light', true)).toBe('light');
		expect(resolveTheme(null, true)).toBe('dark');
		expect(resolveTheme('invalid', false)).toBe('light');
	});
});
