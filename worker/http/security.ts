export type SecurityProfile = 'api' | 'html' | 'plain' | 'redirect' | 'image';

const COMMON_SECURITY_HEADERS: ReadonlyArray<readonly [string, string]> = [
	['X-Content-Type-Options', 'nosniff'],
	['Referrer-Policy', 'strict-origin-when-cross-origin'],
	['X-Frame-Options', 'DENY'],
	['Permissions-Policy', 'camera=(), geolocation=(), microphone=(), payment=(), usb=()'],
	['Cross-Origin-Opener-Policy', 'same-origin'],
	['Cross-Origin-Resource-Policy', 'same-origin'],
	['Strict-Transport-Security', 'max-age=31536000'],
];

const CONTENT_SECURITY_POLICIES: Record<Exclude<SecurityProfile, 'redirect'>, string> = {
	api: "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
	html:
		"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; " +
		"connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; manifest-src 'self'",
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
