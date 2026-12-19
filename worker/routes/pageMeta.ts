import { APP_NAME, APP_ORIGIN } from '../../src/shared/app';
import { isBioUsername } from '../../src/shared/bio';
import { PASTE_ID_PATTERN } from '../../src/shared/pastes';
import {
	DEFAULT_SOCIAL_IMAGE_PATH,
	SOCIAL_IMAGE_HEIGHT,
	SOCIAL_IMAGE_WIDTH,
	toCanonicalUrl,
} from '../../src/shared/seo';
import { applySecurityHeaders } from '../http/security';

const GENERIC_DESCRIPTION =
	'Short links, link-in-bio pages, and pastes on one fast, private-by-default service.';

interface PageMetadata {
	title: string;
	description: string;
	canonical: string | null;
	robots: 'index, follow' | 'noindex, nofollow';
	ogType: 'website' | 'article' | 'profile';
}

function genericMetadata(): PageMetadata {
	return {
		title: APP_NAME,
		description: GENERIC_DESCRIPTION,
		canonical: null,
		robots: 'noindex, nofollow',
		ogType: 'website',
	};
}

function escapeHtml(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

/**
 * Serializes only fixed field names and escaped values. User content is never
 * interpolated as markup, so metadata cannot inject elements or attributes.
 */
function renderMetadata(metadata: PageMetadata): string {
	const image = `${APP_ORIGIN}${DEFAULT_SOCIAL_IMAGE_PATH}`;
	const lines = [
		`<title>${escapeHtml(metadata.title)}</title>`,
		`<meta name="description" content="${escapeHtml(metadata.description)}">`,
		`<meta name="robots" content="${metadata.robots}">`,
		`<meta property="og:site_name" content="${escapeHtml(APP_NAME)}">`,
		`<meta property="og:type" content="${metadata.ogType}">`,
		`<meta property="og:title" content="${escapeHtml(metadata.title)}">`,
		`<meta property="og:description" content="${escapeHtml(metadata.description)}">`,
		`<meta property="og:image" content="${image}">`,
		`<meta property="og:image:width" content="${SOCIAL_IMAGE_WIDTH}">`,
		`<meta property="og:image:height" content="${SOCIAL_IMAGE_HEIGHT}">`,
		`<meta property="og:image:alt" content="${escapeHtml(metadata.title)}">`,
		`<meta name="twitter:card" content="summary_large_image">`,
		`<meta name="twitter:title" content="${escapeHtml(metadata.title)}">`,
		`<meta name="twitter:description" content="${escapeHtml(metadata.description)}">`,
		`<meta name="twitter:image" content="${image}">`,
	];
	if (metadata.canonical !== null) {
		lines.push(`<meta property="og:url" content="${escapeHtml(metadata.canonical)}">`);
		lines.push(`<link rel="canonical" href="${escapeHtml(metadata.canonical)}">`);
	}
	return lines.join('\n');
}

/**
 * Removes the static head entries this Worker replaces. The source is the
 * trusted build-generated index.html, never user input.
 */
function stripManagedHeadTags(html: string): string {
	return html
		.replace(/<title>[\s\S]*?<\/title>\s*/i, '')
		.replace(
			/<meta\s+(?:name|property)="(?:description|robots|og:[^"]+|twitter:[^"]+)"[^>]*>\s*/gi,
			'',
		)
		.replace(/<link\s+rel="canonical"[^>]*>\s*/gi, '');
}

function injectMetadata(html: string, metadata: PageMetadata): string {
	const stripped = stripManagedHeadTags(html);
	const block = `${renderMetadata(metadata)}\n</head>`;
	return stripped.includes('</head>') ? stripped.replace('</head>', block) : stripped;
}

function isExpired(expiresAt: string | null, nowMs: number): boolean {
	if (expiresAt === null) return false;
	const parsed = Date.parse(expiresAt);
	return Number.isNaN(parsed) || parsed <= nowMs;
}

async function pasteMetadata(db: D1Database, id: string): Promise<PageMetadata> {
	if (!PASTE_ID_PATTERN.test(id)) return genericMetadata();
	const row = await db
		.prepare(
			`SELECT title, visibility, password_hash, expires_at
			 FROM pastes WHERE id = ? LIMIT 1`,
		)
		.bind(id)
		.first<{
			title: string;
			visibility: string;
			password_hash: string | null;
			expires_at: string | null;
		}>();
	if (
		!row ||
		row.visibility !== 'public' ||
		row.password_hash !== null ||
		isExpired(row.expires_at, Date.now())
	) {
		// Restricted content keeps a generic title and never enters an index.
		return genericMetadata();
	}
	const title = row.title.trim().length > 0 ? row.title.trim() : 'Text share';
	return {
		title: `${title} - ${APP_NAME}`,
		description: `Shared text on ${APP_NAME}.`,
		canonical: toCanonicalUrl(`/p/${encodeURIComponent(id)}`),
		robots: 'index, follow',
		ogType: 'article',
	};
}

async function bioMetadata(db: D1Database, username: string): Promise<PageMetadata> {
	if (!isBioUsername(username)) return genericMetadata();
	const row =
		(await db
			.prepare(
				`SELECT p.username, p.title, p.description, p.is_published, p.password_hash
				 FROM member_bio_pages p
				 INNER JOIN users u ON u.id = p.user_id
				 WHERE p.username = ? AND u.status = 'active'
				 LIMIT 1`,
			)
			.bind(username)
			.first<{
				username: string;
				title: string;
				description: string;
				is_published: number;
				password_hash: string | null;
			}>()) ??
		(await db
			.prepare(
				`SELECT username, title, description, is_published, password_hash
				 FROM guest_bio_pages WHERE username = ? LIMIT 1`,
			)
			.bind(username)
			.first<{
				username: string;
				title: string;
				description: string;
				is_published: number;
				password_hash: string | null;
			}>());
	if (!row || row.is_published !== 1 || row.password_hash !== null) {
		return genericMetadata();
	}
	const displayTitle = row.title.trim().length > 0 ? row.title.trim() : `@${row.username}`;
	const description =
		row.description.trim().length > 0
			? row.description.trim()
			: `Bio page for @${row.username} on ${APP_NAME}.`;
	return {
		title: `${displayTitle} (@${row.username}) - ${APP_NAME}`,
		description,
		canonical: toCanonicalUrl(`/u/${encodeURIComponent(row.username)}`),
		robots: 'index, follow',
		ogType: 'profile',
	};
}

async function resolveMetadata(
	request: Request,
	env: Env,
	match: { kind: 'paste' | 'bio'; segment: string | null },
): Promise<PageMetadata> {
	try {
		if (match.segment === null) return genericMetadata();
		let segment: string;
		try {
			segment = decodeURIComponent(match.segment);
		} catch {
			return genericMetadata();
		}
		return match.kind === 'paste'
			? await pasteMetadata(env.DB, segment)
			: await bioMetadata(env.DB, segment);
	} catch (error) {
		// Metadata is an enhancement: a lookup failure must not break the SPA.
		console.error(
			JSON.stringify({
				level: 'error',
				message: 'Failed to resolve page metadata',
				path: new URL(request.url).pathname,
				error: error instanceof Error ? error.message : String(error),
			}),
		);
		return genericMetadata();
	}
}

/**
 * Server-renders the social metadata for the two public dynamic SPA routes.
 * Crawlers that do not execute JavaScript still receive Open Graph and X card
 * tags; browsers receive the same shell and the React app hydrates normally.
 * Restricted content always gets generic noindex metadata.
 */
export async function handlePageMetadataRoute(
	request: Request,
	env: Env,
	requestId: string,
): Promise<Response | null> {
	if (request.method !== 'GET' && request.method !== 'HEAD') return null;
	const url = new URL(request.url);
	const parts = url.pathname.split('/').filter((part) => part.length > 0);
	if (parts.length === 0 || (parts[0] !== 'p' && parts[0] !== 'u')) return null;
	if (parts.length > 2) return null;
	// Static Assets are always bound in production. Tests call the handler with
	// a fake asset fetcher, and a missing binding must never break the SPA.
	if (!env.ASSETS) return null;

	const metadata = await resolveMetadata(request, env, {
		kind: parts[0] === 'p' ? 'paste' : 'bio',
		segment: parts[1] ?? null,
	});

	const assetResponse = await env.ASSETS.fetch(
		new Request(new URL('/', url).toString(), {
			method: 'GET',
			headers: { Accept: 'text/html' },
		}),
	);
	const html = await assetResponse.text();
	const headers = new Headers(assetResponse.headers);
	headers.delete('content-length');
	headers.delete('content-encoding');
	headers.delete('etag');
	headers.delete('last-modified');
	headers.set('Cache-Control', 'no-store');

	const body = request.method === 'HEAD' ? null : injectMetadata(html, metadata);
	return applySecurityHeaders(
		new Response(body, { status: 200, headers }),
		'html',
		requestId,
	);
}
