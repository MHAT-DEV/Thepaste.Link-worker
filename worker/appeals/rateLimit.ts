import { APPEAL_RATE_LIMITS } from '../../src/shared/appeals';
import { enforceFixedWindowRateLimit, getClientAddress } from '../auth/rateLimit';

export type AppealRateLimitAction = keyof typeof APPEAL_RATE_LIMITS;

export function appealIpRateLimitKey(
	action: AppealRateLimitAction,
	request: Request,
	scope?: string,
): string {
	const ip = getClientAddress(request);
	return scope ? `appeal:${action}:${scope}:${ip}` : `appeal:${action}:${ip}`;
}

export async function enforceAppealRateLimit(
	db: D1Database,
	action: AppealRateLimitAction,
	key: string,
	nowMs = Date.now(),
): Promise<void> {
	await enforceFixedWindowRateLimit(
		db,
		key,
		action,
		APPEAL_RATE_LIMITS[action],
		nowMs,
		'appeal_rate_limits',
	);
}
