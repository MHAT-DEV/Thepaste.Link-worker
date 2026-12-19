import type { PlatformStatsData } from '../../src/shared/stats';
import { methodNotAllowed } from '../http/problem';
import { successResponse } from '../http/response';

export async function handlePublicRequest(
	request: Request,
	env: Env,
	requestId: string,
	pathname: string,
): Promise<Response | null> {
	if (pathname !== '/api/public/stats') return null;
	if (request.method !== 'GET') throw methodNotAllowed(['GET']);

	const [row, members] = await Promise.all([
		env.DB.prepare(
			`SELECT short_urls_total, bio_profiles_total, paste_shares_total, updated_at
			 FROM platform_stats WHERE id = 1 LIMIT 1`,
		).first<Omit<PlatformStatsData, 'registered_members_total'>>(),
		// Operational counter, not delayed analytics: active accounts only.
		// Guests live in guest_identity_registry and deleted accounts have no row.
		env.DB.prepare(
			`SELECT COUNT(*) AS total FROM users WHERE status = 'active'`,
		).first<{ total: number }>(),
	]);

	const data: PlatformStatsData = {
		short_urls_total: row?.short_urls_total ?? 0,
		bio_profiles_total: row?.bio_profiles_total ?? 0,
		paste_shares_total: row?.paste_shares_total ?? 0,
		registered_members_total: members?.total ?? 0,
		updated_at: row?.updated_at ?? new Date().toISOString(),
	};
	return successResponse(data, requestId, {
		headers: { 'Cache-Control': 'public, max-age=30, stale-while-revalidate=60' },
	});
}
