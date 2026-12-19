import { API_ERROR_CODES } from '../../src/shared/api';
import {
	SHORT_CODE_MAX_GENERATION_ATTEMPTS,
	LINK_LIST_DEFAULT_LIMIT,
	LINK_LIST_MAX_LIMIT,
	getQuotaWindow,
	normalizeDestinationUrl,
	type LinkQuotaData,
	type LinkStatus,
	type ShortLinkData,
} from '../../src/shared/links';
import { ApiProblem } from '../http/problem';
import { hashItemPassword, setItemPassword } from '../access/password';
import { generateShortCode } from './codes';
import type { LinkPrincipal } from './identity';

interface ShortLinkRow {
	id: string;
	code: string;
	original_url: string;
	owner_type: 'guest' | 'member';
	owner_user_id: string | null;
	guest_key_hash: string | null;
	status: LinkStatus;
	created_at: string;
	updated_at: string;
	expires_at: string | null;
	click_count: number;
	password_hash: string | null;
	password_version: number;
}

export interface CreateLinkRecordInput {
	url: string;
	alias?: string;
	expiresAt?: string;
	password?: string;
}

export interface UpdateLinkRecordInput {
	url?: string;
	status?: LinkStatus;
	expiresAt?: string | null;
	password?: string;
	clearPassword?: boolean;
}

export interface CreateLinkOptions {
	nowMs?: number;
	generateCode?: () => string;
}

function toShortLinkData(row: ShortLinkRow, origin: string): ShortLinkData {
	return {
		id: row.id,
		code: row.code,
		shortUrl: new URL(`/${row.code}`, origin).toString(),
		originalUrl: row.original_url,
		status: row.status,
		createdAt: row.created_at,
		updatedAt: row.updated_at,
		expiresAt: row.expires_at,
		clickCount: row.click_count,
		passwordProtected: row.password_hash !== null,
	};
}

function ownerClause(principal: LinkPrincipal): { sql: string; binds: unknown[] } {
	if (principal.ownerType === 'member') {
		return { sql: "owner_type = 'member' AND owner_user_id = ?", binds: [principal.userId] };
	}
	return { sql: "owner_type = 'guest' AND guest_key_hash = ?", binds: [principal.guestKeyHash] };
}

export function buildQuotaExceededProblem(
	principal: LinkPrincipal,
	used: number,
	nowMs: number,
): ApiProblem {
	const dailyLimit = principal.dailyLimit;
	if (dailyLimit === null) throw new ApiProblem(500, API_ERROR_CODES.INTERNAL_ERROR);
	const { quotaDate, resetAt } = getQuotaWindow(nowMs);
	const retryAfter = Math.max(1, Math.ceil((Date.parse(resetAt) - nowMs) / 1000));
	return new ApiProblem(429, API_ERROR_CODES.DAILY_QUOTA_EXCEEDED, {
		params: {
			accountType: principal.accountType,
			dailyLimit,
			used,
			remaining: 0,
			quotaDate,
			resetAt,
			retryAfter,
		},
		headers: { 'Retry-After': String(retryAfter) },
	});
}

export async function getQuotaInfo(
	db: D1Database,
	principal: LinkPrincipal,
	nowMs = Date.now(),
): Promise<LinkQuotaData> {
	const { quotaDate, resetAt } = getQuotaWindow(nowMs);
	const row = await db
		.prepare('SELECT used_count FROM daily_link_quotas WHERE quota_key = ? AND quota_date = ? LIMIT 1')
		.bind(principal.quotaKey, quotaDate)
		.first<{ used_count: number }>();
	const used = row?.used_count ?? 0;
	const dailyLimit = principal.dailyLimit;
	return {
		accountType: principal.accountType,
		membership: principal.membership,
		dailyLimit,
		used,
		remaining: dailyLimit === null ? null : Math.max(0, dailyLimit - used),
		unlimited: dailyLimit === null,
		quotaDate,
		resetAt,
	};
}

export async function createShortLink(
	db: D1Database,
	principal: LinkPrincipal,
	input: CreateLinkRecordInput,
	origin: string,
	options: CreateLinkOptions = {},
): Promise<ShortLinkData> {
	const nowMs = options.nowMs ?? Date.now();
	const nowIso = new Date(nowMs).toISOString();
	const { quotaDate } = getQuotaWindow(nowMs);
	const generateCode = options.generateCode ?? (() => generateShortCode());
	const maxAttempts = input.alias ? 1 : SHORT_CODE_MAX_GENERATION_ATTEMPTS;

	const dailyLimit = principal.dailyLimit;
	const unlimited = dailyLimit === null;
	const insertQuotaStmt = db.prepare(
		`INSERT OR IGNORE INTO daily_link_quotas
			(quota_key, quota_date, account_type, used_count, updated_at, last_token)
		 VALUES (?, ?, ?, 0, ?, NULL)`,
	);
	const incrementQuotaStmt = db.prepare(
		`UPDATE daily_link_quotas
		 SET used_count = used_count + 1, updated_at = ?, last_token = ?
		 WHERE quota_key = ? AND quota_date = ?
		   ${unlimited ? '' : 'AND used_count < ?'}
		   AND NOT EXISTS (SELECT 1 FROM short_links WHERE code = ?)`,
	);
	const insertLinkStmt = db.prepare(
		`INSERT INTO short_links
			(id, code, original_url, owner_type, owner_user_id, guest_key_hash,
			 status, created_at, updated_at, expires_at, click_count, password_hash)
		 SELECT ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, 0, ?
		 WHERE EXISTS (
			SELECT 1 FROM daily_link_quotas
			WHERE quota_key = ? AND quota_date = ? AND last_token = ?
			  ${unlimited ? '' : 'AND used_count <= ?'}
		 )
		 AND NOT EXISTS (SELECT 1 FROM short_links WHERE code = ?)`,
	);

	const passwordHash = input.password ? await hashItemPassword(input.password) : null;

	for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
		const code = input.alias ?? generateCode();
		const id = crypto.randomUUID();
		const token = crypto.randomUUID();

		const results = await db.batch([
			insertQuotaStmt.bind(principal.quotaKey, quotaDate, principal.accountType, nowIso),
			incrementQuotaStmt.bind(
				nowIso,
				token,
				principal.quotaKey,
				quotaDate,
				...(dailyLimit === null ? [] : [dailyLimit]),
				code,
			),
			insertLinkStmt.bind(
				id,
				code,
				input.url,
				principal.ownerType,
				principal.userId,
				principal.guestKeyHash,
				nowIso,
				nowIso,
				input.expiresAt ?? null,
				passwordHash,
				principal.quotaKey,
				quotaDate,
				token,
				...(dailyLimit === null ? [] : [dailyLimit]),
				code,
			),
		]);

		const insertedChanges = results[2]?.meta.changes ?? 0;
		if (insertedChanges > 0) {
			return {
				id,
				code,
				shortUrl: new URL(`/${code}`, origin).toString(),
				originalUrl: input.url,
				status: 'active',
				createdAt: nowIso,
				updatedAt: nowIso,
				expiresAt: input.expiresAt ?? null,
				clickCount: 0,
				passwordProtected: passwordHash !== null,
			};
		}

		const existingCode = await db
			.prepare('SELECT id FROM short_links WHERE code = ? LIMIT 1')
			.bind(code)
			.first<{ id: string }>();
		if (existingCode) {
			if (input.alias) {
				throw new ApiProblem(409, API_ERROR_CODES.ALIAS_TAKEN);
			}
			continue;
		}

		if (dailyLimit !== null) {
			const quotaRow = await db
				.prepare('SELECT used_count FROM daily_link_quotas WHERE quota_key = ? AND quota_date = ? LIMIT 1')
				.bind(principal.quotaKey, quotaDate)
				.first<{ used_count: number }>();
			const used = quotaRow?.used_count ?? 0;
			if (used >= dailyLimit) {
				throw buildQuotaExceededProblem(principal, used, nowMs);
			}
		}
	}

	throw new ApiProblem(500, API_ERROR_CODES.INTERNAL_ERROR);
}

export async function listShortLinks(
	db: D1Database,
	principal: LinkPrincipal,
	origin: string,
	options: { search?: string; limit?: number } = {},
): Promise<ShortLinkData[]> {
	const owner = ownerClause(principal);
	const limit = Math.min(
		Math.max(1, Math.floor(options.limit ?? LINK_LIST_DEFAULT_LIMIT)),
		LINK_LIST_MAX_LIMIT,
	);
	const search = options.search?.trim() ?? '';
	const binds: unknown[] = [...owner.binds];
	let searchSql = '';
	if (search.length > 0) {
		const needle = search.toLowerCase();
		// `instr` is a literal substring match, so user input containing `%`, `_`,
		// or `\` needs no escaping and stays within D1's 50-byte LIKE pattern limit.
		searchSql =
			' AND (instr(lower(code), ?) > 0 OR instr(lower(original_url), ?) > 0)';
		binds.push(needle, needle);
	}
	binds.push(limit);

	const rows = await db
		.prepare(
			`SELECT id, code, original_url, owner_type, owner_user_id, guest_key_hash,
				status, created_at, updated_at, expires_at, click_count,
				password_hash, password_version
			 FROM short_links
			 WHERE ${owner.sql}${searchSql}
			 ORDER BY created_at DESC, id DESC
			 LIMIT ?`,
		)
		.bind(...binds)
		.all<ShortLinkRow>();
	return (rows.results ?? []).map((row) => toShortLinkData(row, origin));
}

async function findOwnedLinkRow(
	db: D1Database,
	principal: LinkPrincipal,
	id: string,
): Promise<ShortLinkRow | null> {
	const owner = ownerClause(principal);
	return db
		.prepare(
			`SELECT id, code, original_url, owner_type, owner_user_id, guest_key_hash,
				status, created_at, updated_at, expires_at, click_count,
				password_hash, password_version
			 FROM short_links
			 WHERE id = ? AND ${owner.sql}
			 LIMIT 1`,
		)
		.bind(id, ...owner.binds)
		.first<ShortLinkRow>();
}

export async function getShortLinkById(
	db: D1Database,
	principal: LinkPrincipal,
	id: string,
	origin: string,
): Promise<ShortLinkData> {
	const row = await findOwnedLinkRow(db, principal, id);
	if (!row) throw new ApiProblem(404, API_ERROR_CODES.LINK_NOT_FOUND);
	return toShortLinkData(row, origin);
}

export async function updateShortLink(
	db: D1Database,
	principal: LinkPrincipal,
	id: string,
	patch: UpdateLinkRecordInput,
	origin: string,
	nowMs = Date.now(),
): Promise<ShortLinkData> {
	const row = await findOwnedLinkRow(db, principal, id);
	if (!row) throw new ApiProblem(404, API_ERROR_CODES.LINK_NOT_FOUND);

	const nextUrl = patch.url ?? row.original_url;
	const nextStatus = patch.status ?? row.status;
	const nextExpiresAt = patch.expiresAt === undefined ? row.expires_at : patch.expiresAt;
	const nowIso = new Date(nowMs).toISOString();
	const owner = ownerClause(principal);

	const result = await db
		.prepare(
			`UPDATE short_links
			 SET original_url = ?, status = ?, expires_at = ?, updated_at = ?
			 WHERE id = ? AND ${owner.sql}`,
		)
		.bind(nextUrl, nextStatus, nextExpiresAt, nowIso, id, ...owner.binds)
		.run();
	if ((result.meta.changes ?? 0) === 0) {
		throw new ApiProblem(404, API_ERROR_CODES.LINK_NOT_FOUND);
	}

	if (patch.password !== undefined || patch.clearPassword === true) {
		await setItemPassword(
			db,
			{ itemType: 'short_link', itemId: id },
			patch.clearPassword ? null : await hashItemPassword(patch.password ?? ''),
		);
	}

	const updated = await findOwnedLinkRow(db, principal, id);
	if (!updated) throw new ApiProblem(404, API_ERROR_CODES.LINK_NOT_FOUND);
	return toShortLinkData(updated, origin);
}

export async function deleteShortLink(
	db: D1Database,
	principal: LinkPrincipal,
	id: string,
): Promise<void> {
	const owner = ownerClause(principal);
	const results = await db.batch([
		db.prepare(`DELETE FROM short_links WHERE id = ? AND ${owner.sql}`).bind(id, ...owner.binds),
		db
			.prepare(
				`DELETE FROM access_grants
				 WHERE item_type = 'short_link' AND item_id = ?
				   AND NOT EXISTS (SELECT 1 FROM short_links WHERE id = ?)`,
			)
			.bind(id, id),
	]);
	if ((results[0]?.meta.changes ?? 0) === 0) {
		throw new ApiProblem(404, API_ERROR_CODES.LINK_NOT_FOUND);
	}
}

export interface RedirectTarget {
	id: string;
	code: string;
	destination: string;
	ownerType: 'guest' | 'member';
	ownerUserId: string | null;
	guestKeyHash: string | null;
	passwordHash: string | null;
	passwordVersion: number;
}

export async function findActiveLinkByCode(
	db: D1Database,
	code: string,
	nowMs = Date.now(),
): Promise<RedirectTarget | null> {
	const row = await db
		.prepare(
			`SELECT id, code, original_url, owner_type, owner_user_id, guest_key_hash,
			        status, expires_at, password_hash, password_version
			 FROM short_links
			 WHERE code = ?
			 LIMIT 1`,
		)
		.bind(code)
		.first<{
			id: string;
			code: string;
			original_url: string;
			owner_type: 'guest' | 'member';
			owner_user_id: string | null;
			guest_key_hash: string | null;
			status: LinkStatus;
			expires_at: string | null;
			password_hash: string | null;
			password_version: number;
		}>();

	if (!row || row.status !== 'active') return null;
	if (row.expires_at !== null) {
		const expiresAtMs = Date.parse(row.expires_at);
		if (Number.isNaN(expiresAtMs) || expiresAtMs <= nowMs) return null;
	}
	const destination = normalizeDestinationUrl(row.original_url);
	if (!destination.ok) return null;
	return {
		id: row.id,
		code: row.code,
		destination: destination.url,
		ownerType: row.owner_type,
		ownerUserId: row.owner_user_id,
		guestKeyHash: row.guest_key_hash,
		passwordHash: row.password_hash,
		passwordVersion: row.password_version,
	};
}

export async function incrementLinkClickCount(db: D1Database, id: string): Promise<void> {
	await db
		.prepare("UPDATE short_links SET click_count = click_count + 1 WHERE id = ? AND status = 'active'")
		.bind(id)
		.run();
}
