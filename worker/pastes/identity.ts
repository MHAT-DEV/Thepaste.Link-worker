import { API_ERROR_CODES } from '../../src/shared/api';
import { AUTH_COOKIE_NAMES } from '../../src/shared/auth';
import {
	GUEST_COOKIE_NAME,
	getMemberLinkDailyLimit,
	LINK_QUOTAS,
	isGuestToken,
} from '../../src/shared/links';
import { cookieHeaders, readCookie, serializeClearedSessionCookie } from '../auth/cookies';
import { lookupSession } from '../auth/sessions';
import { sha256Hex } from '../auth/tokens';
import { deriveRequestSignals } from '../abuse/signals';
import { ApiProblem } from '../http/problem';
import type { LinkPrincipal, PrincipalOptions } from '../links/identity';

/**
 * Resolves the existing member session or guest cookie without issuing a new
 * guest identity. Used for read access to public/unlisted pastes so simple
 * public views do not mint unused cookies. Management endpoints continue to use
 * `resolveLinkPrincipal` so the Phase 3 guest identity implementation stays
 * the single source of truth.
 */
export async function resolveExistingPastePrincipal(
	db: D1Database,
	request: Request,
	options: PrincipalOptions = {},
): Promise<LinkPrincipal | null> {
	const nowMs = options.nowMs ?? Date.now();
	const session = await lookupSession(db, request, nowMs);
	if (session.status === 'disabled') {
		throw new ApiProblem(403, API_ERROR_CODES.ACCOUNT_DISABLED, {
			headers: cookieHeaders([serializeClearedSessionCookie()]),
		});
	}
	if (session.status === 'active') {
		return {
			accountType: 'member',
			membership: session.user.membership,
			dailyLimit: getMemberLinkDailyLimit(session.user.membership),
			ownerType: 'member',
			userId: session.user.id,
			guestKeyHash: null,
			quotaKey: `member:${session.user.id}`,
			ipKey: null,
			networkKey: null,
			guestCookie: null,
		};
	}

	const token = readCookie(request, GUEST_COOKIE_NAME);
	if (token === null || !isGuestToken(token)) return null;
	const guestKeyHash = await sha256Hex(token);
	const signals = await deriveRequestSignals(request, options.env);
	return {
		accountType: 'guest',
		membership: null,
		dailyLimit: LINK_QUOTAS.guest.dailyLimit,
		ownerType: 'guest',
		userId: null,
		guestKeyHash,
		quotaKey: `guest:${guestKeyHash}`,
		...signals,
		guestCookie: null,
	};
}

export function hasSessionCookie(request: Request): boolean {
	return readCookie(request, AUTH_COOKIE_NAMES.session) !== null;
}
