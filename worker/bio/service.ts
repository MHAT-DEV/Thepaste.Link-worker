import { API_ERROR_CODES } from '../../src/shared/api';
import {
	BIO_LINKS_MAX,
	BIO_THEMES,
	getBioPageLimit,
	BIO_USERNAME_PATTERN,
	isBioAccentColor,
	isBioBackgroundColor,
	isBioLinkIconId,
	isBioTextColor,
	isBioThemeId,
	isBioUsername,
	normalizeBioUsername,
	type BioLinkData,
	type BioLinkIconId,
	type BioPageData,
	type BioThemeConfig,
	type BioThemeId,
	type PublicBioLink,
	type PublicBioPageData,
} from '../../src/shared/bio';
import { getQuotaWindow, normalizeDestinationUrl } from '../../src/shared/links';
import type { MemberTier } from '../../src/shared/membership';
import {
	hasValidAccessGrant,
	hashItemPassword,
	passwordRequiredProblem,
	setItemPassword,
} from '../access/password';
import { ApiProblem, validationProblem } from '../http/problem';
import { VALIDATION_CODES } from '../http/validation';
import { avatarExtensionForType } from './avatar';
import type { BioOwner } from './auth';
import type {
	CreateBioLinkPayload,
	CreateBioPagePayload,
	UpdateBioLinkPayload,
	UpdateBioPagePayload,
} from './validation';

interface BioPageRow {
	id: string;
	user_id: string | null;
	username: string;
	title: string;
	description: string;
	avatar_key: string | null;
	avatar_mode: string;
	account_avatar_key: string | null;
	password_hash: string | null;
	password_version: number;
	guest_key_hash: string | null;
	theme: string;
	background: string;
	text_color: string;
	accent_color: string;
	is_published: number;
	created_at: string;
	updated_at: string;
}

interface BioLinkRow {
	id: string;
	bio_page_id: string;
	title: string;
	destination_url: string;
	icon: string;
	sort_order: number;
	is_active: number;
	created_at: string;
	updated_at: string;
}

const MEMBER_PAGE_SELECT = `SELECT p.id, p.user_id, p.username, p.title,
	p.description, p.avatar_key, p.avatar_mode, u.avatar_key AS account_avatar_key,
	p.password_hash, p.password_version, p.theme, p.background, p.text_color, p.accent_color,
	p.is_published, p.created_at, p.updated_at, NULL AS guest_key_hash
	FROM member_bio_pages p
	INNER JOIN users u ON u.id = p.user_id`;

const GUEST_PAGE_SELECT = `SELECT id, NULL AS user_id, username, title, description, avatar_key,
	'custom' AS avatar_mode, NULL AS account_avatar_key, password_hash, password_version,
	theme, background, text_color, accent_color, is_published, created_at, updated_at,
	guest_key_hash
	FROM guest_bio_pages`;

function pageTable(owner: BioOwner): 'member_bio_pages' | 'guest_bio_pages' {
	return owner.ownerType === 'member' ? 'member_bio_pages' : 'guest_bio_pages';
}

function linkTable(owner: BioOwner): 'member_bio_links' | 'guest_bio_links' {
	return owner.ownerType === 'member' ? 'member_bio_links' : 'guest_bio_links';
}

function linkPageColumn(owner: BioOwner): 'bio_page_id' | 'guest_bio_page_id' {
	return owner.ownerType === 'member' ? 'bio_page_id' : 'guest_bio_page_id';
}

function pageOwnerClause(owner: BioOwner): { sql: string; binds: unknown[] } {
	if (owner.ownerType === 'member') {
		if (owner.pageId) {
			return { sql: 'user_id = ? AND id = ?', binds: [owner.userId, owner.pageId] };
		}
		return { sql: 'user_id = ?', binds: [owner.userId] };
	}
	return { sql: 'guest_key_hash = ?', binds: [owner.guestKeyHash] };
}

function effectiveAvatarKey(row: BioPageRow): string | null {
	if (row.avatar_mode === 'account') return row.account_avatar_key;
	return row.avatar_key;
}

function safeThemeConfig(row: BioPageRow): BioThemeConfig {
	const theme: BioThemeId = isBioThemeId(row.theme) ? row.theme : 'minimal';
	const preset = BIO_THEMES[theme];
	return {
		theme,
		background: isBioBackgroundColor(row.background) ? row.background : preset.background,
		textColor: isBioTextColor(row.text_color) ? row.text_color : preset.textColor,
		accentColor: isBioAccentColor(row.accent_color) ? row.accent_color : preset.accentColor,
	};
}

function safeIcon(value: string): BioLinkIconId {
	return isBioLinkIconId(value) ? value : 'link';
}

function toBioPageData(row: BioPageRow, origin: string): BioPageData {
	const theme = safeThemeConfig(row);
	const avatarMode = row.avatar_mode === 'account' ? 'account' : 'custom';
	return {
		id: row.id,
		username: row.username,
		profileUrl: new URL(`/u/${encodeURIComponent(row.username)}`, origin).toString(),
		title: row.title,
		description: row.description,
		avatarUrl: effectiveAvatarKey(row)
			? `/api/bio/pages/${encodeURIComponent(row.id)}/avatar?v=${encodeURIComponent(row.updated_at)}`
			: null,
		avatarMode,
		theme: theme.theme,
		background: theme.background,
		textColor: theme.textColor,
		accentColor: theme.accentColor,
		isPublished: row.is_published === 1,
		passwordProtected: row.password_hash !== null,
		createdAt: row.created_at,
		updatedAt: row.updated_at,
	};
}

function toBioLinkData(row: BioLinkRow): BioLinkData {
	return {
		id: row.id,
		title: row.title,
		destinationUrl: row.destination_url,
		icon: safeIcon(row.icon),
		sortOrder: row.sort_order,
		isActive: row.is_active === 1,
		createdAt: row.created_at,
		updatedAt: row.updated_at,
	};
}

export async function findOwnedBioPageRow(
	db: D1Database,
	owner: BioOwner,
): Promise<BioPageRow | null> {
	if (owner.ownerType === 'member') {
		const pageFilter = owner.pageId ? 'AND p.id = ?' : '';
		const binds = owner.pageId ? [owner.userId, owner.pageId] : [owner.userId];
		return db
			.prepare(
				`${MEMBER_PAGE_SELECT} WHERE p.user_id = ? ${pageFilter}
				 ORDER BY p.created_at ASC, p.id ASC LIMIT 1`,
			)
			.bind(...binds)
			.first<BioPageRow>();
	}
	return db
		.prepare(`${GUEST_PAGE_SELECT} WHERE guest_key_hash = ? LIMIT 1`)
		.bind(owner.guestKeyHash)
		.first<BioPageRow>();
}

export async function listBioPagesForOwner(
	db: D1Database,
	owner: BioOwner,
	origin: string,
): Promise<{ pages: BioPageData[]; limit: number | null; used: number }> {
	const limit = bioPageLimitFor(owner);
	const rows =
		owner.ownerType === 'member'
			? await db
					.prepare(
						`${MEMBER_PAGE_SELECT} WHERE p.user_id = ? ORDER BY p.created_at ASC, p.id ASC`,
					)
					.bind(owner.userId)
					.all<BioPageRow>()
			: await db
					.prepare(`${GUEST_PAGE_SELECT} WHERE guest_key_hash = ? LIMIT 1`)
					.bind(owner.guestKeyHash)
					.all<BioPageRow>();
	const pages = (rows.results ?? []).map((row) => toBioPageData(row, origin));
	return { pages, limit, used: pages.length };
}

async function requireOwnedBioPageRow(db: D1Database, owner: BioOwner): Promise<BioPageRow> {
	const row = await findOwnedBioPageRow(db, owner);
	if (!row) throw new ApiProblem(404, API_ERROR_CODES.BIO_NOT_FOUND);
	return row;
}

export async function getBioPageForOwner(
	db: D1Database,
	owner: BioOwner,
	origin: string,
): Promise<BioPageData> {
	const row = await requireOwnedBioPageRow(db, owner);
	return toBioPageData(row, origin);
}

function validationIssueForUsername(username: string): { code: string; params?: Record<string, number> } {
	if (username.length === 0) return { code: VALIDATION_CODES.REQUIRED };
	if (username.length < 3) return { code: VALIDATION_CODES.TOO_SHORT, params: { min: 3 } };
	if (username.length > 24) return { code: VALIDATION_CODES.TOO_LONG, params: { max: 24 } };
	return { code: VALIDATION_CODES.PATTERN };
}

function isUniqueConstraintError(error: unknown): boolean {
	return String(error).toLowerCase().includes('unique');
}

function mapBioCreateUniqueError(error: unknown, owner: BioOwner): never {
	const message = String(error).toLowerCase();
	if (message.includes('bio_page_limit_reached')) {
		throw bioPageLimitProblem(bioPageLimitFor(owner));
	}
	if (message.includes('bio_username_reservations') || message.includes('username')) {
		throw new ApiProblem(409, API_ERROR_CODES.USERNAME_TAKEN);
	}
	if (
		message.includes('member_bio_pages.id') ||
		message.includes('guest_bio_pages.guest_key_hash') ||
		message.includes('guest_bio_pages.id')
	) {
		throw new ApiProblem(409, API_ERROR_CODES.BIO_PAGE_EXISTS);
	}
	if (isUniqueConstraintError(error)) {
		throw new ApiProblem(
			409,
			owner.ownerType === 'guest' ? API_ERROR_CODES.USERNAME_TAKEN : API_ERROR_CODES.BIO_PAGE_EXISTS,
		);
	}
	throw error;
}

/** Current tier limit; null means unlimited (Administrator). */
function bioPageLimitFor(owner: BioOwner): number | null {
	return getBioPageLimit(owner.ownerType, owner.membership ?? 'free');
}

function bioPageLimitReached(used: number, limit: number | null): boolean {
	return limit !== null && used >= limit;
}

function bioPageLimitProblem(limit: number | null): ApiProblem {
	return new ApiProblem(409, API_ERROR_CODES.BIO_PAGE_LIMIT_REACHED, {
		...(limit === null ? {} : { params: { limit } }),
	});
}

async function countMemberBioPages(db: D1Database, userId: string | null): Promise<number> {
	if (!userId) return 0;
	const row = await db
		.prepare('SELECT COUNT(*) AS count FROM member_bio_pages WHERE user_id = ?')
		.bind(userId)
		.first<{ count: number }>();
	return row?.count ?? 0;
}

async function findMemberAccountUsername(db: D1Database, userId: string | null): Promise<string | null> {
	if (!userId) return null;
	const row = await db
		.prepare('SELECT username FROM users WHERE id = ? LIMIT 1')
		.bind(userId)
		.first<{ username: string }>();
	return row?.username ?? null;
}

export async function createBioPage(
	db: D1Database,
	owner: BioOwner,
	input: CreateBioPagePayload,
	origin: string,
	nowMs = Date.now(),
): Promise<BioPageData> {
	const existing =
		owner.ownerType === 'guest'
			? await db
					.prepare('SELECT id FROM guest_bio_pages WHERE guest_key_hash = ? LIMIT 1')
					.bind(owner.guestKeyHash)
					.first<{ id: string }>()
			: null;
	if (existing) throw new ApiProblem(409, API_ERROR_CODES.BIO_PAGE_EXISTS);

	if (owner.ownerType === 'member') {
		const used = await countMemberBioPages(db, owner.userId);
		const limit = bioPageLimitFor(owner);
		if (bioPageLimitReached(used, limit)) throw bioPageLimitProblem(limit);
	}

	let username: string;
	if (owner.ownerType === 'member') {
		const accountUsername = await findMemberAccountUsername(db, owner.userId);
		if (!accountUsername) throw new ApiProblem(404, API_ERROR_CODES.BIO_NOT_FOUND);
		username = input.username ? normalizeBioUsername(input.username) : accountUsername;
		if (!BIO_USERNAME_PATTERN.test(username) || !isBioUsername(username)) {
			const issue = validationIssueForUsername(username);
			throw validationProblem([
				{
					path: 'username',
					code: issue.code,
					...(issue.params ? { params: issue.params } : {}),
				},
			]);
		}
	} else {
		if (!input.username) {
			throw validationProblem([{ path: 'username', code: VALIDATION_CODES.REQUIRED }]);
		}
		username = normalizeBioUsername(input.username);
		if (!BIO_USERNAME_PATTERN.test(username) || !isBioUsername(username)) {
			const issue = validationIssueForUsername(username);
			throw validationProblem([
				{
					path: 'username',
					code: issue.code,
					...(issue.params ? { params: issue.params } : {}),
				},
			]);
		}
	}

	const theme = input.theme ?? 'minimal';
	const preset = BIO_THEMES[theme];
	const background = input.background ?? preset.background;
	const textColor = input.textColor ?? preset.textColor;
	const accentColor = input.accentColor ?? preset.accentColor;
	const avatarMode = input.avatarMode === 'account' ? 'account' : 'custom';
	const passwordHash = input.password ? await hashItemPassword(input.password) : null;
	const nowIso = new Date(nowMs).toISOString();
	const id = crypto.randomUUID();

	try {
		if (owner.ownerType === 'member') {
			await db
				.prepare(
					`INSERT INTO member_bio_pages
						(id, user_id, username, title, description, avatar_key, avatar_mode, theme,
						 background, text_color, accent_color, password_hash, is_published,
						 created_at, updated_at)
					 VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
				)
				.bind(
					id,
					owner.userId,
					username,
					input.title,
					input.description ?? '',
					avatarMode,
					theme,
					background,
					textColor,
					accentColor,
					passwordHash,
					nowIso,
					nowIso,
				)
				.run();
		} else {
			const results = await db.batch([
				db
					.prepare(
						`INSERT INTO bio_username_reservations
							(username, owner_type, owner_id, created_at)
						 SELECT ?, 'guest_bio_page', ?, ?
						 WHERE NOT EXISTS (
								SELECT 1 FROM bio_username_reservations WHERE username = ?
						 )`,
					)
					.bind(username, id, nowIso, username),
				db
					.prepare(
						`INSERT INTO guest_bio_pages
							(id, guest_key_hash, username, title, description, avatar_key, theme,
							 background, text_color, accent_color, is_published, created_at,
							 updated_at, password_hash)
						 SELECT ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, 0, ?, ?, ?
						 WHERE NOT EXISTS (
								SELECT 1 FROM guest_bio_pages WHERE guest_key_hash = ?
						 )
						   AND EXISTS (
								SELECT 1 FROM bio_username_reservations
								WHERE username = ? AND owner_type = 'guest_bio_page' AND owner_id = ?
						   )`,
					)
					.bind(
						id,
						owner.guestKeyHash,
						username,
						input.title,
						input.description ?? '',
						theme,
						background,
						textColor,
						accentColor,
						nowIso,
						nowIso,
						passwordHash,
						owner.guestKeyHash,
						username,
						id,
					),
			]);
			if ((results[1]?.meta.changes ?? 0) === 0) {
				const existingPage = await db
					.prepare('SELECT id FROM guest_bio_pages WHERE guest_key_hash = ? LIMIT 1')
					.bind(owner.guestKeyHash)
					.first<{ id: string }>();
				if (existingPage) throw new ApiProblem(409, API_ERROR_CODES.BIO_PAGE_EXISTS);
				throw new ApiProblem(409, API_ERROR_CODES.USERNAME_TAKEN);
			}
		}
	} catch (error) {
		if (error instanceof ApiProblem) throw error;
		mapBioCreateUniqueError(error, owner);
	}

	const row = await requireOwnedBioPageRow(db, { ...owner, pageId: id });
	return toBioPageData(row, origin);
}

export async function updateBioPage(
	db: D1Database,
	owner: BioOwner,
	patch: UpdateBioPagePayload,
	origin: string,
	nowMs = Date.now(),
): Promise<BioPageData> {
	const existing = await requireOwnedBioPageRow(db, owner);
	const existingTheme = safeThemeConfig(existing);
	const theme = patch.theme ?? existingTheme.theme;
	const preset = BIO_THEMES[theme];

	const background =
		patch.background ??
		(patch.theme !== undefined ? preset.background : existingTheme.background);
	const textColor =
		patch.textColor ??
		(patch.theme !== undefined ? preset.textColor : existingTheme.textColor);
	const accentColor =
		patch.accentColor ??
		(patch.theme !== undefined ? preset.accentColor : existingTheme.accentColor);

	const title = patch.title ?? existing.title;
	const description = patch.description ?? existing.description;
	const isPublished = patch.isPublished ?? existing.is_published === 1;
	const avatarMode =
		owner.ownerType === 'member' ? (patch.avatarMode ?? existing.avatar_mode) : 'custom';
	const nowIso = new Date(nowMs).toISOString();
	const ownerClause = pageOwnerClause(owner);
	const table = pageTable(owner);
	const avatarModeSql = owner.ownerType === 'member' ? ', avatar_mode = ?' : '';
	const avatarModeBinds = owner.ownerType === 'member' ? [avatarMode] : [];

	const result = await db
		.prepare(
			`UPDATE ${table}
			 SET title = ?, description = ?, theme = ?, background = ?, text_color = ?,
				accent_color = ?, is_published = ?${avatarModeSql}, updated_at = ?
			 WHERE id = ? AND ${ownerClause.sql}`,
		)
		.bind(
			title,
			description,
			theme,
			background,
			textColor,
			accentColor,
			isPublished ? 1 : 0,
			...avatarModeBinds,
			nowIso,
			existing.id,
			...ownerClause.binds,
		)
		.run();
	if ((result.meta.changes ?? 0) === 0) {
		throw new ApiProblem(404, API_ERROR_CODES.BIO_NOT_FOUND);
	}

	if (patch.clearPassword || patch.password !== undefined) {
		await setItemPassword(
			db,
			{
				itemType: owner.ownerType === 'member' ? 'member_bio_page' : 'guest_bio_page',
				itemId: existing.id,
			},
			patch.clearPassword ? null : await hashItemPassword(patch.password ?? ''),
		);
	}

	const row = await findOwnedBioPageRow(db, { ...owner, pageId: existing.id });
	if (!row) throw new ApiProblem(404, API_ERROR_CODES.BIO_NOT_FOUND);
	return toBioPageData(row, origin);
}

async function deleteAvatarObject(bucket: R2Bucket, key: string | null): Promise<void> {
	if (!key) return;
	try {
		await bucket.delete(key);
	} catch (error) {
		console.error(
			JSON.stringify({
				level: 'error',
				message: 'Failed to delete bio avatar object',
				error: error instanceof Error ? error.message : String(error),
			}),
		);
	}
}

export async function deleteBioPageForOwner(
	db: D1Database,
	bucket: R2Bucket,
	owner: BioOwner,
): Promise<void> {
	const existing = await requireOwnedBioPageRow(db, owner);
	const ownerClause = pageOwnerClause(owner);
	const table = pageTable(owner);
	const reservationOwnerType = owner.ownerType === 'member' ? 'bio_page' : 'guest_bio_page';
	const results = await db.batch([
		db
			.prepare(`DELETE FROM ${table} WHERE id = ? AND ${ownerClause.sql}`)
			.bind(existing.id, ...ownerClause.binds),
		db
			.prepare(
				`DELETE FROM bio_username_reservations
				 WHERE username = ? AND owner_type = ? AND owner_id = ?`,
			)
			.bind(existing.username, reservationOwnerType, existing.id),
		db
			.prepare('DELETE FROM access_grants WHERE item_type = ? AND item_id = ?')
			.bind(reservationOwnerType === 'bio_page' ? 'member_bio_page' : 'guest_bio_page', existing.id),
	]);
	if ((results[0]?.meta.changes ?? 0) === 0) {
		throw new ApiProblem(404, API_ERROR_CODES.BIO_NOT_FOUND);
	}
	await deleteAvatarObject(bucket, existing.avatar_key);
}

function avatarScope(owner: BioOwner, pageId: string): string {
	return owner.ownerType === 'member'
		? `member/${pageId}`
		: `guest/${String(owner.guestKeyHash)}`;
}

function avatarDayScope(owner: BioOwner, pageId: string): string {
	return owner.ownerType === 'member'
		? `member:${pageId}`
		: `guest:${String(owner.guestKeyHash)}`;
}

export async function saveBioAvatar(
	db: D1Database,
	bucket: R2Bucket,
	owner: BioOwner,
	bytes: Uint8Array,
	contentType: 'image/png' | 'image/jpeg' | 'image/webp',
	origin: string,
	nowMs = Date.now(),
): Promise<BioPageData> {
	const existing = await requireOwnedBioPageRow(db, owner);
	const dayScope = avatarDayScope(owner, existing.id);
	const { quotaDate, resetAt } = getQuotaWindow(nowMs);
	const usedToday = await db
		.prepare(
			'SELECT page_scope FROM bio_avatar_daily_updates WHERE page_scope = ? AND day_key = ? LIMIT 1',
		)
		.bind(dayScope, quotaDate)
		.first<{ page_scope: string }>();
	if (usedToday) {
		throw new ApiProblem(429, API_ERROR_CODES.AVATAR_DAILY_LIMIT_REACHED, {
			params: { resetAt },
		});
	}

	const key = `bio-avatars/${avatarScope(owner, existing.id)}/${crypto.randomUUID()}.${avatarExtensionForType(contentType)}`;
	await bucket.put(key, bytes, {
		httpMetadata: { contentType },
	});

	const nowIso = new Date(nowMs).toISOString();
	const ownerClause = pageOwnerClause(owner);
	const avatarModeSql = owner.ownerType === 'member' ? ", avatar_mode = 'custom'" : '';
	try {
		const reservation = await db
			.prepare(
				`INSERT OR IGNORE INTO bio_avatar_daily_updates (page_scope, day_key, updated_at)
				 VALUES (?, ?, ?)`,
			)
			.bind(dayScope, quotaDate, nowIso)
			.run();
		if ((reservation.meta.changes ?? 0) === 0) {
			throw new ApiProblem(429, API_ERROR_CODES.AVATAR_DAILY_LIMIT_REACHED, {
				params: { resetAt },
			});
		}
		const result = await db
			.prepare(
				`UPDATE ${pageTable(owner)} SET avatar_key = ?${avatarModeSql}, updated_at = ?
				 WHERE id = ? AND ${ownerClause.sql}`,
			)
			.bind(key, nowIso, existing.id, ...ownerClause.binds)
			.run();
		if ((result.meta.changes ?? 0) === 0) {
			throw new ApiProblem(404, API_ERROR_CODES.BIO_NOT_FOUND);
		}
	} catch (error) {
		await deleteAvatarObject(bucket, key);
		if (error instanceof ApiProblem && error.code === API_ERROR_CODES.AVATAR_DAILY_LIMIT_REACHED) {
			throw error;
		}
		// The page update failed after the daily marker was reserved: release it
		// so a failed upload never consumes the quota.
		await db
			.prepare('DELETE FROM bio_avatar_daily_updates WHERE page_scope = ? AND day_key = ?')
			.bind(dayScope, quotaDate)
			.run()
			.catch(() => undefined);
		throw error;
	}

	if (existing.avatar_key && existing.avatar_key !== key) {
		await deleteAvatarObject(bucket, existing.avatar_key);
	}

	const row = await findOwnedBioPageRow(db, { ...owner, pageId: existing.id });
	if (!row) throw new ApiProblem(404, API_ERROR_CODES.BIO_NOT_FOUND);
	return toBioPageData(row, origin);
}

export async function removeBioAvatar(
	db: D1Database,
	bucket: R2Bucket,
	owner: BioOwner,
	origin: string,
	nowMs = Date.now(),
): Promise<BioPageData> {
	const existing = await requireOwnedBioPageRow(db, owner);
	if (existing.avatar_key) {
		const nowIso = new Date(nowMs).toISOString();
		const ownerClause = pageOwnerClause(owner);
		await db
			.prepare(
				`UPDATE ${pageTable(owner)} SET avatar_key = NULL, updated_at = ?
				 WHERE id = ? AND ${ownerClause.sql}`,
			)
			.bind(nowIso, existing.id, ...ownerClause.binds)
			.run();
		await deleteAvatarObject(bucket, existing.avatar_key);
	}
	const row = await requireOwnedBioPageRow(db, owner);
	return toBioPageData(row, origin);
}

export async function getOwnedBioAvatarKey(
	db: D1Database,
	owner: BioOwner,
): Promise<string | null> {
	const row = await findOwnedBioPageRow(db, owner);
	if (!row) return null;
	return effectiveAvatarKey(row);
}

export interface PublicBioAvatarTarget {
	itemType: 'member_bio_page' | 'guest_bio_page';
	itemId: string;
	ownerUserId: string | null;
	passwordHash: string | null;
	passwordVersion: number;
	avatarKey: string | null;
}

export async function findProtectedBioTarget(
	db: D1Database,
	username: string,
): Promise<PublicBioAvatarTarget | null> {
	return findPublicBioAvatarTarget(db, username);
}

export async function findPublicBioAvatarTarget(
	db: D1Database,
	username: string,
): Promise<PublicBioAvatarTarget | null> {
	if (!isBioUsername(username)) return null;
	const memberRow = await db
		.prepare(
			`SELECT p.id, p.user_id, p.avatar_key, p.avatar_mode, u.avatar_key AS account_avatar_key,
			        p.password_hash, p.password_version
			 FROM member_bio_pages p
			 INNER JOIN users u ON u.id = p.user_id
			 WHERE p.username = ?
			   AND p.is_published = 1 AND u.status = 'active'
			 LIMIT 1`,
		)
		.bind(username)
		.first<{
			id: string;
			user_id: string;
			avatar_key: string | null;
			avatar_mode: string;
			account_avatar_key: string | null;
			password_hash: string | null;
			password_version: number;
		}>();
	if (memberRow) {
		return {
			itemType: 'member_bio_page',
			itemId: memberRow.id,
			ownerUserId: memberRow.user_id,
			passwordHash: memberRow.password_hash,
			passwordVersion: memberRow.password_version,
			avatarKey:
				memberRow.avatar_mode === 'account'
					? memberRow.account_avatar_key
					: memberRow.avatar_key,
		};
	}
	const guestRow = await db
		.prepare(
			`SELECT id, avatar_key, password_hash, password_version
			 FROM guest_bio_pages
			 WHERE username = ? AND is_published = 1
			 LIMIT 1`,
		)
		.bind(username)
		.first<{
			id: string;
			avatar_key: string | null;
			password_hash: string | null;
			password_version: number;
		}>();
	if (!guestRow) return null;
	return {
		itemType: 'guest_bio_page',
		itemId: guestRow.id,
		ownerUserId: null,
		passwordHash: guestRow.password_hash,
		passwordVersion: guestRow.password_version,
		avatarKey: guestRow.avatar_key,
	};
}

function linkSelect(owner: BioOwner): string {
	const pageColumn = linkPageColumn(owner);
	return `SELECT id, ${pageColumn} AS bio_page_id, title, destination_url, icon, sort_order,
		is_active, created_at, updated_at
		FROM ${linkTable(owner)}`;
}

async function listBioLinkRowsByPage(
	db: D1Database,
	table: 'member_bio_links' | 'guest_bio_links',
	pageColumn: 'bio_page_id' | 'guest_bio_page_id',
	pageId: string,
): Promise<BioLinkRow[]> {
	const rows = await db
		.prepare(
			`SELECT id, ${pageColumn} AS bio_page_id, title, destination_url, icon, sort_order,
				is_active, created_at, updated_at
			 FROM ${table}
			 WHERE ${pageColumn} = ?
			 ORDER BY sort_order ASC, created_at ASC, id ASC`,
		)
		.bind(pageId)
		.all<BioLinkRow>();
	return rows.results ?? [];
}

async function listBioLinkRows(
	db: D1Database,
	owner: BioOwner,
	pageId: string,
): Promise<BioLinkRow[]> {
	return listBioLinkRowsByPage(db, linkTable(owner), linkPageColumn(owner), pageId);
}

export async function listBioLinksForOwner(
	db: D1Database,
	owner: BioOwner,
): Promise<BioLinkData[]> {
	const page = await requireOwnedBioPageRow(db, owner);
	const rows = await listBioLinkRows(db, owner, page.id);
	return rows.map(toBioLinkData);
}

export async function createBioLink(
	db: D1Database,
	owner: BioOwner,
	input: CreateBioLinkPayload,
	nowMs = Date.now(),
): Promise<BioLinkData> {
	const page = await requireOwnedBioPageRow(db, owner);
	const table = linkTable(owner);
	const pageColumn = linkPageColumn(owner);
	const stats = await db
		.prepare(
			`SELECT COUNT(*) AS link_count, COALESCE(MAX(sort_order), -1) AS max_order
			 FROM ${table} WHERE ${pageColumn} = ?`,
		)
		.bind(page.id)
		.first<{ link_count: number; max_order: number }>();
	if ((stats?.link_count ?? 0) >= BIO_LINKS_MAX) {
		throw validationProblem([
			{
				path: 'links',
				code: VALIDATION_CODES.LIMIT_REACHED,
				params: { max: BIO_LINKS_MAX },
			},
		]);
	}

	const id = crypto.randomUUID();
	const nowIso = new Date(nowMs).toISOString();
	const sortOrder = (stats?.max_order ?? -1) + 1;
	const icon = input.icon ?? 'link';
	const isActive = input.isActive ?? true;
	const ownerClause = pageOwnerClause(owner);

	await db.batch([
		db
			.prepare(
				`INSERT INTO ${table}
					(id, ${pageColumn}, title, destination_url, icon, sort_order, is_active,
					 created_at, updated_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			)
			.bind(
				id,
				page.id,
				input.title,
				input.destinationUrl,
				icon,
				sortOrder,
				isActive ? 1 : 0,
				nowIso,
				nowIso,
			),
		db
			.prepare(
				`UPDATE ${pageTable(owner)} SET updated_at = ?
				 WHERE id = ? AND ${ownerClause.sql}`,
			)
			.bind(nowIso, page.id, ...ownerClause.binds),
	]);

	return {
		id,
		title: input.title,
		destinationUrl: input.destinationUrl,
		icon,
		sortOrder,
		isActive,
		createdAt: nowIso,
		updatedAt: nowIso,
	};
}

async function findOwnedBioLinkRow(
	db: D1Database,
	owner: BioOwner,
	linkId: string,
): Promise<BioLinkRow | null> {
	const ownerClause = pageOwnerClause(owner);
	const table = linkTable(owner);
	const pageColumn = linkPageColumn(owner);
	return db
		.prepare(
			`${linkSelect(owner)}
			 WHERE id = ? AND ${pageColumn} IN (
				SELECT id FROM ${pageTable(owner)} WHERE ${ownerClause.sql}
			 )
			 LIMIT 1`,
		)
		.bind(linkId, ...ownerClause.binds)
		.first<BioLinkRow>();
}

export async function updateBioLink(
	db: D1Database,
	owner: BioOwner,
	linkId: string,
	patch: UpdateBioLinkPayload,
	nowMs = Date.now(),
): Promise<BioLinkData> {
	const row = await findOwnedBioLinkRow(db, owner, linkId);
	if (!row) throw new ApiProblem(404, API_ERROR_CODES.BIO_LINK_NOT_FOUND);

	const nextTitle = patch.title ?? row.title;
	const nextDestination = patch.destinationUrl ?? row.destination_url;
	const nextIcon = patch.icon ?? safeIcon(row.icon);
	const nextActive = patch.isActive ?? row.is_active === 1;
	const nowIso = new Date(nowMs).toISOString();
	let nextSortOrder = row.sort_order;
	const table = linkTable(owner);
	const pageColumn = linkPageColumn(owner);
	const ownerClause = pageOwnerClause(owner);

	if (patch.sortOrder !== undefined) {
		const siblings = await listBioLinkRows(db, owner, row.bio_page_id);
		const maxIndex = siblings.length - 1;
		if (patch.sortOrder > maxIndex) {
			throw validationProblem([{ path: 'sortOrder', code: VALIDATION_CODES.OUT_OF_RANGE }]);
		}
		const currentIndex = siblings.findIndex((entry) => entry.id === linkId);
		const reordered = [...siblings];
		const [moved] = reordered.splice(currentIndex, 1);
		if (moved) reordered.splice(patch.sortOrder, 0, moved);
		nextSortOrder = patch.sortOrder;

		const statements: D1PreparedStatement[] = [
			db
				.prepare(
					`UPDATE ${table}
					 SET title = ?, destination_url = ?, icon = ?, is_active = ?, sort_order = ?,
						updated_at = ?
					 WHERE id = ? AND ${pageColumn} = ?`,
				)
				.bind(
					nextTitle,
					nextDestination,
					nextIcon,
					nextActive ? 1 : 0,
					nextSortOrder,
					nowIso,
					linkId,
					row.bio_page_id,
				),
		];
		for (const [index, entry] of reordered.entries()) {
			if (entry.id === linkId) continue;
			if (entry.sort_order === index) continue;
			statements.push(
				db
					.prepare(
						`UPDATE ${table} SET sort_order = ?, updated_at = ?
						 WHERE id = ? AND ${pageColumn} = ?`,
					)
					.bind(index, nowIso, entry.id, row.bio_page_id),
			);
		}
		statements.push(
			db
				.prepare(
					`UPDATE ${pageTable(owner)} SET updated_at = ?
					 WHERE id = ? AND ${ownerClause.sql}`,
				)
				.bind(nowIso, row.bio_page_id, ...ownerClause.binds),
		);
		await db.batch(statements);
	} else {
		const results = await db.batch([
			db
				.prepare(
					`UPDATE ${table}
					 SET title = ?, destination_url = ?, icon = ?, is_active = ?, updated_at = ?
					 WHERE id = ? AND ${pageColumn} = ?`,
				)
				.bind(
					nextTitle,
					nextDestination,
					nextIcon,
					nextActive ? 1 : 0,
					nowIso,
					linkId,
					row.bio_page_id,
				),
			db
				.prepare(
					`UPDATE ${pageTable(owner)} SET updated_at = ?
					 WHERE id = ? AND ${ownerClause.sql}`,
				)
				.bind(nowIso, row.bio_page_id, ...ownerClause.binds),
		]);
		if ((results[0]?.meta.changes ?? 0) === 0) {
			throw new ApiProblem(404, API_ERROR_CODES.BIO_LINK_NOT_FOUND);
		}
	}

	return {
		id: row.id,
		title: nextTitle,
		destinationUrl: nextDestination,
		icon: nextIcon,
		sortOrder: nextSortOrder,
		isActive: nextActive,
		createdAt: row.created_at,
		updatedAt: nowIso,
	};
}

export async function deleteBioLink(
	db: D1Database,
	owner: BioOwner,
	linkId: string,
	nowMs = Date.now(),
): Promise<void> {
	const row = await findOwnedBioLinkRow(db, owner, linkId);
	if (!row) throw new ApiProblem(404, API_ERROR_CODES.BIO_LINK_NOT_FOUND);

	const siblings = await listBioLinkRows(db, owner, row.bio_page_id);
	const remaining = siblings.filter((entry) => entry.id !== linkId);
	const nowIso = new Date(nowMs).toISOString();
	const table = linkTable(owner);
	const pageColumn = linkPageColumn(owner);
	const ownerClause = pageOwnerClause(owner);
	const statements: D1PreparedStatement[] = [
		db
			.prepare(`DELETE FROM ${table} WHERE id = ? AND ${pageColumn} = ?`)
			.bind(linkId, row.bio_page_id),
	];
	for (const [index, entry] of remaining.entries()) {
		if (entry.sort_order === index) continue;
		statements.push(
			db
				.prepare(
					`UPDATE ${table} SET sort_order = ?, updated_at = ?
					 WHERE id = ? AND ${pageColumn} = ?`,
				)
				.bind(index, nowIso, entry.id, row.bio_page_id),
		);
	}
	statements.push(
		db
			.prepare(
				`UPDATE ${pageTable(owner)} SET updated_at = ?
				 WHERE id = ? AND ${ownerClause.sql}`,
			)
			.bind(nowIso, row.bio_page_id, ...ownerClause.binds),
	);
	const results = await db.batch(statements);
	if ((results[0]?.meta.changes ?? 0) === 0) {
		throw new ApiProblem(404, API_ERROR_CODES.BIO_LINK_NOT_FOUND);
	}
}

function encodeHex(bytes: Uint8Array): string {
	return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Opaque, non-reversible click locator. It keeps raw page/link IDs out of
 * public responses while remaining stable for a given page and link.
 */
async function bioLinkClickToken(pageId: string, linkId: string): Promise<string> {
	const digest = await crypto.subtle.digest(
		'SHA-256',
		new TextEncoder().encode(`bio-click:${pageId}:${linkId}`),
	);
	return encodeHex(new Uint8Array(digest).slice(0, 12));
}

export async function getPublicBioPage(
	db: D1Database,
	username: string,
	origin: string,
	viewer: { request: Request; userId: string | null },
	onView?: (info: {
		pageId: string;
		ownerUserId: string | null;
		guestKeyHash: string | null;
	}) => void,
): Promise<PublicBioPageData> {
	if (!isBioUsername(username)) {
		throw new ApiProblem(404, API_ERROR_CODES.BIO_NOT_FOUND);
	}

	const memberRow = await db
		.prepare(
			`${MEMBER_PAGE_SELECT}
			 WHERE p.username = ?
			   AND p.is_published = 1 AND u.status = 'active'
			 LIMIT 1`,
		)
		.bind(username)
		.first<BioPageRow>();

	let row: BioPageRow | null = memberRow;
	let linkRows: BioLinkRow[] = [];
	if (row) {
		linkRows = await listBioLinkRowsByPage(db, 'member_bio_links', 'bio_page_id', row.id);
	} else {
		row = await db
			.prepare(`${GUEST_PAGE_SELECT} WHERE username = ? AND is_published = 1 LIMIT 1`)
			.bind(username)
			.first<BioPageRow>();
		if (!row) throw new ApiProblem(404, API_ERROR_CODES.BIO_NOT_FOUND);
		linkRows = await listBioLinkRowsByPage(
			db,
			'guest_bio_links',
			'guest_bio_page_id',
			row.id,
		);
	}

	const isOwner =
		memberRow !== null && viewer.userId !== null && row.user_id === viewer.userId;
	if (row.password_hash !== null && !isOwner) {
		const authorized = await hasValidAccessGrant(
			db,
			viewer.request,
			{
				itemType: memberRow ? 'member_bio_page' : 'guest_bio_page',
				itemId: row.id,
			},
			row.password_version,
		);
		if (!authorized) throw passwordRequiredProblem();
	}

	if (!isOwner) {
		onView?.({
			pageId: row.id,
			ownerUserId: row.user_id,
			guestKeyHash: row.user_id === null ? row.guest_key_hash : null,
		});
	}

	const theme = safeThemeConfig(row);
	const links: PublicBioLink[] = [];
	for (const link of linkRows) {
		if (link.is_active !== 1) continue;
		const destination = normalizeDestinationUrl(link.destination_url);
		if (!destination.ok) continue;
		links.push({
			title: link.title,
			destinationUrl: destination.url,
			icon: safeIcon(link.icon),
			clickUrl: `/api/bio/click/${encodeURIComponent(row.username)}/${await bioLinkClickToken(row.id, link.id)}`,
		});
	}

	return {
		username: row.username,
		title: row.title,
		description: row.description,
		avatarUrl: effectiveAvatarKey(row)
			? new URL(`/api/bio/avatar/${encodeURIComponent(row.username)}`, origin).toString()
			: null,
		theme,
		links,
	};
}

export interface PublicBioLinkTarget {
	pageId: string;
	ownerUserId: string | null;
	guestKeyHash: string | null;
	passwordHash: string | null;
	passwordVersion: number;
	linkId: string;
	destinationUrl: string;
}

/**
 * Resolves a click-tracking target. The destination always comes from the
 * stored link row, never from the request, so the endpoint cannot become an
 * open redirect. Inactive links and unpublished pages are invisible.
 */
export async function findPublicBioLinkTarget(
	db: D1Database,
	username: string,
	clickToken: string,
): Promise<PublicBioLinkTarget | null> {
	if (!isBioUsername(username) || !/^[0-9a-f]{24}$/.test(clickToken)) return null;

	const memberPage = await db
		.prepare(
			`SELECT p.id AS page_id, p.user_id AS owner_user_id, NULL AS guest_key_hash,
				p.password_hash, p.password_version
			 FROM member_bio_pages p
			 INNER JOIN users u ON u.id = p.user_id
			 WHERE p.username = ? AND p.is_published = 1 AND u.status = 'active'
			 LIMIT 1`,
		)
		.bind(username)
		.first<{
			page_id: string;
			owner_user_id: string | null;
			guest_key_hash: string | null;
			password_hash: string | null;
			password_version: number;
		}>();

	const page =
		memberPage ??
		(await db
			.prepare(
				`SELECT id AS page_id, NULL AS owner_user_id, guest_key_hash,
					password_hash, password_version
				 FROM guest_bio_pages
				 WHERE username = ? AND is_published = 1
				 LIMIT 1`,
			)
			.bind(username)
			.first<{
				page_id: string;
				owner_user_id: string | null;
				guest_key_hash: string | null;
				password_hash: string | null;
				password_version: number;
			}>());
	if (!page) return null;

	const linkTable = page.owner_user_id !== null ? 'member_bio_links' : 'guest_bio_links';
	const pageColumn = page.owner_user_id !== null ? 'bio_page_id' : 'guest_bio_page_id';
	const links = await db
		.prepare(
			`SELECT id, destination_url FROM ${linkTable}
			 WHERE ${pageColumn} = ? AND is_active = 1
			 ORDER BY sort_order ASC, created_at ASC, id ASC`,
		)
		.bind(page.page_id)
		.all<{ id: string; destination_url: string }>();

	for (const link of links.results ?? []) {
		if ((await bioLinkClickToken(page.page_id, link.id)) !== clickToken) continue;
		return {
			pageId: page.page_id,
			ownerUserId: page.owner_user_id,
			guestKeyHash: page.owner_user_id === null ? page.guest_key_hash : null,
			passwordHash: page.password_hash,
			passwordVersion: page.password_version,
			linkId: link.id,
			destinationUrl: link.destination_url,
		};
	}
	return null;
}

function ensureBioUniqueConflict(error: unknown): never {
	const message = String(error).toLowerCase();
	if (message.includes('bio_username_reservations') || message.includes('username')) {
		throw new ApiProblem(409, API_ERROR_CODES.USERNAME_TAKEN);
	}
	if (isUniqueConstraintError(error)) {
		throw new ApiProblem(409, API_ERROR_CODES.BIO_PAGE_EXISTS);
	}
	throw error;
}

/**
 * Explicitly claims the guest Bio page tied to the current guest cookie into
 * an active member account. Runs as one D1 batch/transaction and preserves the
 * page id, username, links (ids/order/content), avatar key, publish state, and
 * timestamps. Conflicting claims never partially modify either side.
 */
export async function claimGuestBioPage(
	db: D1Database,
	userId: string,
	guestKeyHash: string | null,
	origin: string,
	nowMs = Date.now(),
	membership: MemberTier = 'free',
): Promise<BioPageData> {
	const limit = getBioPageLimit('member', membership);
	const used = await countMemberBioPages(db, userId);
	if (bioPageLimitReached(used, limit)) throw bioPageLimitProblem(limit);
	if (!guestKeyHash) throw new ApiProblem(404, API_ERROR_CODES.BIO_NOT_FOUND);

	const guestRow = await db
		.prepare(`${GUEST_PAGE_SELECT} WHERE guest_key_hash = ? LIMIT 1`)
		.bind(guestKeyHash)
		.first<BioPageRow>();
	if (!guestRow) throw new ApiProblem(404, API_ERROR_CODES.BIO_NOT_FOUND);

	const nowIso = new Date(nowMs).toISOString();
	let results: D1Result[];
	try {
		results = await db.batch([
			db
				.prepare(
					`INSERT INTO member_bio_pages
						(id, user_id, username, title, description, avatar_key, avatar_mode,
						 theme, background, text_color, accent_color, password_hash,
						 password_version, is_published, created_at, updated_at)
					 SELECT g.id, ?, g.username, g.title, g.description, g.avatar_key,
						CASE WHEN g.avatar_key IS NULL THEN 'account' ELSE 'custom' END,
						g.theme, g.background, g.text_color, g.accent_color,
						g.password_hash, g.password_version, g.is_published,
						g.created_at, g.updated_at
					 FROM guest_bio_pages g
					 WHERE g.id = ? AND g.guest_key_hash = ?
					   ${limit === null ? '' : 'AND (SELECT COUNT(*) FROM member_bio_pages WHERE user_id = ?) < ?'}
					   AND (
						NOT EXISTS (
							SELECT 1 FROM bio_username_reservations r WHERE r.username = g.username
						)
						OR EXISTS (
							SELECT 1 FROM bio_username_reservations r
							WHERE r.username = g.username
							  AND r.owner_type = 'guest_bio_page'
							  AND r.owner_id = g.id
						)
					   )`,
				)
				.bind(
					userId,
					guestRow.id,
					guestKeyHash,
					...(limit === null ? [] : [userId, limit]),
				),
			db
				.prepare(
					`INSERT INTO member_bio_links
						(id, bio_page_id, title, destination_url, icon, sort_order, is_active,
						 created_at, updated_at)
					 SELECT l.id, l.guest_bio_page_id, l.title, l.destination_url, l.icon,
						l.sort_order, l.is_active, l.created_at, l.updated_at
					 FROM guest_bio_links l
					 WHERE l.guest_bio_page_id = ?
					   AND EXISTS (
						SELECT 1 FROM member_bio_pages WHERE id = ? AND user_id = ?
					   )`,
				)
				.bind(guestRow.id, guestRow.id, userId),
			db
				.prepare(
					`INSERT INTO bio_username_reservations
						(username, owner_type, owner_id, created_at)
					 SELECT g.username, 'bio_page', g.id, ?
					 FROM guest_bio_pages g
					 WHERE g.id = ? AND g.guest_key_hash = ?
					   AND EXISTS (SELECT 1 FROM member_bio_pages WHERE id = ? AND user_id = ?)
					   AND NOT EXISTS (
						SELECT 1 FROM bio_username_reservations r WHERE r.username = g.username
					   )`,
				)
				.bind(nowIso, guestRow.id, guestKeyHash, guestRow.id, userId),
			db
				.prepare(
					`UPDATE bio_username_reservations
					 SET owner_type = 'bio_page', owner_id = ?
					 WHERE username = ? AND owner_type = 'guest_bio_page' AND owner_id = ?
					   AND EXISTS (SELECT 1 FROM member_bio_pages WHERE id = ? AND user_id = ?)`,
				)
				.bind(guestRow.id, guestRow.username, guestRow.id, guestRow.id, userId),
			db
				.prepare(
					`DELETE FROM guest_bio_pages
					 WHERE id = ? AND guest_key_hash = ?
					   AND EXISTS (SELECT 1 FROM member_bio_pages WHERE id = ? AND user_id = ?)`,
				)
				.bind(guestRow.id, guestKeyHash, guestRow.id, userId),
		]);
	} catch (error) {
		const usedAfter = await countMemberBioPages(db, userId);
		if (bioPageLimitReached(usedAfter, limit)) throw bioPageLimitProblem(limit);
		ensureBioUniqueConflict(error);
	}

	if ((results[0]?.meta.changes ?? 0) === 0) {
		const usedAfter = await countMemberBioPages(db, userId);
		if (bioPageLimitReached(usedAfter, limit)) throw bioPageLimitProblem(limit);
		const claimedAfter = await db
			.prepare('SELECT id FROM member_bio_pages WHERE id = ? AND user_id = ? LIMIT 1')
			.bind(guestRow.id, userId)
			.first<{ id: string }>();
		if (claimedAfter) throw new ApiProblem(409, API_ERROR_CODES.BIO_PAGE_EXISTS);
		const guestAfter = await db
			.prepare('SELECT id FROM guest_bio_pages WHERE guest_key_hash = ? LIMIT 1')
			.bind(guestKeyHash)
			.first<{ id: string }>();
		if (!guestAfter) throw new ApiProblem(404, API_ERROR_CODES.BIO_NOT_FOUND);
		const reservation = await db
			.prepare('SELECT owner_type FROM bio_username_reservations WHERE username = ? LIMIT 1')
			.bind(guestRow.username)
			.first<{ owner_type: string }>();
		if (
			reservation &&
			!(reservation.owner_type === 'guest_bio_page')
		) {
			throw new ApiProblem(409, API_ERROR_CODES.USERNAME_TAKEN);
		}
		throw new ApiProblem(409, API_ERROR_CODES.BIO_PAGE_EXISTS);
	}

	const row = await requireOwnedBioPageRow(db, {
		ownerType: 'member',
		userId,
		guestKeyHash: null,
		membership,
		pageId: guestRow.id,
	});
	return toBioPageData(row, origin);
}
