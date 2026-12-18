import { API_ERROR_CODES } from '../../src/shared/api';
import {
	GUEST_COOKIE_TTL_SECONDS,
	getMemberLinkDailyLimit,
	isGuestToken,
	LINK_QUOTAS,
	type LinkAccountType,
} from '../../src/shared/links';
import type { MemberTier } from '../../src/shared/membership';
import { cookieHeaders, readCookie, serializeCookie, serializeClearedSessionCookie } from '../auth/cookies';
import { lookupSession } from '../auth/sessions';
import { generateToken, sha256Hex } from '../auth/tokens';
import { ApiProblem } from '../http/problem';
import { AUTH_COOKIE_NAMES } from '../../src/shared/auth';
import { GUEST_COOKIE_NAME } from '../../src/shared/links';
import { deriveRequestSignals } from '../abuse/signals';
import { registerGuestIdentity } from '../abuse/service';

export interface LinkPrincipal {
	accountType: LinkAccountType;
	/** Member tier; null for guests. */
	membership: MemberTier | null;
	/** Null means unlimited (Administrator). */
	dailyLimit: number | null;
	ownerType: LinkAccountType;
	userId: string | null;
	guestKeyHash: string | null;
	quotaKey: string;
	/** HMAC pseudonyms for the request network; null for members. */
	ipKey: string | null;
	networkKey: string | null;
	/** Set-Cookie value when a fresh guest identity was generated during this request. */
	guestCookie: string | null;
}

export interface PrincipalOptions {
	nowMs?: number;
	env?: Env;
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
	options: PrincipalOptions = {},
): Promise<LinkPrincipal> {
	const nowMs = options.nowMs ?? Date.now();
	const session = await lookupSession(db, request, nowMs);

	if (session.status === 'disabled') {
		const headers = cookieHeaders([serializeClearedSessionCookie()]);
		throw new ApiProblem(403, API_ERROR_CODES.ACCOUNT_DISABLED, { headers });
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

	const signals = await deriveRequestSignals(request, options.env);
	const existingToken = readCookie(request, GUEST_COOKIE_NAME);
	if (existingToken !== null && isGuestToken(existingToken)) {
		const guestKeyHash = await sha256Hex(existingToken);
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

	const token = generateToken(32);
	const guestKeyHash = await sha256Hex(token);
	await registerGuestIdentity(db, { guestKeyHash, ...signals, nowMs });
	return {
		accountType: 'guest',
		membership: null,
		dailyLimit: LINK_QUOTAS.guest.dailyLimit,
		ownerType: 'guest',
		userId: null,
		guestKeyHash,
		quotaKey: `guest:${guestKeyHash}`,
		...signals,
		guestCookie: serializeGuestCookie(token),
	};
}

export function principalCookies(principal: LinkPrincipal): string[] {
	return principal.guestCookie ? [principal.guestCookie] : [];
}

export function hasSessionCookie(request: Request): boolean {
	return readCookie(request, AUTH_COOKIE_NAMES.session) !== null;
}
