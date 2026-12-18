import { BIO_RATE_LIMITS } from '../../src/shared/bio';
import { enforceFixedWindowRateLimit } from '../auth/rateLimit';
import { deriveRequestSignals } from '../abuse/signals';

export type BioRateLimitAction = keyof typeof BIO_RATE_LIMITS;

export async function enforceBioRateLimit(
	db: D1Database,
	action: BioRateLimitAction,
	principalKey: string,
	request: Request,
	env?: Env,
	nowMs = Date.now(),
): Promise<void> {
	const config = BIO_RATE_LIMITS[action];
	await enforceFixedWindowRateLimit(
		db,
		`bio_${action}:${principalKey}`,
		`bio_${action}`,
		config,
		nowMs,
	);
	const { ipKey } = await deriveRequestSignals(request, env);
	await enforceFixedWindowRateLimit(
		db,
		`bio_${action}:ip:${ipKey}`,
		`bio_${action}`,
		config,
		nowMs,
	);
}
