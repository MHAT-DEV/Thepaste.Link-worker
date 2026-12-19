import { API_ERROR_CODES } from '../../src/shared/api';
import {
	PASTE_ID_MAX_GENERATION_ATTEMPTS,
	PASTE_LIMITS,
	PASTE_ID_PATTERN,
	type PasteContentType,
	type PasteData,
	type PasteLanguageId,
	type PasteSummary,
	type PasteVisibility,
} from '../../src/shared/pastes';
import { ApiProblem } from '../http/problem';
import {
	hasValidAccessGrant,
	hashItemPassword,
	passwordRequiredProblem,
	setItemPassword,
} from '../access/password';
import type { LinkPrincipal } from '../links/identity';
import { generatePasteId } from './ids';
import type { CreatePastePayload, UpdatePastePayload } from './validation';

interface PasteRow {
	id: string;
	owner_type: 'guest' | 'member';
	owner_user_id: string | null;
	guest_key_hash: string | null;
	title: string;
	content: string;
	content_type: PasteContentType;
	syntax_language: PasteLanguageId;
	visibility: PasteVisibility;
	created_at: string;
	updated_at: string;
	expires_at: string | null;
	password_hash: string | null;
	password_version: number;
}

const PASTE_COLUMNS =
	'id, owner_type, owner_user_id, guest_key_hash, title, content, content_type, syntax_language, visibility, created_at, updated_at, expires_at, password_hash, password_version';

function isPasteExpired(expiresAt: string | null, nowMs: number): boolean {
	if (expiresAt === null) return false;
	const expiresAtMs = Date.parse(expiresAt);
	return Number.isNaN(expiresAtMs) || expiresAtMs <= nowMs;
}

function matchesPrincipal(
	row: Pick<PasteRow, 'owner_type' | 'owner_user_id' | 'guest_key_hash'>,
	principal: LinkPrincipal | null,
): boolean {
	if (!principal) return false;
	if (row.owner_type === 'member') {
		return (
			principal.ownerType === 'member' &&
			principal.userId !== null &&
			row.owner_user_id === principal.userId
		);
	}
	return (
		principal.ownerType === 'guest' &&
		principal.guestKeyHash !== null &&
		row.guest_key_hash === principal.guestKeyHash
	);
}

function toPasteData(row: PasteRow, isOwner: boolean): PasteData {
	return {
		id: row.id,
		title: row.title,
		content: row.content,
		contentType: row.content_type,
		syntaxLanguage: row.syntax_language,
		visibility: row.visibility,
		createdAt: row.created_at,
		updatedAt: row.updated_at,
		expiresAt: row.expires_at,
		isOwner,
		passwordProtected: row.password_hash !== null,
	};
}

function toPasteSummary(row: PasteRow, nowMs: number): PasteSummary {
	return {
		id: row.id,
		title: row.title,
		contentType: row.content_type,
		syntaxLanguage: row.syntax_language,
		visibility: row.visibility,
		createdAt: row.created_at,
		updatedAt: row.updated_at,
		expiresAt: row.expires_at,
		isExpired: isPasteExpired(row.expires_at, nowMs),
		passwordProtected: row.password_hash !== null,
	};
}

function ownerClause(principal: LinkPrincipal): { sql: string; binds: unknown[] } {
	if (principal.ownerType === 'member') {
		return { sql: "owner_type = 'member' AND owner_user_id = ?", binds: [principal.userId] };
	}
	return { sql: "owner_type = 'guest' AND guest_key_hash = ?", binds: [principal.guestKeyHash] };
}

function defaultLanguageForContentType(
	contentType: PasteContentType,
	current: PasteLanguageId,
): PasteLanguageId {
	if (contentType === 'markdown') return 'markdown';
	if (contentType === 'plain') return 'plaintext';
	return current;
}

export interface CreatePasteOptions {
	nowMs?: number;
	generateId?: () => string;
}

export async function createPaste(
	db: D1Database,
	principal: LinkPrincipal,
	payload: CreatePastePayload,
	options: CreatePasteOptions = {},
): Promise<PasteData> {
	const nowMs = options.nowMs ?? Date.now();
	const nowIso = new Date(nowMs).toISOString();
	const generateId = options.generateId ?? (() => generatePasteId());
	const passwordHash = payload.password ? await hashItemPassword(payload.password) : null;

	for (let attempt = 0; attempt < PASTE_ID_MAX_GENERATION_ATTEMPTS; attempt += 1) {
		const id = generateId();
		if (!PASTE_ID_PATTERN.test(id)) continue;
		try {
			const result = await db
				.prepare(
					`INSERT INTO pastes
						(id, owner_type, owner_user_id, guest_key_hash, title, content,
						 content_type, syntax_language, visibility, created_at, updated_at, expires_at,
						 password_hash)
					 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				)
				.bind(
					id,
					principal.ownerType,
					principal.userId,
					principal.guestKeyHash,
					payload.title,
					payload.content,
					payload.contentType,
					payload.syntaxLanguage,
					payload.visibility,
					nowIso,
					nowIso,
					payload.expiresAt,
					passwordHash,
				)
				.run();
			if ((result.meta.changes ?? 0) > 0) {
				return {
					id,
					title: payload.title,
					content: payload.content,
					contentType: payload.contentType,
					syntaxLanguage: payload.syntaxLanguage,
					visibility: payload.visibility,
					createdAt: nowIso,
					updatedAt: nowIso,
					expiresAt: payload.expiresAt,
					isOwner: true,
					passwordProtected: passwordHash !== null,
				};
			}
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			if (!/unique/i.test(message)) throw error;
			const existing = await db
				.prepare('SELECT id FROM pastes WHERE id = ? LIMIT 1')
				.bind(id)
				.first<{ id: string }>();
			if (!existing) throw error;
		}
	}

	throw new ApiProblem(500, API_ERROR_CODES.INTERNAL_ERROR);
}

export async function listOwnedPastes(
	db: D1Database,
	principal: LinkPrincipal,
	options: { search?: string; limit?: number; nowMs?: number } = {},
): Promise<PasteSummary[]> {
	const owner = ownerClause(principal);
	const nowMs = options.nowMs ?? Date.now();
	const search = options.search?.trim() ?? '';
	const limit = Math.min(
		Math.max(1, Math.floor(options.limit ?? PASTE_LIMITS.listLimit)),
		PASTE_LIMITS.listLimit,
	);
	const binds: unknown[] = [...owner.binds];
	let searchSql = '';
	if (search.length > 0) {
		const needle = search.toLowerCase();
		searchSql =
			' AND (instr(lower(title), ?) > 0 OR instr(lower(content), ?) > 0 OR instr(lower(syntax_language), ?) > 0)';
		binds.push(needle, needle, needle);
	}
	binds.push(limit);

	const rows = await db
		.prepare(
			`SELECT ${PASTE_COLUMNS}
			 FROM pastes
			 WHERE ${owner.sql}${searchSql}
			 ORDER BY created_at DESC, id DESC
			 LIMIT ?`,
		)
		.bind(...binds)
		.all<PasteRow>();
	return (rows.results ?? []).map((row) => toPasteSummary(row, nowMs));
}

async function findOwnedPasteRow(
	db: D1Database,
	principal: LinkPrincipal,
	id: string,
): Promise<PasteRow | null> {
	const owner = ownerClause(principal);
	return db
		.prepare(
			`SELECT ${PASTE_COLUMNS}
			 FROM pastes
			 WHERE id = ? AND ${owner.sql}
			 LIMIT 1`,
		)
		.bind(id, ...owner.binds)
		.first<PasteRow>();
}

export interface PasteAccessTarget {
	id: string;
	passwordHash: string | null;
	passwordVersion: number;
}

/**
 * Minimal projection used by the unlock endpoint. It applies the same
 * visibility, ownership and expiry rules as `getPasteById` but never returns
 * content or metadata beyond what password verification needs.
 */
export async function findPasteAccessTarget(
	db: D1Database,
	principal: LinkPrincipal | null,
	id: string,
	nowMs = Date.now(),
): Promise<PasteAccessTarget> {
	if (!PASTE_ID_PATTERN.test(id)) {
		throw new ApiProblem(404, API_ERROR_CODES.PASTE_NOT_FOUND);
	}
	const row = await db
		.prepare(
			`SELECT id, owner_type, owner_user_id, guest_key_hash, visibility, expires_at,
			        password_hash, password_version
			 FROM pastes WHERE id = ? LIMIT 1`,
		)
		.bind(id)
		.first<{
			id: string;
			owner_type: 'guest' | 'member';
			owner_user_id: string | null;
			guest_key_hash: string | null;
			visibility: PasteVisibility;
			expires_at: string | null;
			password_hash: string | null;
			password_version: number;
		}>();
	if (!row) throw new ApiProblem(404, API_ERROR_CODES.PASTE_NOT_FOUND);
	const isOwner = matchesPrincipal(row, principal);
	if (row.visibility === 'private' && !isOwner) {
		throw new ApiProblem(404, API_ERROR_CODES.PASTE_NOT_FOUND);
	}
	if (isPasteExpired(row.expires_at, nowMs)) {
		throw new ApiProblem(410, API_ERROR_CODES.PASTE_EXPIRED);
	}
	return {
		id: row.id,
		passwordHash: row.password_hash,
		passwordVersion: row.password_version,
	};
}

export async function getPasteById(
	db: D1Database,
	principal: LinkPrincipal | null,
	id: string,
	nowMs = Date.now(),
	access?: {
		request: Request;
		/** Called only for eligible public views by someone other than the owner. */
		onView?: (scope: { ownerUserId: string | null; guestKeyHash: string | null }) => void;
	},
): Promise<PasteData> {
	if (!PASTE_ID_PATTERN.test(id)) {
		throw new ApiProblem(404, API_ERROR_CODES.PASTE_NOT_FOUND);
	}
	const row = await db
		.prepare(`SELECT ${PASTE_COLUMNS} FROM pastes WHERE id = ? LIMIT 1`)
		.bind(id)
		.first<PasteRow>();
	if (!row) throw new ApiProblem(404, API_ERROR_CODES.PASTE_NOT_FOUND);

	const isOwner = matchesPrincipal(row, principal);
	if (row.visibility === 'private' && !isOwner) {
		// Never reveal whether a private paste exists to anyone but its owner.
		throw new ApiProblem(404, API_ERROR_CODES.PASTE_NOT_FOUND);
	}
	if (isPasteExpired(row.expires_at, nowMs)) {
		throw new ApiProblem(410, API_ERROR_CODES.PASTE_EXPIRED);
	}
	if (row.password_hash !== null && !isOwner) {
		const authorized =
			access !== undefined &&
			(await hasValidAccessGrant(
				db,
				access.request,
				{ itemType: 'paste', itemId: row.id },
				row.password_version,
			));
		// Content, title and metadata never leave the Worker before the grant
		// is verified.
		if (!authorized) throw passwordRequiredProblem();
	}
	if (row.visibility === 'public' && !isOwner) {
		access?.onView?.({
			ownerUserId: row.owner_user_id,
			guestKeyHash: row.guest_key_hash,
		});
	}
	return toPasteData(row, isOwner);
}

export async function updatePaste(
	db: D1Database,
	principal: LinkPrincipal,
	id: string,
	patch: UpdatePastePayload,
	nowMs = Date.now(),
): Promise<PasteData> {
	if (!PASTE_ID_PATTERN.test(id)) {
		throw new ApiProblem(404, API_ERROR_CODES.PASTE_NOT_FOUND);
	}
	const row = await findOwnedPasteRow(db, principal, id);
	if (!row) throw new ApiProblem(404, API_ERROR_CODES.PASTE_NOT_FOUND);
	if (isPasteExpired(row.expires_at, nowMs)) {
		throw new ApiProblem(410, API_ERROR_CODES.PASTE_EXPIRED);
	}

	const nextTitle = patch.title ?? row.title;
	const nextContent = patch.content ?? row.content;
	const nextContentType = patch.contentType ?? row.content_type;
	const nextSyntaxLanguage =
		patch.syntaxLanguage ??
		(nextContentType === row.content_type
			? row.syntax_language
			: defaultLanguageForContentType(nextContentType, row.syntax_language));
	const nextVisibility = patch.visibility ?? row.visibility;
	const nextExpiresAt = patch.expiresAt === undefined ? row.expires_at : patch.expiresAt;
	const nowIso = new Date(nowMs).toISOString();
	const owner = ownerClause(principal);

	const result = await db
		.prepare(
			`UPDATE pastes
			 SET title = ?, content = ?, content_type = ?, syntax_language = ?,
				 visibility = ?, expires_at = ?, updated_at = ?
			 WHERE id = ? AND ${owner.sql}`,
		)
		.bind(
			nextTitle,
			nextContent,
			nextContentType,
			nextSyntaxLanguage,
			nextVisibility,
			nextExpiresAt,
			nowIso,
			id,
			...owner.binds,
		)
		.run();
	if ((result.meta.changes ?? 0) === 0) {
		throw new ApiProblem(404, API_ERROR_CODES.PASTE_NOT_FOUND);
	}

	if (patch.password !== undefined || patch.clearPassword === true) {
		await setItemPassword(
			db,
			{ itemType: 'paste', itemId: id },
			patch.clearPassword ? null : await hashItemPassword(patch.password ?? ''),
		);
	}

	const updated = await findOwnedPasteRow(db, principal, id);
	if (!updated) throw new ApiProblem(404, API_ERROR_CODES.PASTE_NOT_FOUND);
	return toPasteData(updated, true);
}

export async function deletePaste(
	db: D1Database,
	principal: LinkPrincipal,
	id: string,
): Promise<void> {
	if (!PASTE_ID_PATTERN.test(id)) {
		throw new ApiProblem(404, API_ERROR_CODES.PASTE_NOT_FOUND);
	}
	const owner = ownerClause(principal);
	const results = await db.batch([
		db.prepare(`DELETE FROM pastes WHERE id = ? AND ${owner.sql}`).bind(id, ...owner.binds),
		db
			.prepare(
				`DELETE FROM access_grants
				 WHERE item_type = 'paste' AND item_id = ?
				   AND NOT EXISTS (SELECT 1 FROM pastes WHERE id = ?)`,
			)
			.bind(id, id),
	]);
	if ((results[0]?.meta.changes ?? 0) === 0) {
		throw new ApiProblem(404, API_ERROR_CODES.PASTE_NOT_FOUND);
	}
}
