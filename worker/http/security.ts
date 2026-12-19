export type SecurityProfile = 'api' | 'html' | 'plain' | 'redirect' | 'image';

// HSTS stage 1: one year on the apex only. `includeSubDomains` requires a
// complete inventory and HTTPS audit of every subdomain; `preload` additionally
// requires includeSubDomains and explicit owner approval. Neither is enabled.
export const STRICT_TRANSPORT_SECURITY = 'max-age=31536000';

/**
 * SHA-256 of the normalized (LF) contents of public/theme-init.js, inlined into
 * index.html at build time. test/security-headers.spec.ts recomputes it from
 * the file, so changing the initializer without updating this value fails CI.
 */
export const THEME_INIT_SCRIPT_HASH =
	'sha256-0+AmS6j3fJ4dImu4JEWmgdzKwWzuPpqm5WJv9eEUf9E=';

const COMMON_SECURITY_HEADERS: ReadonlyArray<readonly [string, string]> = [
	['X-Content-Type-Options', 'nosniff'],
	['Referrer-Policy', 'strict-origin-when-cross-origin'],
	['X-Frame-Options', 'DENY'],
	['Permissions-Policy', 'camera=(), geolocation=(), microphone=(), payment=(), usb=()'],
	['Cross-Origin-Opener-Policy', 'same-origin'],
	['Cross-Origin-Resource-Policy', 'same-origin'],
	['Strict-Transport-Security', STRICT_TRANSPORT_SECURITY],
];

const CONTENT_SECURITY_POLICIES: Record<Exclude<SecurityProfile, 'redirect'>, string> = {
	api: "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
	// Cloudflare Web Analytics injects its beacon at the edge on this zone. The
	// element-only allowance keeps script-src at 'self' for everything else,
	// and connect-src names the single RUM endpoint the beacon reports to.
	// The hash authorizes only the inline pre-paint theme initializer in
	// index.html; the matching external /theme-init.js stays available to
	// Worker-generated redirect pages.
	html:
		"default-src 'self'; " +
		`script-src 'self' '${THEME_INIT_SCRIPT_HASH}'; ` +
		`script-src-elem 'self' '${THEME_INIT_SCRIPT_HASH}' https://static.cloudflareinsights.com; ` +
		"require-trusted-types-for 'script'; trusted-types thepaste-jsonld; " +
		"style-src 'self'; img-src 'self' data:; font-src 'self'; " +
		"connect-src 'self' https://cloudflareinsights.com; " +
		"object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; manifest-src 'self'",
	plain: "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
	image: "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
};

const NO_BODY_STATUSES = new Set([204, 205, 304]);

function attachHeaders(headers: Headers, profile: SecurityProfile, requestId?: string): void {
	for (const [name, value] of COMMON_SECURITY_HEADERS) {
		headers.set(name, value);
	}
	if (profile === 'redirect') {
		headers.set('Content-Security-Policy', CONTENT_SECURITY_POLICIES.plain);
	} else {
		headers.set('Content-Security-Policy', CONTENT_SECURITY_POLICIES[profile]);
	}
	if (requestId) {
		headers.set('X-Request-Id', requestId);
	}
}

export function applySecurityHeaders(response: Response, profile: SecurityProfile, requestId?: string): Response {
	const headers = new Headers(response.headers);
	attachHeaders(headers, profile, requestId);
	const body = NO_BODY_STATUSES.has(response.status) ? null : response.body;
	return new Response(body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	});
}

export function createSecurityHeaders(profile: SecurityProfile, requestId?: string, extra?: HeadersInit): Headers {
	const headers = new Headers(extra);
	attachHeaders(headers, profile, requestId);
	return headers;
}
