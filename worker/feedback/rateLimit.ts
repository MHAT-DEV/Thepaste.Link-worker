import { FEEDBACK_RATE_LIMITS } from '../../src/shared/feedback';
import { enforceFixedWindowRateLimit } from '../auth/rateLimit';
import { deriveRequestSignals } from '../abuse/signals';
import type { LinkPrincipal } from '../links/identity';

export type FeedbackRateLimitAction = keyof typeof FEEDBACK_RATE_LIMITS;

export async function enforceFeedbackRateLimit(
	db: D1Database,
	action: FeedbackRateLimitAction,
	principal: LinkPrincipal | { quotaKey: string },
	request: Request,
	env?: Env,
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
	const { ipKey } = await deriveRequestSignals(request, env);
	await enforceFixedWindowRateLimit(
		db,
		`feedback_${action}:ip:${ipKey}`,
		`feedback_${action}`,
		config,
		nowMs,
		'feedback_rate_limits',
	);
}
