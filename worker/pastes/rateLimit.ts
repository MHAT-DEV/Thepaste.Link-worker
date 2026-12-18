import { PASTE_RATE_LIMITS } from '../../src/shared/pastes';
import { enforceFixedWindowRateLimit } from '../auth/rateLimit';
import { deriveRequestSignals } from '../abuse/signals';
import type { LinkPrincipal } from '../links/identity';

export type PasteRateLimitAction = keyof typeof PASTE_RATE_LIMITS;

export async function enforcePasteRateLimit(
	db: D1Database,
	action: PasteRateLimitAction,
	principal: LinkPrincipal,
	request: Request,
	env?: Env,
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
	const { ipKey } = await deriveRequestSignals(request, env);
	await enforceFixedWindowRateLimit(
		db,
		`paste_${action}:ip:${ipKey}`,
		`paste_${action}`,
		config,
		nowMs,
	);
}
