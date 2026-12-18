import { API_ERROR_CODES } from '../../src/shared/api';
import { AUTH_COOKIE_NAMES } from '../../src/shared/auth';
import { GUEST_COOKIE_NAME, isGuestToken } from '../../src/shared/links';
import type { MemberTier } from '../../src/shared/membership';
import { cookieHeaders, readCookie, serializeClearedSessionCookie } from '../auth/cookies';
import { lookupSession } from '../auth/sessions';
import { generateToken, sha256Hex } from '../auth/tokens';
import { ApiProblem } from '../http/problem';
import { serializeGuestCookie, type PrincipalOptions } from '../links/identity';
import { deriveRequestSignals } from '../abuse/signals';
import { registerGuestIdentity } from '../abuse/service';

export interface BioOwner {
	ownerType: 'member' | 'guest';
	userId: string | null;
	guestKeyHash: string | null;
	/** Current member tier; null for guests. */
	membership?: MemberTier | null;
	/** Selected member Bio page. Null selects the oldest page (legacy routes). */
	pageId?: string | null;
}

export interface BioPrincipal extends BioOwner {
	/** Set-Cookie value when a fresh guest identity was generated during this request. */
	guestCookie: string | null;
	/** Stable rate-limit key: `user:<id>` for members, `guest:<sha256>` for guests. */
	rateLimitKey: string;
	/** HMAC pseudonyms for the request network; null for members. */
	ipKey: string | null;
	networkKey: string | null;
}

export function bioOwner(principal: BioOwner): BioOwner {
	return {
		ownerType: principal.ownerType,
		userId: principal.userId,
		guestKeyHash: principal.guestKeyHash,
		membership: principal.membership ?? null,
		pageId: principal.pageId ?? null,
	};
}

export function bioPrincipalCookies(principal: BioPrincipal): string[] {
	return principal.guestCookie ? [principal.guestCookie] : [];
}

/**
 * Resolves a Link-in-Bio management principal. Active member sessions take
 * precedence; otherwise an existing valid guest cookie is used, or a fresh
 * guest token is issued. Raw guest tokens are never returned to services or
 * stored in D1 (only their SHA-256 hash is used).
 */
export async function resolveBioPrincipal(
	db: D1Database,
	request: Request,
	options: PrincipalOptions = {},
): Promise<BioPrincipal> {
	const nowMs = options.nowMs ?? Date.now();
	const session = await lookupSession(db, request, nowMs);

	if (session.status === 'disabled') {
		throw new ApiProblem(403, API_ERROR_CODES.ACCOUNT_DISABLED, {
			headers: cookieHeaders([serializeClearedSessionCookie()]),
		});
	}

	if (session.status === 'active') {
		return {
			ownerType: 'member',
			userId: session.user.id,
			guestKeyHash: null,
			membership: session.user.membership,
			guestCookie: null,
			rateLimitKey: `user:${session.user.id}`,
			ipKey: null,
			networkKey: null,
		};
	}

	const signals = await deriveRequestSignals(request, options.env);
	const existingToken = readCookie(request, GUEST_COOKIE_NAME);
	if (existingToken !== null && isGuestToken(existingToken)) {
		const guestKeyHash = await sha256Hex(existingToken);
		return {
			ownerType: 'guest',
			userId: null,
			guestKeyHash,
			membership: null,
			guestCookie: null,
			rateLimitKey: `guest:${guestKeyHash}`,
			...signals,
		};
	}

	const token = generateToken(32);
	const guestKeyHash = await sha256Hex(token);
	await registerGuestIdentity(db, { guestKeyHash, ...signals, nowMs });
	return {
		ownerType: 'guest',
		userId: null,
		guestKeyHash,
		membership: null,
		guestCookie: serializeGuestCookie(token),
		rateLimitKey: `guest:${guestKeyHash}`,
		...signals,
	};
}

/**
 * Requires an active member session for the explicit guest-to-member claim.
 * Unlike management resolution this never falls back to a guest principal.
 */
export async function requireClaimMemberId(
	request: Request,
	db: D1Database,
	nowMs = Date.now(),
): Promise<string> {
	const lookup = await lookupSession(db, request, nowMs);
	if (lookup.status === 'disabled') {
		throw new ApiProblem(403, API_ERROR_CODES.ACCOUNT_DISABLED, {
			headers: cookieHeaders([serializeClearedSessionCookie()]),
		});
	}
	if (lookup.status !== 'active') {
		const hasSessionCookie = readCookie(request, AUTH_COOKIE_NAMES.session) !== null;
		throw new ApiProblem(
			401,
			API_ERROR_CODES.UNAUTHENTICATED,
			hasSessionCookie ? { headers: cookieHeaders([serializeClearedSessionCookie()]) } : {},
		);
	}
	return lookup.user.id;
}

/**
 * Reads the existing guest cookie for claim. Never mints a new guest identity.
 * Returns only the SHA-256 hash; malformed or missing cookies return null.
 */
export async function getExistingGuestKeyHash(request: Request): Promise<string | null> {
	const token = readCookie(request, GUEST_COOKIE_NAME);
	if (token === null || !isGuestToken(token)) return null;
	return sha256Hex(token);
}
