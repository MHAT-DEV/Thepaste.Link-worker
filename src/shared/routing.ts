/**
 * Single source of truth for root-level names that must never be issued as
 * short codes or custom aliases. Keep in sync with wrangler.jsonc's
 * run_worker_first exclusions and docs/ROUTING.md.
 */

export const RESERVED_ROOT_SEGMENTS = [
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
	// Retired Phase 1 binding-check path kept as an SPA fallback for compatibility.
	'test-bindings',
] as const;

export const ROOT_PUBLIC_FILES = ['favicon.svg', 'theme-init.js'] as const;

export function isApiPath(pathname: string): boolean {
	return pathname === '/api' || pathname.startsWith('/api/');
}

export function isReservedRootSegment(segment: string): boolean {
	const normalized = segment.trim().toLowerCase();
	if (normalized.length === 0) return false;
	if ((RESERVED_ROOT_SEGMENTS as readonly string[]).includes(normalized)) return true;
	return (ROOT_PUBLIC_FILES as readonly string[]).includes(normalized);
}
