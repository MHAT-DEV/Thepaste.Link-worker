/** Public aggregate platform statistics (no private identifiers or content). */
export interface PlatformStatsData {
	short_urls_total: number;
	bio_profiles_total: number;
	paste_shares_total: number;
	/**
	 * Active registered member accounts. Guest identities are not users and
	 * deleted accounts no longer have a row, so both are excluded by query.
	 * This is an operational counter, independent of delayed analytics.
	 */
	registered_members_total: number;
	updated_at: string;
}

export function isPlatformStatsData(value: unknown): value is PlatformStatsData {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const record = value as Record<string, unknown>;
	return (
		typeof record.short_urls_total === 'number' &&
		Number.isInteger(record.short_urls_total) &&
		record.short_urls_total >= 0 &&
		typeof record.bio_profiles_total === 'number' &&
		Number.isInteger(record.bio_profiles_total) &&
		record.bio_profiles_total >= 0 &&
		typeof record.paste_shares_total === 'number' &&
		Number.isInteger(record.paste_shares_total) &&
		record.paste_shares_total >= 0 &&
		typeof record.registered_members_total === 'number' &&
		Number.isInteger(record.registered_members_total) &&
		record.registered_members_total >= 0 &&
		typeof record.updated_at === 'string'
	);
}
