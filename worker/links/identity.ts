import { API_ERROR_CODES } from '../../src/shared/api';
import {
	GUEST_COOKIE_TTL_SECONDS,
	isGuestToken,
	LINK_QUOTAS,
	type LinkAccountType,
} from '../../src/shared/links';
import { cookieHeaders, readCookie, serializeCookie, serializeClearedSessionCookie } from '../auth/cookies';
import { lookupSession } from '../auth/sessions';
import { generateToken, sha256Hex } from '../auth/tokens';
import { ApiProblem } from '../http/problem';
import { AUTH_COOKIE_NAMES } from '../../src/shared/auth';
import { GUEST_COOKIE_NAME } from '../../src/shared/links';

export interface LinkPrincipal {
	accountType: LinkAccountType;
	dailyLimit: number;
	ownerType: LinkAccountType;
	userId: string | null;
	guestKeyHash: string | null;
	quotaKey: string;
	/** Set-Cookie value when a fresh guest identity was generated during this request. */
	guestCookie: string | null;
}

export function serializeGuestCookie(token: string): string {
	return serializeCookie(GUEST_COOKIE_NAME, token, {
		maxAgeSeconds: GUEST_COOKIE_TTL_SECONDS,
		httpOnly: true,
	});
}

export async function resolveLinkPrincipal(
	db: D1Database,
	request: Request,
	nowMs = Date.now(),
): Promise<LinkPrincipal> {
	const session = await lookupSession(db, request, nowMs);

	if (session.status === 'disabled') {
		const headers = cookieHeaders([serializeClearedSessionCookie()]);
		throw new ApiProblem(403, API_ERROR_CODES.ACCOUNT_DISABLED, { headers });
	}

	if (session.status === 'active') {
		return {
			accountType: 'member',
			dailyLimit: LINK_QUOTAS.member.dailyLimit,
			ownerType: 'member',
			userId: session.user.id,
			guestKeyHash: null,
			quotaKey: `member:${session.user.id}`,
			guestCookie: null,
		};
	}

	const existingToken = readCookie(request, GUEST_COOKIE_NAME);
	if (existingToken !== null && isGuestToken(existingToken)) {
		const guestKeyHash = await sha256Hex(existingToken);
		return {
			accountType: 'guest',
			dailyLimit: LINK_QUOTAS.guest.dailyLimit,
			ownerType: 'guest',
			userId: null,
			guestKeyHash,
			quotaKey: `guest:${guestKeyHash}`,
			guestCookie: null,
		};
	}

	const token = generateToken(32);
	const guestKeyHash = await sha256Hex(token);
	return {
		accountType: 'guest',
		dailyLimit: LINK_QUOTAS.guest.dailyLimit,
		ownerType: 'guest',
		userId: null,
		guestKeyHash,
		quotaKey: `guest:${guestKeyHash}`,
		guestCookie: serializeGuestCookie(token),
	};
}

export function principalCookies(principal: LinkPrincipal): string[] {
	return principal.guestCookie ? [principal.guestCookie] : [];
}

export function hasSessionCookie(request: Request): boolean {
	return readCookie(request, AUTH_COOKIE_NAMES.session) !== null;
}
