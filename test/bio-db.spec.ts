import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetBioData } from './helpers/bio';

async function insertUser(username = 'alice'): Promise<string> {
	const id = crypto.randomUUID();
	await env.DB.prepare(
		`INSERT INTO users (id, username, email, password_hash)
		 VALUES (?, ?, ?, ?)`,
	)
		.bind(id, username, `${username}@example.com`, 'pbkdf2-sha256$test$test$test')
		.run();
	return id;
}

async function insertBioPage(
	userId: string,
	options: {
		id?: string;
		title?: string;
		background?: string;
		textColor?: string;
		accentColor?: string;
		isPublished?: number;
		theme?: string;
	} = {},
): Promise<string> {
	const id = options.id ?? crypto.randomUUID();
	const now = new Date().toISOString();
	await env.DB.prepare(
		`INSERT INTO bio_pages
			(id, user_id, title, description, avatar_key, theme, background, text_color,
			 accent_color, is_published, created_at, updated_at)
		 VALUES (?, ?, ?, '', NULL, ?, ?, ?, ?, ?, ?, ?)`,
	)
		.bind(
			id,
			userId,
			options.title ?? 'My bio page',
			options.theme ?? 'minimal',
			options.background ?? '#fbf6ea',
			options.textColor ?? '#13241d',
			options.accentColor ?? '#b3265a',
			options.isPublished ?? 0,
			now,
			now,
		)
		.run();
	return id;
}

async function insertBioLink(
	pageId: string,
	options: { id?: string; title?: string; sortOrder?: number; isActive?: number } = {},
): Promise<string> {
	const id = options.id ?? crypto.randomUUID();
	const now = new Date().toISOString();
	await env.DB.prepare(
		`INSERT INTO bio_links
			(id, bio_page_id, title, destination_url, icon, sort_order, is_active, created_at, updated_at)
		 VALUES (?, ?, ?, ?, 'link', ?, ?, ?, ?)`,
	)
		.bind(
			id,
			pageId,
			options.title ?? 'Link',
			'https://example.com/destination',
			options.sortOrder ?? 0,
			options.isActive ?? 1,
			now,
			now,
		)
		.run();
	return id;
}

beforeEach(async () => {
	await resetBioData();
});

describe('bio page migration and constraints', () => {
	it('applies additively, keeps earlier tables, and records the applied schema version', async () => {
		const version = await env.DB.prepare(
			"SELECT value FROM app_meta WHERE key = 'schema_version'",
		).first<{ value: string }>();
		expect(Number(version?.value)).toBeGreaterThanOrEqual(6);

		const names = await env.DB.prepare(
			"SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
		).all<{ name: string }>();
		const tableNames = (names.results ?? []).map((row) => row.name);
		for (const expected of [
			'users',
			'short_links',
			'user_preferences',
			'bio_pages',
			'bio_links',
			'pastes',
			'app_meta',
		]) {
			expect(tableNames).toContain(expected);
		}

		const pageColumns = await env.DB.prepare('PRAGMA table_info(bio_pages)').all<{
			name: string;
		}>();
		expect((pageColumns.results ?? []).map((column) => column.name)).toEqual(
			expect.arrayContaining([
				'id',
				'user_id',
				'title',
				'description',
				'avatar_key',
				'theme',
				'background',
				'text_color',
				'accent_color',
				'is_published',
				'created_at',
				'updated_at',
			]),
		);

		const linkColumns = await env.DB.prepare('PRAGMA table_info(bio_links)').all<{
			name: string;
		}>();
		expect((linkColumns.results ?? []).map((column) => column.name)).toEqual(
			expect.arrayContaining([
				'id',
				'bio_page_id',
				'title',
				'destination_url',
				'icon',
				'sort_order',
				'is_active',
				'created_at',
				'updated_at',
			]),
		);
	});

	it('allows one bio page per user and rejects a second page for the same user', async () => {
		const userId = await insertUser();
		await insertBioPage(userId);

		await expect(insertBioPage(userId)).rejects.toThrow(/UNIQUE/i);
		const count = await env.DB.prepare(
			'SELECT COUNT(*) AS count FROM bio_pages WHERE user_id = ?',
		)
			.bind(userId)
			.first<{ count: number }>();
		expect(count?.count).toBe(1);
	});

	it('allows multiple links per page and cascades deletes from page to links', async () => {
		const userId = await insertUser();
		const pageId = await insertBioPage(userId);
		await insertBioLink(pageId, { title: 'One', sortOrder: 0 });
		await insertBioLink(pageId, { title: 'Two', sortOrder: 1 });
		await insertBioLink(pageId, { title: 'Three', sortOrder: 2, isActive: 0 });

		const before = await env.DB.prepare(
			'SELECT COUNT(*) AS count FROM bio_links WHERE bio_page_id = ?',
		)
			.bind(pageId)
			.first<{ count: number }>();
		expect(before?.count).toBe(3);

		await env.DB.prepare('DELETE FROM bio_pages WHERE id = ?').bind(pageId).run();
		const after = await env.DB.prepare(
			'SELECT COUNT(*) AS count FROM bio_links WHERE bio_page_id = ?',
		)
			.bind(pageId)
			.first<{ count: number }>();
		expect(after?.count).toBe(0);
	});

	it('cascades page and link deletion when the owning user is deleted', async () => {
		const userId = await insertUser('cascade_user');
		const pageId = await insertBioPage(userId);
		await insertBioLink(pageId);

		await env.DB.prepare('DELETE FROM users WHERE id = ?').bind(userId).run();
		expect(
			await env.DB.prepare('SELECT COUNT(*) AS count FROM bio_pages WHERE user_id = ?')
				.bind(userId)
				.first<{ count: number }>(),
		).toMatchObject({ count: 0 });
		expect(
			await env.DB.prepare('SELECT COUNT(*) AS count FROM bio_links WHERE bio_page_id = ?')
				.bind(pageId)
				.first<{ count: number }>(),
		).toMatchObject({ count: 0 });
	});

	it('rejects links whose parent page does not exist', async () => {
		await expect(insertBioLink(crypto.randomUUID())).rejects.toThrow(/FOREIGN KEY/i);
	});

	it('enforces bounded text, flag, colour, and sort-order checks', async () => {
		const userId = await insertUser('checks_user');
		await expect(insertBioPage(userId, { title: '' })).rejects.toThrow(/CHECK/i);
		await expect(
			insertBioPage(userId, { background: 'not-a-color' }),
		).rejects.toThrow(/CHECK/i);
		await expect(
			insertBioPage(userId, { textColor: 'url(javascript:alert(1))' }),
		).rejects.toThrow(/CHECK/i);
		await expect(insertBioPage(userId, { isPublished: 2 })).rejects.toThrow(/CHECK/i);

		const pageId = await insertBioPage(userId);
		await expect(insertBioLink(pageId, { sortOrder: -1 })).rejects.toThrow(/CHECK/i);
		await expect(insertBioLink(pageId, { isActive: 2 })).rejects.toThrow(/CHECK/i);
		await expect(insertBioLink(pageId, { title: '' })).rejects.toThrow(/CHECK/i);
	});
});
