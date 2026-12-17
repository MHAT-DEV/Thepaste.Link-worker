import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetPasteData } from './helpers/pastes';

const VALID_GUEST_HASH = 'a'.repeat(64);

interface PasteInsertOptions {
	id?: string;
	ownerType?: string;
	ownerUserId?: string | null;
	guestKeyHash?: string | null;
	title?: string;
	content?: string;
	contentType?: string;
	syntaxLanguage?: string;
	visibility?: string;
	createdAt?: string;
	updatedAt?: string;
	expiresAt?: string | null;
}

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

async function insertPaste(options: PasteInsertOptions = {}): Promise<string> {
	const ownerType = options.ownerType ?? 'guest';
	const id = options.id ?? crypto.randomUUID().replace(/-/g, '').slice(0, 12);
	const now = new Date().toISOString();
	const ownerUserId = options.ownerUserId === undefined ? null : options.ownerUserId;
	const guestKeyHash =
		options.guestKeyHash === undefined
			? ownerType === 'guest'
				? VALID_GUEST_HASH
				: null
			: options.guestKeyHash;
	await env.DB.prepare(
		`INSERT INTO pastes
			(id, owner_type, owner_user_id, guest_key_hash, title, content,
			 content_type, syntax_language, visibility, created_at, updated_at, expires_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
	)
		.bind(
			id,
			ownerType,
			ownerUserId,
			guestKeyHash,
			options.title ?? 'Untitled paste',
			options.content ?? 'hello world',
			options.contentType ?? 'plain',
			options.syntaxLanguage ?? 'plaintext',
			options.visibility ?? 'unlisted',
			options.createdAt ?? now,
			options.updatedAt ?? now,
			options.expiresAt ?? null,
		)
		.run();
	return id;
}

beforeEach(async () => {
	await resetPasteData();
});

describe('paste migration and constraints', () => {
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
			'app_meta',
			'users',
			'sessions',
			'auth_rate_limits',
			'short_links',
			'daily_link_quotas',
			'user_preferences',
			'bio_pages',
			'bio_links',
			'pastes',
		]) {
			expect(tableNames).toContain(expected);
		}

		const columns = await env.DB.prepare('PRAGMA table_info(pastes)').all<{
			name: string;
		}>();
		expect((columns.results ?? []).map((column) => column.name)).toEqual(
			expect.arrayContaining([
				'id',
				'owner_type',
				'owner_user_id',
				'guest_key_hash',
				'title',
				'content',
				'content_type',
				'syntax_language',
				'visibility',
				'created_at',
				'updated_at',
				'expires_at',
			]),
		);

		const indexes = await env.DB.prepare(
			"SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'pastes'",
		).all<{ name: string }>();
		expect((indexes.results ?? []).map((row) => row.name)).toEqual(
			expect.arrayContaining([
				'idx_pastes_owner_user',
				'idx_pastes_owner_guest',
				'idx_pastes_expires_at',
			]),
		);
	});

	it('enforces member and guest ownership shapes', async () => {
		const userId = await insertUser('owner_user');

		await expect(
			insertPaste({ ownerType: 'member', ownerUserId: userId }),
		).resolves.toMatch(/^[0-9a-f]{12}$/);
		await expect(insertPaste({ ownerType: 'guest' })).resolves.toMatch(
			/^[0-9a-f]{12}$/,
		);

		// Members require an owner user id and must not carry a guest hash.
		await expect(
			insertPaste({ ownerType: 'member', ownerUserId: null }),
		).rejects.toThrow(/CHECK/i);
		await expect(
			insertPaste({
				ownerType: 'member',
				ownerUserId: userId,
				guestKeyHash: VALID_GUEST_HASH,
			}),
		).rejects.toThrow(/CHECK/i);

		// Guests require a hash and must not carry an owner user id.
		await expect(
			insertPaste({ ownerType: 'guest', guestKeyHash: null }),
		).rejects.toThrow(/CHECK/i);
		await expect(
			insertPaste({ ownerType: 'guest', ownerUserId: userId }),
		).rejects.toThrow(/CHECK/i);

		// Unknown owner types are rejected by the column check.
		await expect(insertPaste({ ownerType: 'admin' })).rejects.toThrow(/CHECK/i);
	});

	it('stores guest ownership only as a 64-character lowercase SHA-256 hex hash', async () => {
		const validHash = 'f'.repeat(64);
		await expect(
			insertPaste({ ownerType: 'guest', guestKeyHash: validHash }),
		).resolves.toBeTruthy();
		await expect(
			insertPaste({ ownerType: 'guest', guestKeyHash: 'a'.repeat(63) }),
		).rejects.toThrow(/CHECK/i);
		await expect(
			insertPaste({ ownerType: 'guest', guestKeyHash: 'A'.repeat(64) }),
		).rejects.toThrow(/CHECK/i);
		await expect(
			insertPaste({ ownerType: 'guest', guestKeyHash: 'g'.repeat(64) }),
		).rejects.toThrow(/CHECK/i);
		await expect(
			insertPaste({ ownerType: 'guest', guestKeyHash: 'raw-guest-token' }),
		).rejects.toThrow(/CHECK/i);

		const count = await env.DB.prepare(
			"SELECT COUNT(*) AS count FROM pastes WHERE guest_key_hash = ?",
		)
			.bind(validHash)
			.first<{ count: number }>();
		expect(count?.count).toBe(1);
	});

	it('allows private visibility only for member-owned pastes', async () => {
		const userId = await insertUser('private_user');
		await expect(
			insertPaste({ ownerType: 'member', ownerUserId: userId, visibility: 'private' }),
		).resolves.toBeTruthy();
		await expect(
			insertPaste({ ownerType: 'guest', visibility: 'private' }),
		).rejects.toThrow(/CHECK/i);

		for (const visibility of ['public', 'unlisted']) {
			await expect(
				insertPaste({ ownerType: 'member', ownerUserId: userId, visibility }),
			).resolves.toBeTruthy();
			await expect(
				insertPaste({ ownerType: 'guest', visibility }),
			).resolves.toBeTruthy();
		}
	});

	it('allows multiple pastes per owner without unique ownership constraints', async () => {
		const userId = await insertUser('multi_user');
		await insertPaste({ ownerType: 'member', ownerUserId: userId });
		await insertPaste({ ownerType: 'member', ownerUserId: userId });
		await insertPaste({ ownerType: 'guest', guestKeyHash: VALID_GUEST_HASH });
		await insertPaste({ ownerType: 'guest', guestKeyHash: VALID_GUEST_HASH });

		const memberCount = await env.DB.prepare(
			"SELECT COUNT(*) AS count FROM pastes WHERE owner_type = 'member' AND owner_user_id = ?",
		)
			.bind(userId)
			.first<{ count: number }>();
		expect(memberCount?.count).toBe(2);

		const guestCount = await env.DB.prepare(
			"SELECT COUNT(*) AS count FROM pastes WHERE owner_type = 'guest' AND guest_key_hash = ?",
		)
			.bind(VALID_GUEST_HASH)
			.first<{ count: number }>();
		expect(guestCount?.count).toBe(2);
	});

	it('cascades member pastes when the owning user is deleted', async () => {
		const userId = await insertUser('cascade_user');
		const memberPasteId = await insertPaste({ ownerType: 'member', ownerUserId: userId });
		const guestPasteId = await insertPaste({ ownerType: 'guest' });

		await env.DB.prepare('DELETE FROM users WHERE id = ?').bind(userId).run();

		const memberRow = await env.DB.prepare('SELECT id FROM pastes WHERE id = ?')
			.bind(memberPasteId)
			.first<{ id: string }>();
		expect(memberRow).toBeNull();

		const guestRow = await env.DB.prepare('SELECT id FROM pastes WHERE id = ?')
			.bind(guestPasteId)
			.first<{ id: string }>();
		expect(guestRow?.id).toBe(guestPasteId);
	});

	it('rejects member pastes whose owner user does not exist', async () => {
		await expect(
			insertPaste({ ownerType: 'member', ownerUserId: crypto.randomUUID() }),
		).rejects.toThrow(/FOREIGN KEY/i);
	});

	it('enforces bounded id, title, content, language, content-type, and visibility checks', async () => {
		const userId = await insertUser('checks_user');
		const member = { ownerType: 'member', ownerUserId: userId };

		// id length bounds: 8..64 characters.
		await expect(insertPaste({ ...member, id: 'short' })).rejects.toThrow(/CHECK/i);
		await expect(
			insertPaste({ ...member, id: 'a'.repeat(65) }),
		).rejects.toThrow(/CHECK/i);
		await expect(insertPaste({ ...member, id: 'a'.repeat(8) })).resolves.toBe(
			'a'.repeat(8),
		);
		await expect(insertPaste({ ...member, id: 'b'.repeat(64) })).resolves.toBe(
			'b'.repeat(64),
		);

		// Title is bounded to 120 characters and may be empty.
		await expect(
			insertPaste({ ...member, title: 't'.repeat(121) }),
		).rejects.toThrow(/CHECK/i);
		await expect(
			insertPaste({ ...member, title: 't'.repeat(120) }),
		).resolves.toBeTruthy();
		await expect(insertPaste({ ...member, title: '' })).resolves.toBeTruthy();

		// Content must be non-empty.
		await expect(insertPaste({ ...member, content: '' })).rejects.toThrow(/CHECK/i);

		// Syntax language length is bounded to 1..32 characters.
		await expect(
			insertPaste({ ...member, syntaxLanguage: '' }),
		).rejects.toThrow(/CHECK/i);
		await expect(
			insertPaste({ ...member, syntaxLanguage: 'l'.repeat(33) }),
		).rejects.toThrow(/CHECK/i);

		// Content type and visibility are constrained to supported enums.
		await expect(
			insertPaste({ ...member, contentType: 'richtext' }),
		).rejects.toThrow(/CHECK/i);
		await expect(
			insertPaste({ ...member, visibility: 'secret' }),
		).rejects.toThrow(/CHECK/i);
	});

	it('applies defaults and stores nullable expiration timestamps', async () => {
		const expiresAt = '2030-01-01T00:00:00.000Z';
		const pasteId = await insertPaste({ title: '', content: 'x', expiresAt });
		const row = await env.DB.prepare(
			`SELECT title, content_type, syntax_language, visibility, expires_at
			 FROM pastes
			 WHERE id = ?`,
		)
			.bind(pasteId)
			.first<{
				title: string;
				content_type: string;
				syntax_language: string;
				visibility: string;
				expires_at: string | null;
			}>();
		expect(row).toEqual({
			title: '',
			content_type: 'plain',
			syntax_language: 'plaintext',
			visibility: 'unlisted',
			expires_at: expiresAt,
		});

		const userId = await insertUser('expiry_user');
		const noExpiryId = await insertPaste({ ownerType: 'member', ownerUserId: userId });
		const noExpiry = await env.DB.prepare('SELECT expires_at FROM pastes WHERE id = ?')
			.bind(noExpiryId)
			.first<{ expires_at: string | null }>();
		expect(noExpiry?.expires_at).toBeNull();
	});
});
