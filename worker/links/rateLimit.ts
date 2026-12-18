import { LINK_RATE_LIMITS } from '../../src/shared/links';
import { enforceFixedWindowRateLimit } from '../auth/rateLimit';
import { deriveRequestSignals } from '../abuse/signals';
import type { LinkPrincipal } from './identity';

export type LinkRateLimitAction = keyof typeof LINK_RATE_LIMITS;

export async function enforceLinkRateLimit(
	db: D1Database,
	action: LinkRateLimitAction,
	principal: LinkPrincipal,
	request: Request,
	env?: Env,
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
	const { ipKey } = await deriveRequestSignals(request, env);
	await enforceFixedWindowRateLimit(
		db,
		`link_${action}:ip:${ipKey}`,
		`link_${action}`,
		config,
		nowMs,
	);
}
