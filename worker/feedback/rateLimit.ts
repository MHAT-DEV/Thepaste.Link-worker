import { FEEDBACK_RATE_LIMITS } from '../../src/shared/feedback';
import { enforceFixedWindowRateLimit, getClientAddress } from '../auth/rateLimit';
import { sha256Hex } from '../auth/tokens';
import type { LinkPrincipal } from '../links/identity';

export type FeedbackRateLimitAction = keyof typeof FEEDBACK_RATE_LIMITS;

export async function enforceFeedbackRateLimit(
	db: D1Database,
	action: FeedbackRateLimitAction,
	principal: LinkPrincipal | { quotaKey: string },
	request: Request,
	nowMs = Date.now(),
): Promise<void> {
	const config = FEEDBACK_RATE_LIMITS[action];
	await enforceFixedWindowRateLimit(
		db,
		`feedback_${action}:principal:${principal.quotaKey}`,
		`feedback_${action}`,
		config,
		nowMs,
		'feedback_rate_limits',
	);
	const ipHash = await sha256Hex(getClientAddress(request));
	await enforceFixedWindowRateLimit(
		db,
		`feedback_${action}:ip:${ipHash}`,
		`feedback_${action}`,
		config,
		nowMs,
		'feedback_rate_limits',
	);
}
