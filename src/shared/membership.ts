/**
 * Membership tiers shared by the Worker and the browser client.
 *
 * The existing role architecture stores one row per user in `user_roles`:
 * `reviewer` is the Moderator capability role and `admin` is the Administrator
 * role. A user with no role row is a Free Member.
 */

export const MEMBER_TIERS = ['free', 'mod', 'admin'] as const;
export type MemberTier = (typeof MEMBER_TIERS)[number];

export const MODERATOR_STORED_ROLE = 'reviewer';
export const ADMIN_STORED_ROLE = 'admin';

export const MEMBER_TIER_BADGES = {
	free: 'FREE',
	mod: 'MOD',
	admin: 'ADMIN',
} as const;

export function isMemberTier(value: unknown): value is MemberTier {
	return typeof value === 'string' && (MEMBER_TIERS as readonly string[]).includes(value);
}

/** Maps the stored capability role to the public membership tier. */
export function memberTierFromRole(role: string | null | undefined): MemberTier {
	if (role === ADMIN_STORED_ROLE) return 'admin';
	if (role === MODERATOR_STORED_ROLE) return 'mod';
	return 'free';
}

/**
 * Scales a Free Member numeric limit. Moderators receive exactly 2x; the
 * Administrator tier is unlimited and returns null.
 */
export function scaleMemberLimit(base: number, tier: MemberTier): number | null {
	if (tier === 'admin') return null;
	return tier === 'mod' ? base * 2 : base;
}
