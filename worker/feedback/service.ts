import { API_ERROR_CODES } from '../../src/shared/api';
import {
	FEEDBACK_LIMITS,
	type FeedbackCategory,
	type FeedbackComment,
	type FeedbackCommentResult,
	type FeedbackDetail,
	type FeedbackListData,
	type FeedbackPriority,
	type FeedbackSort,
	type FeedbackStatus,
	type FeedbackSubmissionResult,
	type FeedbackSummary,
	type FeedbackVoteData,
	type FeedbackVisibility,
} from '../../src/shared/feedback';
import { generateRandomBytes, generateToken } from '../auth/tokens';
import { ApiProblem } from '../http/problem';
import type { LinkPrincipal } from '../links/identity';
import type { ReviewerIdentity } from '../appeals/auth';
import type { FeedbackActor } from './identity';
import type {
	CreateFeedbackPayload,
	FeedbackCommentPayload,
	FeedbackReviewerPayload,
	UpdateFeedbackPayload,
} from './validation';

interface FeedbackRow {
	id: string;
	reference: string;
	category: FeedbackCategory;
	title: string;
	description: string;
	reproduction_steps: string;
	expected_behavior: string;
	actual_behavior: string;
	browser_info: string;
	os_info: string;
	device_info: string;
	evidence_urls_json: string;
	contact_email: string | null;
	visibility: FeedbackVisibility;
	status: FeedbackStatus;
	priority: FeedbackPriority;
	resolution_summary: string;
	owner_type: 'guest' | 'member';
	owner_user_id: string | null;
	guest_key_hash: string | null;
	created_at: string;
	updated_at: string;
}

interface FeedbackCommentRow {
	id: string;
	feedback_id: string;
	parent_comment_id: string | null;
	author_type: 'guest' | 'member';
	author_user_id: string | null;
	guest_key_hash: string | null;
	body: string;
	created_at: string;
	updated_at: string;
}

interface FeedbackHistoryRow {
	from_status: FeedbackStatus | null;
	to_status: FeedbackStatus;
	from_priority: FeedbackPriority | null;
	to_priority: FeedbackPriority;
	reason: string | null;
	created_at: string;
}

interface FeedbackListRow extends FeedbackRow {
	helpful_count: number;
	comment_count: number;
}

const FEEDBACK_REFERENCE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const DAY_MS = 24 * 60 * 60 * 1000;

function randomReference(): string {
	const bytes = generateRandomBytes(10);
	let suffix = '';
	for (const byte of bytes) suffix += FEEDBACK_REFERENCE_ALPHABET[byte % FEEDBACK_REFERENCE_ALPHABET.length];
	return `FB-${suffix}`;
}

function generateId(prefix: string): string {
	return `${prefix}_${generateToken(12)}`;
}

function ownerColumns(principal: LinkPrincipal): {
	ownerType: 'guest' | 'member';
	ownerUserId: string | null;
	guestKeyHash: string | null;
} {
	if (principal.accountType === 'member' && principal.userId) {
		return { ownerType: 'member', ownerUserId: principal.userId, guestKeyHash: null };
	}
	if (!principal.guestKeyHash) {
		throw new ApiProblem(500, API_ERROR_CODES.INTERNAL_ERROR);
	}
	return { ownerType: 'guest', ownerUserId: null, guestKeyHash: principal.guestKeyHash };
}

function ownerCondition(principal: LinkPrincipal): { sql: string; binds: unknown[] } {
	if (principal.accountType === 'member' && principal.userId) {
		return { sql: "owner_type = 'member' AND owner_user_id = ?", binds: [principal.userId] };
	}
	return { sql: "owner_type = 'guest' AND guest_key_hash = ?", binds: [principal.guestKeyHash] };
}

function isOwnerRow(row: FeedbackRow, principal: LinkPrincipal | null): boolean {
	if (!principal) return false;
	if (principal.accountType === 'member') {
		return row.owner_type === 'member' && row.owner_user_id === principal.userId;
	}
	return row.owner_type === 'guest' && row.guest_key_hash === principal.guestKeyHash;
}

function isCommentOwn(row: FeedbackCommentRow, principal: LinkPrincipal | null): boolean {
	if (!principal) return false;
	if (principal.accountType === 'member') {
		return row.author_type === 'member' && row.author_user_id === principal.userId;
	}
	return row.author_type === 'guest' && row.guest_key_hash === principal.guestKeyHash;
}

function parseEvidenceUrls(raw: string): string[] {
	try {
		const value: unknown = JSON.parse(raw);
		return Array.isArray(value) && value.every((entry) => typeof entry === 'string') ? value : [];
	} catch {
		return [];
	}
}

function snapshotOf(row: {
	title: string;
	category: string;
	description: string;
	reproductionSteps: string;
	expectedBehavior: string;
	actualBehavior: string;
	browserInfo: string;
	osInfo: string;
	deviceInfo: string;
	evidenceUrls: string[];
	contactEmail: string | null;
	visibility: string;
}): string {
	return JSON.stringify({
		title: row.title,
		category: row.category,
		description: row.description,
		reproductionSteps: row.reproductionSteps,
		expectedBehavior: row.expectedBehavior,
		actualBehavior: row.actualBehavior,
		browserInfo: row.browserInfo,
		osInfo: row.osInfo,
		deviceInfo: row.deviceInfo,
		evidenceUrls: row.evidenceUrls,
		contactEmail: row.contactEmail,
		visibility: row.visibility,
	});
}

function rowSnapshot(row: FeedbackRow): string {
	return snapshotOf({
		title: row.title,
		category: row.category,
		description: row.description,
		reproductionSteps: row.reproduction_steps,
		expectedBehavior: row.expected_behavior,
		actualBehavior: row.actual_behavior,
		browserInfo: row.browser_info,
		osInfo: row.os_info,
		deviceInfo: row.device_info,
		evidenceUrls: parseEvidenceUrls(row.evidence_urls_json),
		contactEmail: row.contact_email,
		visibility: row.visibility,
	});
}

async function findRowByReference(db: D1Database, reference: string): Promise<FeedbackRow | null> {
	return db
		.prepare(
			`SELECT id, reference, category, title, description, reproduction_steps, expected_behavior,
				actual_behavior, browser_info, os_info, device_info, evidence_urls_json, contact_email,
				visibility, status, priority, resolution_summary, owner_type, owner_user_id,
				guest_key_hash, created_at, updated_at
			 FROM feedback WHERE reference = ? LIMIT 1`,
		)
		.bind(reference)
		.first<FeedbackRow>();
}

async function loadLabels(db: D1Database, feedbackId: string): Promise<string[]> {
	const result = await db
		.prepare(
			`SELECT label_slug FROM feedback_label_links
			 WHERE feedback_id = ? ORDER BY label_slug ASC`,
		)
		.bind(feedbackId)
		.all<{ label_slug: string }>();
	return result.results.map((row) => row.label_slug);
}

async function loadCommentCount(db: D1Database, feedbackId: string): Promise<number> {
	const row = await db
		.prepare('SELECT COUNT(*) AS count FROM feedback_comments WHERE feedback_id = ?')
		.bind(feedbackId)
		.first<{ count: number }>();
	return row?.count ?? 0;
}

async function loadHelpfulCount(db: D1Database, feedbackId: string): Promise<number> {
	const row = await db
		.prepare('SELECT COUNT(*) AS count FROM feedback_votes WHERE feedback_id = ?')
		.bind(feedbackId)
		.first<{ count: number }>();
	return row?.count ?? 0;
}

async function loadHasVoted(
	db: D1Database,
	feedbackId: string,
	principal: LinkPrincipal | null,
): Promise<boolean> {
	if (!principal) return false;
	const row =
		principal.accountType === 'member'
			? await db
					.prepare(
						'SELECT 1 AS found FROM feedback_votes WHERE feedback_id = ? AND voter_user_id = ? LIMIT 1',
					)
					.bind(feedbackId, principal.userId)
					.first<{ found: number }>()
			: await db
					.prepare(
						'SELECT 1 AS found FROM feedback_votes WHERE feedback_id = ? AND guest_key_hash = ? LIMIT 1',
					)
					.bind(feedbackId, principal.guestKeyHash)
					.first<{ found: number }>();
	return Boolean(row);
}

async function toSummary(
	db: D1Database,
	row: FeedbackListRow | FeedbackRow,
	helpfulCount?: number,
	commentCount?: number,
): Promise<FeedbackSummary> {
	const labels = await loadLabels(db, row.id);
	const helpful = helpfulCount ?? (await loadHelpfulCount(db, row.id));
	const comments = commentCount ?? (await loadCommentCount(db, row.id));
	return {
		reference: row.reference,
		title: row.title,
		category: row.category,
		status: row.status,
		priority: row.priority,
		labels,
		visibility: row.visibility,
		createdAt: row.created_at,
		updatedAt: row.updated_at,
		helpfulCount: helpful,
		commentCount: comments,
	};
}

export async function createFeedback(
	db: D1Database,
	principal: LinkPrincipal,
	payload: CreateFeedbackPayload,
	nowMs = Date.now(),
): Promise<FeedbackSubmissionResult> {
	const owner = ownerColumns(principal);
	const nowIso = new Date(nowMs).toISOString();
	const duplicateSince = new Date(nowMs - FEEDBACK_LIMITS.duplicateWindowHours * 60 * 60 * 1000).toISOString();
	const duplicateCondition = principal.accountType === 'member' ? 'owner_user_id = ?' : 'guest_key_hash = ?';
	const duplicateBind = principal.accountType === 'member' ? principal.userId : principal.guestKeyHash;
	const duplicate = await db
		.prepare(
			`SELECT reference FROM feedback
			 WHERE owner_type = ? AND ${duplicateCondition} AND category = ? AND lower(trim(title)) = lower(trim(?))
			   AND created_at >= ? LIMIT 1`,
		)
		.bind(owner.ownerType, duplicateBind, payload.category, payload.title, duplicateSince)
		.first<{ reference: string }>();
	if (duplicate) {
		throw new ApiProblem(409, API_ERROR_CODES.FEEDBACK_DUPLICATE, {
			params: { reference: duplicate.reference },
		});
	}

	const id = generateId('fb');
	let reference = randomReference();
	for (let attempt = 0; attempt < FEEDBACK_LIMITS.referenceAttempts; attempt += 1) {
		const exists = await db
			.prepare('SELECT 1 AS found FROM feedback WHERE reference = ? LIMIT 1')
			.bind(reference)
			.first<{ found: number }>();
		if (!exists) break;
		reference = randomReference();
		if (attempt === FEEDBACK_LIMITS.referenceAttempts - 1) {
			throw new ApiProblem(500, API_ERROR_CODES.INTERNAL_ERROR);
		}
	}

	const snapshot = snapshotOf({
		title: payload.title,
		category: payload.category,
		description: payload.description,
		reproductionSteps: payload.reproductionSteps,
		expectedBehavior: payload.expectedBehavior,
		actualBehavior: payload.actualBehavior,
		browserInfo: payload.browserInfo,
		osInfo: payload.osInfo,
		deviceInfo: payload.deviceInfo,
		evidenceUrls: payload.evidenceUrls,
		contactEmail: payload.contactEmail,
		visibility: payload.visibility,
	});

	await db.batch([
		db
			.prepare(
				`INSERT INTO feedback (
					id, reference, category, title, description, reproduction_steps, expected_behavior,
					actual_behavior, browser_info, os_info, device_info, evidence_urls_json, contact_email,
					visibility, status, priority, resolution_summary, owner_type, owner_user_id,
					guest_key_hash, created_at, updated_at
				) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', 'NORMAL', '', ?, ?, ?, ?, ?)`,
			)
			.bind(
				id,
				reference,
				payload.category,
				payload.title,
				payload.description,
				payload.reproductionSteps,
				payload.expectedBehavior,
				payload.actualBehavior,
				payload.browserInfo,
				payload.osInfo,
				payload.deviceInfo,
				JSON.stringify(payload.evidenceUrls),
				payload.contactEmail,
				payload.visibility,
				owner.ownerType,
				owner.ownerUserId,
				owner.guestKeyHash,
				nowIso,
				nowIso,
			),
		db
			.prepare(
				`INSERT INTO feedback_status_history (
					id, feedback_id, from_status, to_status, from_priority, to_priority,
					actor_type, actor_user_id, actor_reference, reason, created_at
				) VALUES (?, ?, NULL, 'OPEN', NULL, 'NORMAL', 'submitter', ?, ?, NULL, ?)`,
			)
			.bind(
				generateId('fsh'),
				id,
				principal.userId,
				principal.accountType === 'member' ? `member:${principal.userId}` : 'guest',
				nowIso,
			),
		db
			.prepare(
				`INSERT INTO feedback_revisions (
					id, feedback_id, revision_number, editor_type, editor_user_id, snapshot_json, created_at
				) VALUES (?, ?, 1, 'submitter', ?, ?, ?)`,
			)
			.bind(generateId('frv'), id, principal.userId, snapshot, nowIso),
	]);

	return {
		reference,
		visibility: payload.visibility,
		status: 'OPEN',
		priority: 'NORMAL',
		createdAt: nowIso,
	};
}

export interface FeedbackListQuery {
	search?: string;
	category?: FeedbackCategory;
	status?: FeedbackStatus;
	priority?: FeedbackPriority;
	label?: string;
	sort?: FeedbackSort;
	page: number;
	pageSize: number;
}

interface NormalizedListQuery {
	sql: string;
	binds: unknown[];
	sort: FeedbackSort;
	page: number;
	pageSize: number;
	orderBy: string;
}

function normalizeListQuery(query: Partial<FeedbackListQuery>): NormalizedListQuery {
	const page = Math.max(1, Math.floor(query.page ?? 1));
	const pageSize = Math.min(
		FEEDBACK_LIMITS.listPageSizeMax,
		Math.max(1, Math.floor(query.pageSize ?? FEEDBACK_LIMITS.listPageSizeDefault)),
	);
	const sort: FeedbackSort = query.sort ?? 'newest';
	const conditions: string[] = ["f.visibility = 'public'"];
	const binds: unknown[] = [];
	const search = query.search?.trim();
	if (search && search.length > 0) {
		const lowered = search.toLowerCase();
		conditions.push(
			'(instr(lower(f.reference), ?) > 0 OR instr(lower(f.title), ?) > 0 OR instr(lower(f.description), ?) > 0)',
		);
		binds.push(lowered, lowered, lowered);
	}
	if (query.category) {
		conditions.push('f.category = ?');
		binds.push(query.category);
	}
	if (query.status) {
		conditions.push('f.status = ?');
		binds.push(query.status);
	}
	if (query.priority) {
		conditions.push('f.priority = ?');
		binds.push(query.priority);
	}
	if (query.label) {
		conditions.push(
			'EXISTS (SELECT 1 FROM feedback_label_links fl WHERE fl.feedback_id = f.id AND fl.label_slug = ?)',
		);
		binds.push(query.label);
	}
	const orderBy =
		sort === 'updated'
			? 'f.updated_at DESC, f.created_at DESC, f.id DESC'
			: sort === 'discussed'
				? 'comment_count DESC, helpful_count DESC, f.updated_at DESC, f.id DESC'
				: 'f.created_at DESC, f.id DESC';
	return { sql: conditions.join(' AND '), binds, sort, page, pageSize, orderBy };
}

export async function listPublicFeedback(
	db: D1Database,
	query: Partial<FeedbackListQuery>,
): Promise<FeedbackListData> {
	const normalized = normalizeListQuery(query);
	const orderBy = normalized.orderBy;
	const countRow = await db
		.prepare(`SELECT COUNT(*) AS total FROM feedback f WHERE ${normalized.sql}`)
		.bind(...normalized.binds)
		.first<{ total: number }>();
	const total = countRow?.total ?? 0;
	const offset = (normalized.page - 1) * normalized.pageSize;
	const rows = await db
		.prepare(
			`SELECT f.id, f.reference, f.category, f.title, f.description, f.reproduction_steps,
				f.expected_behavior, f.actual_behavior, f.browser_info, f.os_info, f.device_info,
				f.evidence_urls_json, f.contact_email, f.visibility, f.status, f.priority,
				f.resolution_summary, f.owner_type, f.owner_user_id, f.guest_key_hash,
				f.created_at, f.updated_at,
				(SELECT COUNT(*) FROM feedback_votes v WHERE v.feedback_id = f.id) AS helpful_count,
				(SELECT COUNT(*) FROM feedback_comments c WHERE c.feedback_id = f.id) AS comment_count
			 FROM feedback f WHERE ${normalized.sql}
			 ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
		)
		.bind(...normalized.binds, normalized.pageSize, offset)
		.all<FeedbackListRow>();
	const items: FeedbackSummary[] = [];
	for (const row of rows.results) {
		items.push(await toSummary(db, row, row.helpful_count, row.comment_count));
	}
	return {
		items,
		page: normalized.page,
		pageSize: normalized.pageSize,
		total,
		totalPages: total === 0 ? 0 : Math.ceil(total / normalized.pageSize),
		sort: normalized.sort,
	};
}

export async function listOwnedFeedback(
	db: D1Database,
	principal: LinkPrincipal,
	query: { page?: number; pageSize?: number; search?: string } = {},
): Promise<FeedbackListData> {
	const page = Math.max(1, Math.floor(query.page ?? 1));
	const pageSize = Math.min(
		FEEDBACK_LIMITS.listPageSizeMax,
		Math.max(1, Math.floor(query.pageSize ?? FEEDBACK_LIMITS.listPageSizeDefault)),
	);
	const owner = ownerCondition(principal);
	const conditions = [owner.sql];
	const binds: unknown[] = [...owner.binds];
	const search = query.search?.trim();
	if (search) {
		const lowered = search.toLowerCase();
		conditions.push(
			'(instr(lower(reference), ?) > 0 OR instr(lower(title), ?) > 0 OR instr(lower(description), ?) > 0)',
		);
		binds.push(lowered, lowered, lowered);
	}
	const whereSql = conditions.join(' AND ');
	const countRow = await db
		.prepare(`SELECT COUNT(*) AS total FROM feedback WHERE ${whereSql}`)
		.bind(...binds)
		.first<{ total: number }>();
	const total = countRow?.total ?? 0;
	const offset = (page - 1) * pageSize;
	const rows = await db
		.prepare(
			`SELECT id, reference, category, title, description, reproduction_steps, expected_behavior,
				actual_behavior, browser_info, os_info, device_info, evidence_urls_json, contact_email,
				visibility, status, priority, resolution_summary, owner_type, owner_user_id,
				guest_key_hash, created_at, updated_at
			 FROM feedback WHERE ${whereSql}
			 ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
		)
		.bind(...binds, pageSize, offset)
		.all<FeedbackRow>();
	const items: FeedbackSummary[] = [];
	for (const row of rows.results) items.push(await toSummary(db, row));
	return {
		items,
		page,
		pageSize,
		total,
		totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
		sort: 'newest',
	};
}

async function loadComments(
	db: D1Database,
	feedbackId: string,
	principal: LinkPrincipal | null,
): Promise<FeedbackComment[]> {
	const result = await db
		.prepare(
			`SELECT id, feedback_id, parent_comment_id, author_type, author_user_id, guest_key_hash,
				body, created_at, updated_at
			 FROM feedback_comments WHERE feedback_id = ? ORDER BY created_at ASC, id ASC`,
		)
		.bind(feedbackId)
		.all<FeedbackCommentRow>();
	return result.results.map((row) => ({
		id: row.id,
		parentCommentId: row.parent_comment_id,
		body: row.body,
		authorType: row.author_type,
		isOwn: isCommentOwn(row, principal),
		createdAt: row.created_at,
		updatedAt: row.updated_at,
	}));
}

async function loadHistory(
	db: D1Database,
	feedbackId: string,
	includeReason: boolean,
): Promise<FeedbackDetail['statusHistory']> {
	const result = await db
		.prepare(
			`SELECT from_status, to_status, from_priority, to_priority, reason, created_at
			 FROM feedback_status_history WHERE feedback_id = ? ORDER BY created_at ASC, rowid ASC`,
		)
		.bind(feedbackId)
		.all<FeedbackHistoryRow>();
	return result.results.map((row) => ({
		fromStatus: row.from_status,
		toStatus: row.to_status,
		fromPriority: row.from_priority,
		toPriority: row.to_priority,
		...(includeReason ? { reason: row.reason } : {}),
		createdAt: row.created_at,
	}));
}

async function buildDetail(
	db: D1Database,
	row: FeedbackRow,
	viewer: { principal: LinkPrincipal | null; isReviewer: boolean },
): Promise<FeedbackDetail> {
	const isOwner = isOwnerRow(row, viewer.principal);
	const includePrivate = isOwner || viewer.isReviewer;
	const labels = await loadLabels(db, row.id);
	const helpfulCount = await loadHelpfulCount(db, row.id);
	const commentCount = await loadCommentCount(db, row.id);
	const hasVoted = await loadHasVoted(db, row.id, viewer.principal);
	const detail: FeedbackDetail = {
		reference: row.reference,
		title: row.title,
		category: row.category,
		status: row.status,
		priority: row.priority,
		labels,
		visibility: row.visibility,
		createdAt: row.created_at,
		updatedAt: row.updated_at,
		helpfulCount,
		commentCount,
		description: row.description,
		reproductionSteps: row.reproduction_steps,
		expectedBehavior: row.expected_behavior,
		actualBehavior: row.actual_behavior,
		resolutionSummary: row.resolution_summary,
		hasVoted,
		isOwner,
		canModerate: viewer.isReviewer,
		comments: await loadComments(db, row.id, viewer.principal),
		statusHistory: await loadHistory(db, row.id, viewer.isReviewer),
	};
	if (includePrivate) {
		detail.contactEmail = row.contact_email;
		detail.evidenceUrls = parseEvidenceUrls(row.evidence_urls_json);
		detail.browserInfo = row.browser_info;
		detail.osInfo = row.os_info;
		detail.deviceInfo = row.device_info;
		detail.submitterType = row.owner_type;
	}
	return detail;
}

export async function getFeedbackDetail(
	db: D1Database,
	reference: string,
	viewer: { principal: LinkPrincipal | null; isReviewer: boolean },
): Promise<FeedbackDetail> {
	const row = await findRowByReference(db, reference);
	if (!row) throw new ApiProblem(404, API_ERROR_CODES.FEEDBACK_NOT_FOUND);
	const isOwner = isOwnerRow(row, viewer.principal);
	if (row.visibility === 'private' && !isOwner && !viewer.isReviewer) {
		throw new ApiProblem(404, API_ERROR_CODES.FEEDBACK_NOT_FOUND);
	}
	return buildDetail(db, row, viewer);
}

export async function updateFeedbackByOwner(
	db: D1Database,
	principal: LinkPrincipal,
	reference: string,
	payload: UpdateFeedbackPayload,
	nowMs = Date.now(),
): Promise<FeedbackDetail> {
	const row = await findRowByReference(db, reference);
	if (!row || !isOwnerRow(row, principal)) {
		throw new ApiProblem(404, API_ERROR_CODES.FEEDBACK_NOT_FOUND);
	}
	const nowIso = new Date(nowMs).toISOString();
	const nextTitle = payload.title ?? row.title;
	const nextCategory = payload.category ?? row.category;
	if (payload.title !== undefined || payload.category !== undefined) {
		const duplicateSince = new Date(nowMs - FEEDBACK_LIMITS.duplicateWindowHours * 60 * 60 * 1000).toISOString();
		const duplicateCondition = principal.accountType === 'member' ? 'owner_user_id = ?' : 'guest_key_hash = ?';
		const duplicateBind = principal.accountType === 'member' ? principal.userId : principal.guestKeyHash;
		const duplicate = await db
			.prepare(
				`SELECT reference FROM feedback
				 WHERE owner_type = ? AND ${duplicateCondition} AND category = ? AND lower(trim(title)) = lower(trim(?))
				   AND id != ? AND created_at >= ? LIMIT 1`,
			)
			.bind(principal.accountType, duplicateBind, nextCategory, nextTitle, row.id, duplicateSince)
			.first<{ reference: string }>();
		if (duplicate) {
			throw new ApiProblem(409, API_ERROR_CODES.FEEDBACK_DUPLICATE, {
				params: { reference: duplicate.reference },
			});
		}
	}
	const next = {
		title: nextTitle,
		category: nextCategory,
		description: payload.description ?? row.description,
		reproduction_steps: payload.reproductionSteps ?? row.reproduction_steps,
		expected_behavior: payload.expectedBehavior ?? row.expected_behavior,
		actual_behavior: payload.actualBehavior ?? row.actual_behavior,
		browser_info: payload.browserInfo ?? row.browser_info,
		os_info: payload.osInfo ?? row.os_info,
		device_info: payload.deviceInfo ?? row.device_info,
		evidence_urls_json: JSON.stringify(
			payload.evidenceUrls ?? parseEvidenceUrls(row.evidence_urls_json),
		),
		contact_email: payload.contactEmail !== undefined ? payload.contactEmail : row.contact_email,
		visibility: payload.visibility ?? row.visibility,
	};
	const revisionRow = await db
		.prepare('SELECT COALESCE(MAX(revision_number), 0) AS max_revision FROM feedback_revisions WHERE feedback_id = ?')
		.bind(row.id)
		.first<{ max_revision: number }>();
	const nextRevision = (revisionRow?.max_revision ?? 0) + 1;
	const snapshot = snapshotOf({
		title: next.title,
		category: next.category,
		description: next.description,
		reproductionSteps: next.reproduction_steps,
		expectedBehavior: next.expected_behavior,
		actualBehavior: next.actual_behavior,
		browserInfo: next.browser_info,
		osInfo: next.os_info,
		deviceInfo: next.device_info,
		evidenceUrls: parseEvidenceUrls(next.evidence_urls_json),
		contactEmail: next.contact_email,
		visibility: next.visibility,
	});
	await db.batch([
		db
			.prepare(
				`UPDATE feedback SET title = ?, category = ?, description = ?, reproduction_steps = ?,
					expected_behavior = ?, actual_behavior = ?, browser_info = ?, os_info = ?, device_info = ?,
					evidence_urls_json = ?, contact_email = ?, visibility = ?, updated_at = ?
				 WHERE id = ?`,
			)
			.bind(
				next.title,
				next.category,
				next.description,
				next.reproduction_steps,
				next.expected_behavior,
				next.actual_behavior,
				next.browser_info,
				next.os_info,
				next.device_info,
				next.evidence_urls_json,
				next.contact_email,
				next.visibility,
				nowIso,
				row.id,
			),
		db
			.prepare(
				`INSERT INTO feedback_revisions (
					id, feedback_id, revision_number, editor_type, editor_user_id, snapshot_json, created_at
				) VALUES (?, ?, ?, 'submitter', ?, ?, ?)`,
			)
			.bind(generateId('frv'), row.id, nextRevision, principal.userId, snapshot, nowIso),
	]);
	const updated = await findRowByReference(db, reference);
	if (!updated) throw new ApiProblem(404, API_ERROR_CODES.FEEDBACK_NOT_FOUND);
	return buildDetail(db, updated, { principal, isReviewer: false });
}

export async function addFeedbackComment(
	db: D1Database,
	actor: FeedbackActor,
	reference: string,
	payload: FeedbackCommentPayload,
	nowMs = Date.now(),
): Promise<FeedbackCommentResult> {
	const row = await findRowByReference(db, reference);
	if (!row) throw new ApiProblem(404, API_ERROR_CODES.FEEDBACK_NOT_FOUND);
	const isOwner = isOwnerRow(row, actor.principal);
	if (row.visibility === 'private' && !isOwner && actor.reviewerRole === null) {
		throw new ApiProblem(404, API_ERROR_CODES.FEEDBACK_NOT_FOUND);
	}
	if (payload.parentCommentId) {
		const parent = await db
			.prepare(
				'SELECT id FROM feedback_comments WHERE id = ? AND feedback_id = ? LIMIT 1',
			)
			.bind(payload.parentCommentId, row.id)
			.first<{ id: string }>();
		if (!parent) throw new ApiProblem(404, API_ERROR_CODES.FEEDBACK_COMMENT_NOT_FOUND);
	}
	const owner = ownerColumns(actor.principal);
	const nowIso = new Date(nowMs).toISOString();
	const id = generateId('fc');
	await db.batch([
		db
			.prepare(
				`INSERT INTO feedback_comments (
					id, feedback_id, parent_comment_id, author_type, author_user_id, guest_key_hash,
					body, created_at, updated_at
				) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			)
			.bind(
				id,
				row.id,
				payload.parentCommentId,
				owner.ownerType,
				owner.ownerUserId,
				owner.guestKeyHash,
				payload.body,
				nowIso,
				nowIso,
			),
		db.prepare('UPDATE feedback SET updated_at = ? WHERE id = ?').bind(nowIso, row.id),
	]);
	const comment: FeedbackComment = {
		id,
		parentCommentId: payload.parentCommentId,
		body: payload.body,
		authorType: actor.principal.accountType,
		isOwn: true,
		createdAt: nowIso,
		updatedAt: nowIso,
	};
	return { comment, commentCount: await loadCommentCount(db, row.id) };
}

export async function setFeedbackVote(
	db: D1Database,
	principal: LinkPrincipal,
	reference: string,
	voted: boolean,
	nowMs = Date.now(),
): Promise<FeedbackVoteData> {
	const row = await findRowByReference(db, reference);
	if (!row || row.visibility !== 'public') {
		throw new ApiProblem(404, API_ERROR_CODES.FEEDBACK_NOT_FOUND);
	}
	const voterCondition =
		principal.accountType === 'member' ? 'voter_user_id = ?' : 'guest_key_hash = ?';
	const voterBind = principal.accountType === 'member' ? principal.userId : principal.guestKeyHash;
	if (voted) {
		const existing = await db
			.prepare(`SELECT id FROM feedback_votes WHERE feedback_id = ? AND ${voterCondition} LIMIT 1`)
			.bind(row.id, voterBind)
			.first<{ id: string }>();
		if (!existing) {
			const owner = ownerColumns(principal);
			try {
				await db
					.prepare(
						`INSERT INTO feedback_votes (
							id, feedback_id, voter_type, voter_user_id, guest_key_hash, created_at
						) VALUES (?, ?, ?, ?, ?, ?)`,
					)
					.bind(
						generateId('fv'),
						row.id,
						owner.ownerType,
						owner.ownerUserId,
						owner.guestKeyHash,
						new Date(nowMs).toISOString(),
					)
					.run();
			} catch {
				// A concurrent duplicate vote is harmless and remains idempotent.
			}
		}
	} else {
		await db
			.prepare(`DELETE FROM feedback_votes WHERE feedback_id = ? AND ${voterCondition}`)
			.bind(row.id, voterBind)
			.run();
	}
	return {
		reference: row.reference,
		helpfulCount: await loadHelpfulCount(db, row.id),
		hasVoted: await loadHasVoted(db, row.id, principal),
	};
}

export async function applyFeedbackReviewerUpdate(
	db: D1Database,
	reviewer: ReviewerIdentity,
	reference: string,
	payload: FeedbackReviewerPayload,
	nowMs = Date.now(),
): Promise<void> {
	const row = await findRowByReference(db, reference);
	if (!row) throw new ApiProblem(404, API_ERROR_CODES.FEEDBACK_NOT_FOUND);
	const nowIso = new Date(nowMs).toISOString();
	const nextStatus = payload.status ?? row.status;
	const nextPriority = payload.priority ?? row.priority;
	const nextResolution =
		payload.resolutionSummary !== undefined ? payload.resolutionSummary : row.resolution_summary;
	const statements = [
		db
			.prepare(
				`UPDATE feedback SET status = ?, priority = ?, resolution_summary = ?, updated_at = ?
				 WHERE id = ?`,
			)
			.bind(nextStatus, nextPriority, nextResolution, nowIso, row.id),
		db
			.prepare(
				`INSERT INTO feedback_status_history (
					id, feedback_id, from_status, to_status, from_priority, to_priority,
					actor_type, actor_user_id, actor_reference, reason, created_at
				) VALUES (?, ?, ?, ?, ?, ?, 'reviewer', ?, ?, ?, ?)`,
			)
			.bind(
				generateId('fsh'),
				row.id,
				row.status,
				nextStatus,
				row.priority,
				nextPriority,
				reviewer.userId,
				reviewer.reference,
				payload.reason ?? null,
				nowIso,
			),
	];
	if (payload.labels !== undefined) {
		statements.push(
			db.prepare('DELETE FROM feedback_label_links WHERE feedback_id = ?').bind(row.id),
		);
		for (const slug of payload.labels) {
			statements.push(
				db
					.prepare(
						`INSERT INTO feedback_labels (slug, name, created_at) VALUES (?, ?, ?)
						 ON CONFLICT(slug) DO NOTHING`,
					)
					.bind(slug, slug, nowIso),
				db
					.prepare(
						'INSERT INTO feedback_label_links (feedback_id, label_slug, created_at) VALUES (?, ?, ?)',
					)
					.bind(row.id, slug, nowIso),
			);
		}
	}
	await db.batch(statements);
}

export async function getFeedbackReviewerDetail(
	db: D1Database,
	reviewer: ReviewerIdentity,
	reference: string,
): Promise<FeedbackDetail> {
	return getFeedbackDetail(db, reference, {
		principal: null,
		isReviewer: true,
	});
}
