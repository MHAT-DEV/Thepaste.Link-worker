import { BIO_RATE_LIMITS } from '../../src/shared/bio';
import { enforceFixedWindowRateLimit, getClientAddress } from '../auth/rateLimit';
import { sha256Hex } from '../auth/tokens';

export type BioRateLimitAction = keyof typeof BIO_RATE_LIMITS;

export async function enforceBioRateLimit(
	db: D1Database,
	action: BioRateLimitAction,
	principalKey: string,
	request: Request,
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
	const ipHash = await sha256Hex(getClientAddress(request));
	await enforceFixedWindowRateLimit(
		db,
		`bio_${action}:ip:${ipHash}`,
		`bio_${action}`,
		config,
		nowMs,
	);
}
