import { DOCS_ARTICLES } from '../../src/content/docs/manifest';
import { SITE_ORIGIN, toCanonicalUrl } from '../../src/shared/seo';
import {
	ARD_MANIFEST_PATH,
	LLMS_TXT_PATH,
	renderArdManifest,
	renderLlmsTxt,
} from '../discovery/catalog';
import { applySecurityHeaders } from '../http/security';

export interface SitemapEntry {
	path: string;
	lastModified?: string;
}

const SITEMAP_CACHE_CONTROL = 'public, max-age=3600, stale-while-revalidate=86400';
const ROBOTS_CACHE_CONTROL = 'public, max-age=86400';
const DISCOVERY_CACHE_CONTROL = 'public, max-age=3600, stale-while-revalidate=86400';

/**
 * Static, publicly indexable website routes only. User content, short-link
 * redirect endpoints, account pages, dashboards, and APIs are intentionally
 * absent: a sitemap must never enumerate or expose private resources.
 */
export function buildSitemapEntries(): readonly SitemapEntry[] {
	const entries: SitemapEntry[] = [
		{ path: '/' },
		{ path: '/docs' },
		{ path: '/feedback' },
		{ path: '/appeal' },
	];
	for (const article of DOCS_ARTICLES) {
		entries.push({ path: article.path, lastModified: article.updatedAt });
	}
	const seen = new Set<string>();
	return entries.filter((entry) => {
		const canonical = toCanonicalUrl(entry.path);
		if (seen.has(canonical)) return false;
		seen.add(canonical);
		return true;
	});
}

function escapeXml(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&apos;');
}

export function renderSitemap(entries: readonly SitemapEntry[] = buildSitemapEntries()): string {
	const lines = [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
	];
	for (const entry of entries) {
		lines.push('\t<url>');
		lines.push(`\t\t<loc>${escapeXml(toCanonicalUrl(entry.path))}</loc>`);
		if (entry.lastModified) {
			lines.push(`\t\t<lastmod>${escapeXml(entry.lastModified)}</lastmod>`);
		}
		lines.push('\t</url>');
	}
	lines.push('</urlset>', '');
	return lines.join('\n');
}

export const ROBOTS_TXT = [
	'User-agent: *',
	'Allow: /',
	'Disallow: /api/',
	'Disallow: /admin',
	'Disallow: /dashboard',
	'Disallow: /login',
	'Disallow: /register',
	'Disallow: /change-password',
	'Disallow: /links',
	'Disallow: /pastes',
	'Disallow: /bio',
	'Disallow: /feedback/mine',
	'Disallow: /feedback/new',
	'',
	`Sitemap: ${SITE_ORIGIN}/sitemap.xml`,
	`Agentmap: ${SITE_ORIGIN}${ARD_MANIFEST_PATH}`,
	'',
].join('\n');

function textResponse(
	request: Request,
	body: string,
	contentType: string,
	cacheControl: string,
	requestId: string,
): Response {
	const headers = new Headers({
		'Content-Type': contentType,
		'Cache-Control': cacheControl,
		'Content-Length': String(new TextEncoder().encode(body).byteLength),
	});
	const response = new Response(request.method === 'HEAD' ? null : body, { status: 200, headers });
	return applySecurityHeaders(response, 'plain', requestId);
}

function methodNotAllowed(requestId: string): Response {
	return applySecurityHeaders(
		new Response('Method Not Allowed', {
			status: 405,
			headers: {
				Allow: 'GET, HEAD',
				'Content-Type': 'text/plain; charset=utf-8',
				'Cache-Control': 'no-store',
			},
		}),
		'plain',
		requestId,
	);
}

function discoveryNotFound(request: Request, requestId: string): Response {
	return applySecurityHeaders(
		new Response(request.method === 'HEAD' ? null : 'Not Found', {
			status: 404,
			headers: {
				'Content-Type': 'text/plain; charset=utf-8',
				'Cache-Control': 'no-store',
			},
		}),
		'plain',
		requestId,
	);
}

/** Serves public SEO and agent-discovery resources before short-link resolution. */
export function handleSeoRoute(request: Request, requestId: string): Response | null {
	const pathname = new URL(request.url).pathname;
	const isKnownResource =
		pathname === '/sitemap.xml' ||
		pathname === '/robots.txt' ||
		pathname === LLMS_TXT_PATH ||
		pathname === ARD_MANIFEST_PATH;
	const isDiscoveryPath =
		pathname.startsWith('/.well-known/') || pathname.startsWith(`${LLMS_TXT_PATH}/`);
	if (!isKnownResource && !isDiscoveryPath) return null;
	if (isKnownResource && request.method !== 'GET' && request.method !== 'HEAD') {
		return methodNotAllowed(requestId);
	}
	if (!isKnownResource) return discoveryNotFound(request, requestId);

	if (pathname === '/robots.txt') {
		return textResponse(
			request,
			ROBOTS_TXT,
			'text/plain; charset=utf-8',
			ROBOTS_CACHE_CONTROL,
			requestId,
		);
	}
	if (pathname === LLMS_TXT_PATH) {
		return textResponse(
			request,
			renderLlmsTxt(),
			'text/plain; charset=utf-8',
			DISCOVERY_CACHE_CONTROL,
			requestId,
		);
	}
	if (pathname === ARD_MANIFEST_PATH) {
		return textResponse(
			request,
			renderArdManifest(),
			'application/json; charset=utf-8',
			DISCOVERY_CACHE_CONTROL,
			requestId,
		);
	}

	return textResponse(
		request,
		renderSitemap(),
		'application/xml; charset=utf-8',
		SITEMAP_CACHE_CONTROL,
		requestId,
	);
}
