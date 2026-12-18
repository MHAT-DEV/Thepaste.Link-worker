import type { ReviewerRole } from '../../src/shared/appeals';
import type { LinkPrincipal } from '../links/identity';
import { resolveLinkPrincipal } from '../links/identity';
import { resolveExistingPastePrincipal } from '../pastes/identity';
import { isReviewerUser } from '../appeals/auth';

export interface FeedbackActor {
	principal: LinkPrincipal;
	reviewerRole: ReviewerRole | null;
}

export interface FeedbackViewer {
	principal: LinkPrincipal | null;
	isReviewer: boolean;
	reviewerRole: ReviewerRole | null;
}

/**
 * Resolves server-side feedback identity. Client-supplied ownership values are
 * never accepted: members use their active session, guests use the hashed guest
 * cookie. Reads use the existing identity without minting a new cookie.
 */
export async function resolveFeedbackActor(
	db: D1Database,
	request: Request,
	options: { mintGuest: boolean; nowMs?: number; env?: Env },
): Promise<FeedbackActor | null> {
	const principal = options.mintGuest
		? await resolveLinkPrincipal(db, request, { nowMs: options.nowMs, env: options.env })
		: await resolveExistingPastePrincipal(db, request, { nowMs: options.nowMs });
	if (!principal) return null;
	let reviewerRole: ReviewerRole | null = null;
	if (principal.accountType === 'member' && principal.userId) {
		reviewerRole = await isReviewerUser(db, principal.userId);
	}
	return { principal, reviewerRole };
}

export async function resolveFeedbackViewer(
	db: D1Database,
	request: Request,
	nowMs = Date.now(),
): Promise<FeedbackViewer> {
	const actor = await resolveFeedbackActor(db, request, { mintGuest: false, nowMs });
	return {
		principal: actor?.principal ?? null,
		isReviewer: actor?.reviewerRole !== null && actor?.reviewerRole !== undefined,
		reviewerRole: actor?.reviewerRole ?? null,
	};
}
