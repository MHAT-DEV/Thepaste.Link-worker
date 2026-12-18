import { memberTierFromRole, type MemberTier } from '../../src/shared/membership';

export async function findStoredRole(
	db: D1Database,
	userId: string,
): Promise<string | null> {
	const row = await db
		.prepare('SELECT role FROM user_roles WHERE user_id = ? LIMIT 1')
		.bind(userId)
		.first<{ role: string }>();
	return row?.role ?? null;
}

export async function findMembershipForUser(
	db: D1Database,
	userId: string,
): Promise<MemberTier> {
	return memberTierFromRole(await findStoredRole(db, userId));
}
