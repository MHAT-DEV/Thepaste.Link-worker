import { LINK_RATE_LIMITS } from '../../src/shared/links';
import { getClientAddress, enforceFixedWindowRateLimit } from '../auth/rateLimit';
import { sha256Hex } from '../auth/tokens';
import type { LinkPrincipal } from './identity';

export type LinkRateLimitAction = keyof typeof LINK_RATE_LIMITS;

export async function enforceLinkRateLimit(
	db: D1Database,
	action: LinkRateLimitAction,
	principal: LinkPrincipal,
	request: Request,
	nowMs = Date.now(),
): Promise<void> {
	const config = LINK_RATE_LIMITS[action];
	await enforceFixedWindowRateLimit(
		db,
		`link_${action}:principal:${principal.quotaKey}`,
		`link_${action}`,
		config,
		nowMs,
	);
	const ipHash = await sha256Hex(getClientAddress(request));
	await enforceFixedWindowRateLimit(
		db,
		`link_${action}:ip:${ipHash}`,
		`link_${action}`,
		config,
		nowMs,
	);
}
