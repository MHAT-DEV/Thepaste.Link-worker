import { describe, expect, it } from 'vitest';
import {
	ROOT_PUBLIC_FILES,
	RESERVED_ROOT_SEGMENTS,
	isApiPath,
	isReservedRootSegment,
} from '../src/shared/routing';

describe('routing namespace helpers', () => {
	it('recognizes API paths including the bare prefix', () => {
		expect(isApiPath('/api')).toBe(true);
		expect(isApiPath('/api/')).toBe(true);
		expect(isApiPath('/api/health')).toBe(true);
		expect(isApiPath('/apiary')).toBe(false);
		expect(isApiPath('/')).toBe(false);
		expect(isApiPath('/abc123')).toBe(false);
	});

	it('reserves every application route and public root file', () => {
		for (const segment of ['api', 'assets', 'login', 'register', 'change-password', 'dashboard', 'admin', 'p', 'u', 'links', 'pastes', 'appeal', 'bio', 'docs', 'feedback', 'message', 'random']) {
			expect(isReservedRootSegment(segment)).toBe(true);
			expect(isReservedRootSegment(`/${segment}`)).toBe(false);
			expect(isReservedRootSegment(` ${segment.toUpperCase()} `)).toBe(true);
		}

		for (const file of ROOT_PUBLIC_FILES) {
			expect(isReservedRootSegment(file)).toBe(true);
		}

		expect(RESERVED_ROOT_SEGMENTS).toEqual([
			'api',
			'assets',
			'login',
			'register',
			'change-password',
			'dashboard',
			'admin',
			'p',
			'u',
			'links',
			'pastes',
			'appeal',
			'bio',
			'docs',
			'feedback',
			'message',
			'random',
			'test-bindings',
		]);

		// `/u/:username` is the only canonical Link-in-Bio prefix; `@` is never
		// reserved, redirected, or aliased.
		expect(isReservedRootSegment('u')).toBe(true);
		expect(RESERVED_ROOT_SEGMENTS).not.toContain('@');
		expect(isReservedRootSegment('@demo')).toBe(false);
	});

	it('allows ordinary short-code candidates that are not reserved', () => {
		for (const segment of ['abc123', 'my-link', 'about', '']) {
			expect(isReservedRootSegment(segment)).toBe(false);
		}
	});
});
