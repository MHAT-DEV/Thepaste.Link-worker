import { LINK_COUNTDOWN_SECONDS, matchShortLinkRootPath } from '../../src/shared/links';
import en from '../../src/locales/en/common.json';
import th from '../../src/locales/th/common.json';
import { API_ERROR_CODES } from '../../src/shared/api';
import {
	enforcePasswordAttemptLimit,
	hasValidAccessGrant,
	issueAccessGrant,
	verifyItemPassword,
} from '../access/password';
import { ApiProblem } from '../http/problem';
import { applySecurityHeaders, type SecurityProfile } from '../http/security';
import { findActiveLinkByCode, incrementLinkClickCount } from '../links/service';
import { recordAnalyticsEvent } from '../analytics/service';

function applyShortLinkHeaders(
	response: Response,
	profile: SecurityProfile,
	requestId: string,
): Response {
	const hardened = applySecurityHeaders(response, profile, requestId);
	hardened.headers.set('Cache-Control', 'no-store');
	hardened.headers.set('Referrer-Policy', 'no-referrer');
	hardened.headers.set('X-Robots-Tag', 'noindex, nofollow');
	return hardened;
}

function plainResponse(
	status: number,
	body: BodyInit | null,
	requestId: string,
	extra?: HeadersInit,
): Response {
	const headers = new Headers(extra);
	headers.set('Content-Type', 'text/plain; charset=utf-8');
	headers.set('Cache-Control', 'no-store');
	return applyShortLinkHeaders(new Response(body, { status, headers }), 'plain', requestId);
}

function escapeHtml(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

type CountdownCopy = typeof en.links.countdown | typeof th.links.countdown;

function countdownCopy(language: 'th' | 'en'): CountdownCopy {
	return language === 'en' ? en.links.countdown : th.links.countdown;
}

function localizedSecondsSentence(template: string, seconds: number): string {
	const parts = template.split('{{seconds}}');
	const span = `<span data-countdown-seconds>${seconds}</span>`;
	return parts.map((part) => escapeHtml(part)).join(span);
}

function countdownHtml(code: string, seconds: number, language: 'th' | 'en'): string {
	const copy = countdownCopy(language);
	const continuePath = `/${encodeURIComponent(code)}/go`;
	const countdownText = localizedSecondsSentence(copy.redirecting, seconds);
	const eyebrow = escapeHtml(copy.eyebrow.replace('{{code}}', code));
	const documentTitle = escapeHtml(copy.documentTitle.replace('{{title}}', copy.title));
	return `<!doctype html>
<html lang="${language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${documentTitle}</title>
<meta name="theme-color" content="#f5f6fc">
<script src="/theme-init.js"></script>
<link rel="stylesheet" href="/countdown.css">
<script src="/countdown.js" defer></script>
</head>
<body>
<main class="countdown" data-countdown-root data-seconds="${seconds}" data-continue-url="${continuePath}">
<p class="countdown-eyebrow">${eyebrow}</p>
<h1>${escapeHtml(copy.heading)}</h1>
<p class="countdown-count" aria-live="polite">${countdownText}</p>
<a class="countdown-action" href="${continuePath}" data-continue-link>${escapeHtml(copy.continue)}</a>
<p class="countdown-hint">${escapeHtml(copy.hint)}</p>
<noscript><p class="countdown-hint">${escapeHtml(copy.noscript)}</p></noscript>
<nav class="countdown-language" aria-label="${escapeHtml(copy.languageLabel)}">
<a href="/${encodeURIComponent(code)}?lang=th" hreflang="th">${escapeHtml(copy.languageThai)}</a>
<a href="/${encodeURIComponent(code)}?lang=en" hreflang="en">${escapeHtml(copy.languageEnglish)}</a>
</nav>
</main>
</body>
</html>`;
}

function countdownResponse(
	request: Request,
	code: string,
	seconds: number,
	language: 'th' | 'en',
	requestId: string,
): Response {
	const html = countdownHtml(code, seconds, language);
	const headers = new Headers({
		'Content-Type': 'text/html; charset=utf-8',
		'Cache-Control': 'no-store',
		'Content-Length': String(new TextEncoder().encode(html).byteLength),
	});
	const body = request.method === 'HEAD' ? null : html;
	return applyShortLinkHeaders(
		new Response(body, { status: 200, headers }),
		'html',
		requestId,
	);
}

function resolveLanguage(url: URL): 'th' | 'en' {
	const raw = url.searchParams.get('lang');
	if (!raw) return 'th';
	const base = raw.trim().toLowerCase().split(/[-_]/)[0];
	return base === 'en' ? 'en' : 'th';
}

type PasswordGateCopy = typeof en.links.passwordGate | typeof th.links.passwordGate;

function passwordGateCopy(language: 'th' | 'en'): PasswordGateCopy {
	return language === 'en' ? en.links.passwordGate : th.links.passwordGate;
}

function passwordGateHtml(
	code: string,
	language: 'th' | 'en',
	error: string | null,
): string {
	const copy = passwordGateCopy(language);
	const action = `/${encodeURIComponent(code)}/unlock`;
	const documentTitle = escapeHtml(copy.documentTitle.replace('{{title}}', copy.title));
	return `<!doctype html>
<html lang="${language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${documentTitle}</title>
<meta name="theme-color" content="#f5f6fc">
<script src="/theme-init.js"></script>
<link rel="stylesheet" href="/countdown.css">
</head>
<body>
<main class="countdown">
<p class="countdown-eyebrow">${escapeHtml(copy.eyebrow.replace('{{code}}', code))}</p>
<h1>${escapeHtml(copy.heading)}</h1>
<p class="countdown-hint">${escapeHtml(copy.hint)}</p>
<form class="countdown-form" method="post" action="${action}">
<label for="password">${escapeHtml(copy.passwordLabel)}</label>
<input id="password" name="password" type="password" autocomplete="current-password" required maxlength="128">
<button class="countdown-action" type="submit">${escapeHtml(copy.submit)}</button>
</form>
${error ? `<p class="countdown-error" role="alert">${escapeHtml(error)}</p>` : ''}
<nav class="countdown-language" aria-label="${escapeHtml(copy.languageLabel)}">
<a href="/${encodeURIComponent(code)}?lang=th" hreflang="th">${escapeHtml(copy.languageThai)}</a>
<a href="/${encodeURIComponent(code)}?lang=en" hreflang="en">${escapeHtml(copy.languageEnglish)}</a>
</nav>
</main>
</body>
</html>`;
}

function passwordGateResponse(
	request: Request,
	code: string,
	language: 'th' | 'en',
	requestId: string,
	error: string | null = null,
	status = 200,
): Response {
	const html = passwordGateHtml(code, language, error);
	const headers = new Headers({
		'Content-Type': 'text/html; charset=utf-8',
		'Cache-Control': 'no-store',
		'Content-Length': String(new TextEncoder().encode(html).byteLength),
	});
	const body = request.method === 'HEAD' ? null : html;
	return applyShortLinkHeaders(new Response(body, { status, headers }), 'html', requestId);
}

async function isShortLinkAuthorized(
	request: Request,
	env: Env,
	target: { id: string; passwordHash: string | null; passwordVersion: number },
): Promise<boolean> {
	if (target.passwordHash === null) return true;
	return hasValidAccessGrant(
		env.DB,
		request,
		{ itemType: 'short_link', itemId: target.id },
		target.passwordVersion,
	);
}

const PASSWORD_FORM_MAX_BYTES = 4 * 1024;

async function readPasswordForm(request: Request): Promise<string | null> {
	const contentType = request.headers.get('content-type') ?? '';
	if (!contentType.toLowerCase().startsWith('application/x-www-form-urlencoded')) {
		return null;
	}
	const declared = request.headers.get('content-length');
	if (declared && Number(declared) > PASSWORD_FORM_MAX_BYTES) return null;
	const text = await request.text();
	if (text.length > PASSWORD_FORM_MAX_BYTES) return null;
	const password = new URLSearchParams(text).get('password');
	return password && password.length <= 128 ? password : null;
}

async function handleShortLinkUnlock(
	request: Request,
	env: Env,
	requestId: string,
	code: string,
	url: URL,
): Promise<Response> {
	const language = resolveLanguage(url);
	const target = await findActiveLinkByCode(env.DB, code);
	if (!target) return plainResponse(404, 'Not Found', requestId);
	if (target.passwordHash === null) {
		const headers = new Headers({ Location: `/${encodeURIComponent(target.code)}` });
		return applyShortLinkHeaders(
			new Response(null, { status: 303, headers }),
			'plain',
			requestId,
		);
	}

	const password = await readPasswordForm(request);
	if (password === null) {
		return passwordGateResponse(
			request,
			target.code,
			language,
			requestId,
			passwordGateCopy(language).required,
			400,
		);
	}

	try {
		await enforcePasswordAttemptLimit(
			env.DB,
			{ itemType: 'short_link', itemId: target.id },
			request,
		);
		const valid = await verifyItemPassword(password, target.passwordHash);
		if (!valid) {
			return passwordGateResponse(
				request,
				target.code,
				language,
				requestId,
				passwordGateCopy(language).incorrect,
				401,
			);
		}
		const cookie = await issueAccessGrant(
			env.DB,
			{ itemType: 'short_link', itemId: target.id },
			target.passwordVersion,
		);
		const headers = new Headers({
			Location: `/${encodeURIComponent(target.code)}`,
			'Set-Cookie': cookie,
		});
		return applyShortLinkHeaders(
			new Response(null, { status: 303, headers }),
			'plain',
			requestId,
		);
	} catch (error) {
		if (error instanceof ApiProblem && error.code === API_ERROR_CODES.RATE_LIMITED) {
			return passwordGateResponse(
				request,
				target.code,
				language,
				requestId,
				passwordGateCopy(language).rateLimited,
				429,
			);
		}
		throw error;
	}
}

/**
 * Resolves root-level short-link requests:
 *   GET /:code      -> 200 HTML countdown page (no destination, no click)
 *   GET /:code/go   -> 302 redirect + best-effort click increment
 * Returns null only for paths that are not short-link paths so normal
 * static-asset / SPA routing can continue.
 */
export async function handleShortLinkRoute(
	request: Request,
	env: Env,
	requestId: string,
	ctx: ExecutionContext,
): Promise<Response | null> {
	const url = new URL(request.url);
	const match = matchShortLinkRootPath(url.pathname);
	if (!match) return null;

	if (match.action === 'unlock') {
		if (request.method !== 'POST') {
			return plainResponse(
				405,
				request.method === 'HEAD' ? null : 'Method Not Allowed',
				requestId,
				{ Allow: 'POST' },
			);
		}
		return handleShortLinkUnlock(request, env, requestId, match.code, url);
	}

	if (match.action === 'go') {
		if (request.method !== 'GET') {
			return plainResponse(
				405,
				request.method === 'HEAD' ? null : 'Method Not Allowed',
				requestId,
				{ Allow: 'GET' },
			);
		}

		const target = await findActiveLinkByCode(env.DB, match.code);
		if (!target) {
			return plainResponse(404, 'Not Found', requestId);
		}
		if (!(await isShortLinkAuthorized(request, env, target))) {
			// No destination, no countdown and no click increment before the
			// password grant is verified.
			return passwordGateResponse(
				request,
				target.code,
				resolveLanguage(url),
				requestId,
				null,
				401,
			);
		}

		// Counting is best-effort: a counter failure is logged but never blocks
		// the redirect. Awaiting keeps the increment deterministic for callers.
		try {
			await incrementLinkClickCount(env.DB, target.id);
		} catch (error) {
			console.error(
				JSON.stringify({
					level: 'error',
					message: 'Failed to increment short-link click count',
					requestId,
					code: target.code,
					error: error instanceof Error ? error.message : String(error),
				}),
			);
		}

		// Delayed analytics is recorded off the response path so it can never
		// delay or break the redirect. It is a separate system from click_count.
		ctx.waitUntil(
			recordAnalyticsEvent(env.DB, env, request, {
				eventType: 'view',
				contentType: 'short_link',
				contentId: target.id,
				ownerUserId: target.ownerUserId,
				guestKeyHash: target.guestKeyHash,
			}).catch(() => false),
		);

		const headers = new Headers({
			Location: target.destination,
			'Cache-Control': 'no-store',
		});
		return applyShortLinkHeaders(
			new Response(null, { status: 302, headers }),
			'redirect',
			requestId,
		);
	}

	if (request.method !== 'GET' && request.method !== 'HEAD') {
		return plainResponse(
			405,
			request.method === 'HEAD' ? null : 'Method Not Allowed',
			requestId,
			{ Allow: 'GET, HEAD' },
		);
	}

	const target = await findActiveLinkByCode(env.DB, match.code);
	if (!target) {
		return plainResponse(404, request.method === 'HEAD' ? null : 'Not Found', requestId);
	}

	if (!(await isShortLinkAuthorized(request, env, target))) {
		return passwordGateResponse(
			request,
			target.code,
			resolveLanguage(url),
			requestId,
			null,
			401,
		);
	}

	const seconds = LINK_COUNTDOWN_SECONDS[target.ownerType];
	return countdownResponse(request, target.code, seconds, resolveLanguage(url), requestId);
}
