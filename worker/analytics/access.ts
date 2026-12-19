import type { AnalyticsContentType } from '../../src/shared/analytics';
import type { MemberTier } from '../../src/shared/membership';
import { GUEST_COOKIE_NAME, isGuestToken } from '../../src/shared/links';
import { readCookie } from '../auth/cookies';
import { lookupSession } from '../auth/sessions';
import { sha256Hex } from '../auth/tokens';
import { API_ERROR_CODES } from '../../src/shared/api';
import { ApiProblem } from '../http/problem';

export interface AnalyticsPrincipal {
	ownerUserId: string | null;
	guestKeyHash: string | null;
	membership: MemberTier | null;
}

/**
 * Read-only principal resolution: never mints a guest identity for an
 * analytics request. A visitor without a session or guest cookie simply has
 * no owned content.
 */
export async function resolveAnalyticsPrincipal(
	db: D1Database,
	request: Request,
): Promise<AnalyticsPrincipal> {
	const session = await lookupSession(db, request);
	if (session.status === 'active') {
		return {
			ownerUserId: session.user.id,
			guestKeyHash: null,
			membership: session.user.membership,
		};
	}
	if (session.status === 'disabled') {
		throw new ApiProblem(403, API_ERROR_CODES.ACCOUNT_DISABLED);
	}
	const token = readCookie(request, GUEST_COOKIE_NAME);
	if (token !== null && isGuestToken(token)) {
		return {
			ownerUserId: null,
			guestKeyHash: await sha256Hex(token),
			membership: null,
		};
	}
	return { ownerUserId: null, guestKeyHash: null, membership: null };
}

function ownerClause(principal: AnalyticsPrincipal): { sql: string; binds: unknown[] } {
	if (principal.ownerUserId !== null) {
		return { sql: 'owner_user_id = ?', binds: [principal.ownerUserId] };
	}
	if (principal.guestKeyHash !== null) {
		return { sql: 'guest_key_hash = ?', binds: [principal.guestKeyHash] };
	}
	return { sql: '0 = 1', binds: [] };
}

export interface AnalyticsItemIdentity {
	label: string;
}

/** Returns the label only when the principal currently owns the item. */
export async function resolveOwnedAnalyticsItem(
	db: D1Database,
	principal: AnalyticsPrincipal,
	contentType: AnalyticsContentType,
	id: string,
): Promise<AnalyticsItemIdentity | null> {
	const owner = ownerClause(principal);
	if (contentType === 'short_link') {
		const row = await db
			.prepare(`SELECT code FROM short_links WHERE id = ? AND ${owner.sql} LIMIT 1`)
			.bind(id, ...owner.binds)
			.first<{ code: string }>();
		return row ? { label: row.code } : null;
	}
	if (contentType === 'paste') {
		const row = await db
			.prepare(`SELECT title FROM pastes WHERE id = ? AND ${owner.sql} LIMIT 1`)
			.bind(id, ...owner.binds)
			.first<{ title: string }>();
		return row ? { label: row.title.trim() || 'Text share' } : null;
	}

	if (principal.ownerUserId !== null) {
		const row = await db
			.prepare(
				`SELECT username, title FROM member_bio_pages
				 WHERE id = ? AND user_id = ? LIMIT 1`,
			)
			.bind(id, principal.ownerUserId)
			.first<{ username: string; title: string }>();
		return row ? { label: `@${row.username}` } : null;
	}
	if (principal.guestKeyHash !== null) {
		const row = await db
			.prepare(
				`SELECT username, title FROM guest_bio_pages
				 WHERE id = ? AND guest_key_hash = ? LIMIT 1`,
			)
			.bind(id, principal.guestKeyHash)
			.first<{ username: string; title: string }>();
		return row ? { label: `@${row.username}` } : null;
	}
	return null;
}

/**
 * Administrator fallback for per-item analytics. Labels stay generic for
 * content that is not publicly visible so private titles are never exposed.
 */
export async function resolveAdminAnalyticsItem(
	db: D1Database,
	contentType: AnalyticsContentType,
	id: string,
): Promise<AnalyticsItemIdentity | null> {
	if (contentType === 'short_link') {
		const row = await db
			.prepare('SELECT code FROM short_links WHERE id = ? LIMIT 1')
			.bind(id)
			.first<{ code: string }>();
		return row ? { label: row.code } : null;
	}
	if (contentType === 'paste') {
		const row = await db
			.prepare(
				`SELECT title, visibility, password_hash FROM pastes WHERE id = ? LIMIT 1`,
			)
			.bind(id)
			.first<{ title: string; visibility: string; password_hash: string | null }>();
		if (!row) return null;
		const isPublic = row.visibility === 'public' && row.password_hash === null;
		return { label: isPublic && row.title.trim() ? row.title.trim() : 'Text share' };
	}

	const member = await db
		.prepare(
			`SELECT username, is_published, password_hash FROM member_bio_pages
			 WHERE id = ? LIMIT 1`,
		)
		.bind(id)
		.first<{ username: string; is_published: number; password_hash: string | null }>();
	if (member) {
		const isPublic = member.is_published === 1 && member.password_hash === null;
		return { label: isPublic ? `@${member.username}` : 'Bio page' };
	}
	const guest = await db
		.prepare(
			`SELECT username, is_published, password_hash FROM guest_bio_pages
			 WHERE id = ? LIMIT 1`,
		)
		.bind(id)
		.first<{ username: string; is_published: number; password_hash: string | null }>();
	if (!guest) return null;
	const isPublic = guest.is_published === 1 && guest.password_hash === null;
	return { label: isPublic ? `@${guest.username}` : 'Bio page' };
}
