import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createJar, registerForTest } from './helpers/auth';
import { resetBioData } from './helpers/bio';

async function createTestUser(
	username: string,
	ip = '203.0.113.90',
): Promise<{ userId: string; jar: Map<string, string> }> {
	const jar = createJar();
	const result = await registerForTest(jar, {
		username,
		email: `${username}@example.com`,
		ip,
	});
	if (result.response.status !== 201) {
		throw new Error(`register failed: ${result.response.status} ${result.text}`);
	}
	const userId = (
		await env.DB.prepare('SELECT id FROM users WHERE username = ?')
			.bind(username)
			.first<{ id: string }>()
	)?.id;
	if (!userId) throw new Error('user row missing');
	return { userId, jar };
}

function insertMemberPage(pageId: string, userId: string, username: string, order: number) {
	const now = new Date().toISOString();
	return env.DB.prepare(
		`INSERT INTO member_bio_pages
			(id, user_id, username, title, description, avatar_mode, theme, background,
			 text_color, accent_color, is_published, created_at, updated_at)
		 VALUES (?, ?, ?, ?, '', 'account', 'minimal', '#fbf6ea', '#13241d', '#b3265a',
			0, ?, ?)`,
	)
		.bind(pageId, userId, username, `Page ${order}`, now, now)
		.run();
}

describe('Phase 2 additive schema', () => {
	beforeEach(async () => {
		await resetBioData();
	});

	it('keeps Phase 1 tables and adds the Phase 2 tables and columns', async () => {
		const tables = await env.DB.prepare(
			"SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
		).all<{ name: string }>();
		const names = (tables.results ?? []).map((row) => row.name);
		for (const table of [
			'bio_pages',
			'bio_links',
			'guest_bio_pages',
			'guest_bio_links',
			'bio_username_reservations',
			'short_links',
			'pastes',
			'users',
			'member_bio_pages',
			'member_bio_links',
			'access_grants',
			'bio_avatar_daily_updates',
		]) {
			expect(names).toContain(table);
		}

		const userColumns = (
			await env.DB.prepare('PRAGMA table_info(users)').all<{ name: string }>()
		).results?.map((row) => row.name);
		expect(userColumns).toContain('avatar_key');

		for (const table of ['short_links', 'pastes', 'guest_bio_pages']) {
			const columns = (
				await env.DB.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>()
			).results?.map((row) => row.name);
			expect(columns).toContain('password_hash');
			expect(columns).toContain('password_version');
		}
		const memberColumns = (
			await env.DB.prepare('PRAGMA table_info(member_bio_pages)').all<{ name: string }>()
		).results?.map((row) => row.name);
		for (const column of ['avatar_mode', 'password_hash', 'password_version', 'username']) {
			expect(memberColumns).toContain(column);
		}
	});

	it('enforces the member page cap and username reservation triggers at the database level', async () => {
		const { userId } = await createTestUser('schema_owner');
		for (let index = 0; index < 5; index += 1) {
			await insertMemberPage(
				`page-${index}`,
				userId,
				`schema_page_${index}`,
				index,
			);
		}
		await expect(insertMemberPage('page-5', userId, 'schema_page_5', 5)).rejects.toThrow(
			/bio_page_limit_reached/,
		);

		const reservation = await env.DB.prepare(
			'SELECT owner_type, owner_id FROM bio_username_reservations WHERE username = ?',
		)
			.bind('schema_page_0')
			.first<{ owner_type: string; owner_id: string }>();
		expect(reservation).toEqual({ owner_type: 'bio_page', owner_id: 'page-0' });

		await env.DB.prepare('DELETE FROM member_bio_pages WHERE id = ?').bind('page-0').run();
		const released = await env.DB.prepare(
			'SELECT username FROM bio_username_reservations WHERE username = ?',
		)
			.bind('schema_page_0')
			.first();
		expect(released).toBeNull();

		// Another account cannot claim a page username that is already reserved.
		const { userId: otherId } = await createTestUser('schema_other', '203.0.113.91');
		await expect(
			insertMemberPage('other-page', otherId, 'schema_page_1', 0),
		).rejects.toThrow(/bio_username_taken|UNIQUE/);
	});

	it('ships an additive 0007 migration that preserves legacy page IDs and data', () => {
		const migrations = (
			env as unknown as {
				TEST_MIGRATIONS?: Array<{ name: string; queries: string[] }>;
			}
		).TEST_MIGRATIONS;
		const migration = migrations?.find((entry) => entry.name.startsWith('0007_'));
		expect(migration).toBeTruthy();
		const sql = (migration?.queries ?? []).join(';\n');
		expect(sql).not.toMatch(
			/\bDROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:bio_|member_|guest_|access_|users|short_links|pastes)/i,
		);
		expect(sql).not.toMatch(/\bDELETE\s+FROM\s+(bio_pages|bio_links|users|short_links|pastes)\b/i);
		expect(sql).toContain('CREATE TABLE IF NOT EXISTS member_bio_pages');
		expect(sql).toContain('CREATE TABLE IF NOT EXISTS member_bio_links');
		expect(sql).toContain('CREATE TABLE IF NOT EXISTS access_grants');
		expect(sql).toContain('CREATE TABLE IF NOT EXISTS bio_avatar_daily_updates');
		expect(sql).toContain('INSERT INTO member_bio_pages');
		expect(sql).toContain('INSERT INTO member_bio_links');
		expect(sql).toMatch(/SELECT\s+p\.id,\s*p\.user_id,\s*COALESCE\(p\.username, u\.username\)/);
		expect(sql).toMatch(/p\.title,\s*p\.description,\s*p\.avatar_key/);
		expect(sql).toMatch(/p\.created_at,\s*p\.updated_at/);
		expect(sql).toContain("VALUES ('schema_version', '7')");
	});
});
