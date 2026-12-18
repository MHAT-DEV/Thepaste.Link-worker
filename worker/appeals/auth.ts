import { API_ERROR_CODES } from '../../src/shared/api';
import {
	REVIEWER_APPEAL_ROLES,
	type ReviewerRole,
} from '../../src/shared/appeals';
import { generateToken, sha256Hex } from '../auth/tokens';
import { lookupSession } from '../auth/sessions';
import { hasPermission, PERMISSIONS } from '../../src/shared/permissions';
import { ApiProblem } from '../http/problem';

export interface ReviewerIdentity {
	userId: string;
	username: string;
	role: ReviewerRole;
	reference: string;
}

/** Returns the active session's user id for optional attribution, else null. */
export async function optionalActiveUserId(
	db: D1Database,
	request: Request,
): Promise<string | null> {
	const session = await lookupSession(db, request);
	return session.status === 'active' ? session.user.id : null;
}

export async function isReviewerUser(
	db: D1Database,
	userId: string,
): Promise<ReviewerRole | null> {
	const row = await db
		.prepare('SELECT role FROM user_roles WHERE user_id = ? LIMIT 1')
		.bind(userId)
		.first<{ role: string }>();
	if (!row) return null;
	return (REVIEWER_APPEAL_ROLES as readonly string[]).includes(row.role)
		? (row.role as ReviewerRole)
		: null;
}

/**
 * Server-side reviewer authorization. Requires an active session whose user is
 * explicitly assigned reviewer/admin in `user_roles`.
 */
export async function requireReviewer(
	request: Request,
	env: Env,
): Promise<ReviewerIdentity> {
	const session = await lookupSession(env.DB, request);
	if (session.status !== 'active') {
		throw new ApiProblem(401, API_ERROR_CODES.UNAUTHENTICATED);
	}
	if (!hasPermission(session.user.membership, PERMISSIONS.moderationReview)) {
		throw new ApiProblem(403, API_ERROR_CODES.FORBIDDEN);
	}
	const role = await isReviewerUser(env.DB, session.user.id);
	if (!role) throw new ApiProblem(403, API_ERROR_CODES.FORBIDDEN);
	return {
		userId: session.user.id,
		username: session.user.username,
		role,
		reference: `reviewer:${session.user.id}`,
	};
}

export async function hashCapabilityToken(value: string): Promise<string> {
	return sha256Hex(value);
}

export { generateToken };
