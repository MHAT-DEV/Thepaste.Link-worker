import type {
	AnalyticsBrowserBucket,
	AnalyticsDeviceBucket,
	AnalyticsOsBucket,
} from '../../src/shared/analytics';

export type AnalyticsRejectionReason = 'bot' | 'prefetch' | 'method';

export interface AnalyticsClassification {
	eligible: boolean;
	reason?: AnalyticsRejectionReason;
	device: AnalyticsDeviceBucket;
	browser: AnalyticsBrowserBucket;
	os: AnalyticsOsBucket;
}

/**
 * Conservative crawler/automation tokens. Matching is best effort: it never
 * claims perfect bot detection, and a false negative only adds one aggregate
 * event without storing any identifier beyond the rotating HMAC key.
 */
const BOT_PATTERN =
	/\b(?:bot|crawler|spider|slurp)\b|archiver|facebookexternalhit|embedly|outbrain|vkshare|w3c_validator|bitlybot|skypeuripreview|nuzzel|qwantify|pinterestbot|redditbot|applebot|ahrefs|semrush|mj12|dotbot|petalbot|headlesschrome|lighthouse|pingdom|uptime|python-requests|python-urllib|go-http-client|okhttp|node-fetch|undici|curl\/|wget\/|axios\//i;

const PREFETCH_PATTERN = /prefetch|prerender|preview/i;

function headerHasPrefetchIntent(headers: Headers): boolean {
	for (const name of ['sec-purpose', 'purpose', 'x-purpose', 'x-moz']) {
		const value = headers.get(name);
		if (value && PREFETCH_PATTERN.test(value)) return true;
	}
	return false;
}

export function classifyDevice(userAgent: string): AnalyticsDeviceBucket {
	const ua = userAgent;
	if (ua.trim().length === 0) return 'other';
	if (/ipad|tablet|playbook|silk|kindle/i.test(ua)) return 'tablet';
	if (/android/i.test(ua) && !/mobile/i.test(ua)) return 'tablet';
	if (/mobi|iphone|ipod|windows phone/i.test(ua)) return 'mobile';
	return 'desktop';
}

export function classifyBrowser(userAgent: string): AnalyticsBrowserBucket {
	if (/edg(?:e|a|ios)?\//i.test(userAgent)) return 'edge';
	if (/chrome\/|crios\//i.test(userAgent)) return 'chrome';
	if (/firefox\/|fxios\//i.test(userAgent)) return 'firefox';
	if (/safari\//i.test(userAgent)) return 'safari';
	return 'other';
}

export function classifyOperatingSystem(userAgent: string): AnalyticsOsBucket {
	if (/iphone|ipad|ipod/i.test(userAgent)) return 'ios';
	if (/android/i.test(userAgent)) return 'android';
	if (/windows/i.test(userAgent)) return 'windows';
	if (/macintosh|mac os x/i.test(userAgent)) return 'macos';
	if (/linux|x11/i.test(userAgent)) return 'linux';
	return 'other';
}

/**
 * Decides whether a request is a real user view. Only GET requests count; bot,
 * crawler, prefetch, and prerender traffic is excluded where detectable.
 */
export function classifyAnalyticsRequest(request: Request): AnalyticsClassification {
	const userAgent = request.headers.get('user-agent') ?? '';
	const device = classifyDevice(userAgent);
	const browser = classifyBrowser(userAgent);
	const os = classifyOperatingSystem(userAgent);

	if (request.method !== 'GET') {
		return { eligible: false, reason: 'method', device, browser, os };
	}
	if (headerHasPrefetchIntent(request.headers)) {
		return { eligible: false, reason: 'prefetch', device, browser, os };
	}
	if (BOT_PATTERN.test(userAgent)) {
		return { eligible: false, reason: 'bot', device, browser, os };
	}
	return { eligible: true, device, browser, os };
}

const HOST_PATTERN = /^[a-z0-9](?:[a-z0-9.-]{0,126})$/;

/**
 * Reduces a Referer header to a bounded host bucket. Full referrer URLs,
 * paths, and query strings are never stored.
 */
export function normalizeReferrer(referer: string | null, selfOrigin?: string): string {
	if (!referer) return 'direct';
	let parsed: URL;
	try {
		parsed = new URL(referer);
	} catch {
		return 'direct';
	}
	if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return 'direct';
	if (selfOrigin && parsed.origin === selfOrigin) return 'internal';
	const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
	if (host.length === 0 || host.length > 128 || !HOST_PATTERN.test(host)) return 'direct';
	return host;
}

/** Cloudflare country metadata, accepted only when it looks trustworthy. */
export function countryFromRequest(request: Request): string | null {
	const cf = (request as Request & { cf?: { country?: unknown } }).cf;
	const country = typeof cf?.country === 'string' ? cf.country.trim().toUpperCase() : '';
	return /^[A-Z]{2}$/.test(country) && country !== 'XX' && country !== 'T1' ? country : null;
}
