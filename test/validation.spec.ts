import { describe, expect, it } from 'vitest';
import { API_ERROR_CODES } from '../src/shared/api';
import { ApiProblem } from '../worker/http/problem';
import {
	readJsonBody,
	readStringField,
	requireObject,
	ValidationCollector,
	VALIDATION_CODES,
} from '../worker/http/validation';

describe('API validation foundation', () => {
	it('parses JSON request bodies', async () => {
		const request = new Request('http://example.com/api/example', {
			method: 'POST',
			headers: { 'content-type': 'application/json; charset=utf-8' },
			body: JSON.stringify({ title: 'Hello' }),
		});
		await expect(readJsonBody(request)).resolves.toEqual({ title: 'Hello' });
	});

	it('accepts structured JSON media types', async () => {
		const request = new Request('http://example.com/api/example', {
			method: 'POST',
			headers: { 'content-type': 'application/problem+json' },
			body: '{"detail":"ok"}',
		});
		await expect(readJsonBody(request)).resolves.toEqual({ detail: 'ok' });
	});

	it('rejects malformed or empty JSON', async () => {
		const malformed = new Request('http://example.com/api/example', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: '{not-json',
		});
		await expect(readJsonBody(malformed)).rejects.toMatchObject({
			status: 400,
			code: API_ERROR_CODES.INVALID_JSON,
		});

		const empty = new Request('http://example.com/api/example', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: '   ',
		});
		await expect(readJsonBody(empty)).rejects.toMatchObject({
			status: 400,
			code: API_ERROR_CODES.INVALID_JSON,
		});
	});

	it('rejects unsupported content types', async () => {
		const request = new Request('http://example.com/api/example', {
			method: 'POST',
			headers: { 'content-type': 'text/plain' },
			body: '{"title":"Hello"}',
		});
		await expect(readJsonBody(request)).rejects.toMatchObject({
			status: 415,
			code: API_ERROR_CODES.UNSUPPORTED_MEDIA_TYPE,
		});
	});

	it('rejects payloads over the byte limit', async () => {
		const request = new Request('http://example.com/api/example', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: '{"value":"too long"}',
		});
		await expect(readJsonBody(request, { maxBytes: 5 })).rejects.toMatchObject({
			status: 413,
			code: API_ERROR_CODES.PAYLOAD_TOO_LARGE,
			params: { maxBytes: 5 },
		});
	});

	it('collects field issues and throws a validation problem', () => {
		const collector = new ValidationCollector();
		const source = requireObject(
			{ title: '   ', bio: ['not', 'a', 'string'], handle: 'a' },
			collector,
		);
		expect(source).toBeDefined();
		if (!source) return;

		expect(readStringField(source, 'title', collector, { required: true })).toBeUndefined();
		expect(readStringField(source, 'bio', collector)).toBeUndefined();
		expect(readStringField(source, 'handle', collector, { minLength: 3, pattern: /^[a-z]{3,}$/ })).toBe('a');

		expect(collector.hasIssues).toBe(true);
		expect(collector.issues).toEqual([
			{ path: 'title', code: VALIDATION_CODES.REQUIRED },
			{ path: 'bio', code: VALIDATION_CODES.TYPE },
			{ path: 'handle', code: VALIDATION_CODES.TOO_SHORT, params: { min: 3 } },
			{ path: 'handle', code: VALIDATION_CODES.PATTERN },
		]);

		expect(() => collector.throwIfInvalid()).toThrow(ApiProblem);
		try {
			collector.throwIfInvalid();
		} catch (error) {
			expect(error).toBeInstanceOf(ApiProblem);
			const problem = error as ApiProblem;
			expect(problem.status).toBe(422);
			expect(problem.code).toBe(API_ERROR_CODES.VALIDATION_FAILED);
			expect(problem.issues).toHaveLength(4);
		}
	});

	it('flags non-object roots', () => {
		const collector = new ValidationCollector();
		expect(requireObject(['not', 'an', 'object'], collector)).toBeUndefined();
		expect(collector.issues).toEqual([{ path: 'body', code: VALIDATION_CODES.TYPE }]);
	});
});
