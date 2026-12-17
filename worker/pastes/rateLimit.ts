import { PASTE_RATE_LIMITS } from '../../src/shared/pastes';
import { enforceFixedWindowRateLimit, getClientAddress } from '../auth/rateLimit';
import { sha256Hex } from '../auth/tokens';
import type { LinkPrincipal } from '../links/identity';

export type PasteRateLimitAction = keyof typeof PASTE_RATE_LIMITS;

export async function enforcePasteRateLimit(
	db: D1Database,
	action: PasteRateLimitAction,
	principal: LinkPrincipal,
	request: Request,
	nowMs = Date.now(),
): Promise<void> {
	const config = PASTE_RATE_LIMITS[action];
	await enforceFixedWindowRateLimit(
		db,
		`paste_${action}:principal:${principal.quotaKey}`,
		`paste_${action}`,
		config,
		nowMs,
	);
	const ipHash = await sha256Hex(getClientAddress(request));
	await enforceFixedWindowRateLimit(
		db,
		`paste_${action}:ip:${ipHash}`,
		`paste_${action}`,
		config,
		nowMs,
	);
}
