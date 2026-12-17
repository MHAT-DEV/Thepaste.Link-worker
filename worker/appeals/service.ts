import { API_ERROR_CODES } from '../../src/shared/api';
import {
	APPEAL_TERMINAL_DECISION_STATUSES,
	APPEAL_WITHDRAWABLE_STATUSES,
	allowedAppealTransitions,
	isAppealStatus,
	scopeKey,
	type AppealCategory,
	type AppealDecisionData,
	type AppealDecisionStatus,
	type AppealEvidenceData,
	type AppealReviewerData,
	type AppealScope,
	type AppealStatusData,
	type AppealSubmissionResult,
	type AppealType,
	type AppealVerificationResult,
	type EnforcementChange,
} from '../../src/shared/appeals';
import { generateToken, sha256Hex } from '../auth/tokens';
import { ApiProblem, validationProblem } from '../http/problem';
import { VALIDATION_CODES } from '../http/validation';
import type { ReviewerIdentity } from './auth';
import type {
	CreateDomainAppealPayload,
	CreateUserAppealPayload,
	ReviewerTransitionPayload,
} from './validation';

interface AppealRow {
	id: string;
	reference: string;
	appeal_type: AppealType;
	status: string;
	category: AppealCategory;
	subject: string;
	domain: string | null;
	explanation: string;
	contact_email: string | null;
	submitter_user_id: string | null;
	scopes_json: string;
	created_at: string;
	updated_at: string;
}

interface DomainVerificationRow {
	id: string;
	appeal_id: string;
	domain: string;
	method: 'dns_txt' | 'manual';
	status: 'pending' | 'verified' | 'failed';
	record_name: string;
	challenge_hash: string;
	attempts: number;
	verified_at: string | null;
	verified_by_user_id: string | null;
	verification_note: string | null;
	created_at: string;
	updated_at: string;
}

interface DecisionRow {
	id: string;
	appeal_id: string;
	reviewer_user_id: string | null;
	reviewer_reference: string;
	decision: AppealDecisionStatus;
	reason: string;
	affected_scopes_json: string;
	countries_json: string;
	policies_json: string;
	enforcement_changes_json: string;
	created_at: string;
}

interface HistoryRow {
	from_status: string | null;
	to_status: string;
	actor_type: 'system' | 'submitter' | 'reviewer';
	actor_user_id: string | null;
	actor_reference: string;
	reason: string | null;
	created_at: string;
}

function parseJsonArray<T>(value: string): T[] {
	try {
		const parsed = JSON.parse(value) as unknown;
		return Array.isArray(parsed) ? (parsed as T[]) : [];
	} catch {
		return [];
	}
}

function toReviewerDecision(row: DecisionRow): AppealDecisionData {
	return {
		decision: row.decision,
		reason: row.reason,
		affectedScopes: parseJsonArray<AppealScope>(row.affected_scopes_json),
		countries: parseJsonArray<string>(row.countries_json),
		policies: parseJsonArray<string>(row.policies_json),
		enforcementChanges: parseJsonArray<EnforcementChange>(row.enforcement_changes_json),
		decidedAt: row.created_at,
	};
}

function isUniqueConstraintError(error: unknown): boolean {
	const message = String(error).toLowerCase();
	return message.includes('unique') || message.includes('constraint');
}

export async function generateAppealReference(): Promise<string> {
	return generateToken(24);
}

async function insertAppealWithRetry(
	db: D1Database,
	buildStatements: (
		appealId: string,
		reference: string,
	) => D1PreparedStatement[],
): Promise<string> {
	let lastError: unknown = null;
	for (let attempt = 0; attempt < 4; attempt += 1) {
		const appealId = crypto.randomUUID();
		const reference = await generateAppealReference();
		try {
			const existing = await db
				.prepare('SELECT id FROM appeals WHERE reference = ? LIMIT 1')
				.bind(reference)
				.first<{ id: string }>();
			if (existing) continue;
			await db.batch(buildStatements(appealId, reference));
			return reference;
		} catch (error) {
			lastError = error;
			if (!isUniqueConstraintError(error)) throw error;
		}
	}
	throw lastError instanceof Error ? lastError : new Error('Failed to allocate appeal reference');
}

export async function createServiceUserAppeal(
	db: D1Database,
	input: CreateUserAppealPayload,
	options: { submitterUserId?: string | null; nowMs?: number } = {},
): Promise<AppealSubmissionResult> {
	const nowMs = options.nowMs ?? Date.now();
	const nowIso = new Date(nowMs).toISOString();
	const submitterUserId = options.submitterUserId ?? null;
	const actorReference = submitterUserId ? `user:${submitterUserId}` : 'anonymous';

	const reference = await insertAppealWithRetry(db, (appealId, ref) => [
		db
			.prepare(
				`INSERT INTO appeals
				 (id, reference, appeal_type, status, category, subject, domain, explanation,
				  contact_email, submitter_user_id, scopes_json, created_at, updated_at)
				 VALUES (?, ?, 'service_user', 'SUBMITTED', ?, ?, NULL, ?, ?, ?, '[]', ?, ?)`,
			)
			.bind(
				appealId,
				ref,
				input.category,
				input.subject,
				input.explanation,
				input.contactEmail,
				submitterUserId,
				nowIso,
				nowIso,
			),
		...input.evidenceReferences.map((value) => {
			const kind = /^https?:\/\//i.test(value) ? 'reference_url' : 'reference_text';
			return db
				.prepare(
					`INSERT INTO appeal_evidence (id, appeal_id, kind, value, created_at)
					 VALUES (?, ?, ?, ?, ?)`,
				)
				.bind(crypto.randomUUID(), appealId, kind, value, nowIso);
		}),
		db
			.prepare(
				`INSERT INTO appeal_status_history
				 (id, appeal_id, from_status, to_status, actor_type, actor_user_id,
				  actor_reference, reason, created_at)
				 VALUES (?, ?, NULL, 'SUBMITTED', 'submitter', ?, ?, NULL, ?)`,
			)
			.bind(crypto.randomUUID(), appealId, submitterUserId, actorReference, nowIso),
	]);

	return {
		reference,
		status: 'SUBMITTED',
		createdAt: nowIso,
	};
}

export async function createDomainOwnerAppeal(
	db: D1Database,
	input: CreateDomainAppealPayload,
	options: { submitterUserId?: string | null; nowMs?: number } = {},
): Promise<AppealSubmissionResult> {
	const nowMs = options.nowMs ?? Date.now();
	const nowIso = new Date(nowMs).toISOString();
	const pendingIso = new Date(nowMs + 1).toISOString();
	const submitterUserId = options.submitterUserId ?? null;
	const actorReference = submitterUserId ? `user:${submitterUserId}` : 'anonymous';
	const challengeToken = generateToken(24);
	const challengeValue = `thepaste-verify=${challengeToken}`;
	const challengeHash = await sha256Hex(challengeValue);
	const recordName = `_thepaste-verify.${input.domain}`;

	const reference = await insertAppealWithRetry(db, (appealId, ref) => [
		db
			.prepare(
				`INSERT INTO appeals
				 (id, reference, appeal_type, status, category, subject, domain, explanation,
				  contact_email, submitter_user_id, scopes_json, created_at, updated_at)
				 VALUES (?, ?, 'domain_owner', 'PENDING_VERIFICATION', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			)
			.bind(
				appealId,
				ref,
				input.category,
				input.domain,
				input.domain,
				input.explanation,
				input.contactEmail,
				submitterUserId,
				JSON.stringify(input.scopes),
				nowIso,
				pendingIso,
			),
		...input.evidenceReferences.map((value) => {
			const kind = /^https?:\/\//i.test(value) ? 'reference_url' : 'reference_text';
			return db
				.prepare(
					`INSERT INTO appeal_evidence (id, appeal_id, kind, value, created_at)
					 VALUES (?, ?, ?, ?, ?)`,
				)
				.bind(crypto.randomUUID(), appealId, kind, value, nowIso);
		}),
		db
			.prepare(
				`INSERT INTO appeal_status_history
				 (id, appeal_id, from_status, to_status, actor_type, actor_user_id,
				  actor_reference, reason, created_at)
				 VALUES (?, ?, NULL, 'SUBMITTED', 'submitter', ?, ?, NULL, ?)`,
			)
			.bind(crypto.randomUUID(), appealId, submitterUserId, actorReference, nowIso),
		db
			.prepare(
				`INSERT INTO appeal_status_history
				 (id, appeal_id, from_status, to_status, actor_type, actor_user_id,
				  actor_reference, reason, created_at)
				 VALUES (?, ?, 'SUBMITTED', 'PENDING_VERIFICATION', 'system', NULL,
				  'system:domain_verification', 'awaiting_domain_verification', ?)`,
			)
			.bind(crypto.randomUUID(), appealId, pendingIso),
		db
			.prepare(
				`INSERT INTO appeal_domain_verifications
				 (id, appeal_id, domain, method, status, record_name, challenge_hash,
				  attempts, created_at, updated_at)
				 VALUES (?, ?, ?, 'dns_txt', 'pending', ?, ?, 0, ?, ?)`,
			)
			.bind(
				crypto.randomUUID(),
				appealId,
				input.domain,
				recordName,
				challengeHash,
				nowIso,
				nowIso,
			),
	]);

	return {
		reference,
		status: 'PENDING_VERIFICATION',
		createdAt: nowIso,
		verification: {
			method: 'dns_txt',
			recordName,
			recordValue: challengeValue,
		},
	};
}

async function findAppealByReference(
	db: D1Database,
	reference: string,
): Promise<AppealRow | null> {
	return db
		.prepare(
			`SELECT id, reference, appeal_type, status, category, subject, domain, explanation,
			        contact_email, submitter_user_id, scopes_json, created_at, updated_at
			 FROM appeals WHERE reference = ? LIMIT 1`,
		)
		.bind(reference)
		.first<AppealRow>();
}

async function requireAppealByReference(
	db: D1Database,
	reference: string,
): Promise<AppealRow> {
	const row = await findAppealByReference(db, reference);
	if (!row) throw new ApiProblem(404, API_ERROR_CODES.APPEAL_NOT_FOUND);
	return row;
}

async function loadPublicStatusData(
	db: D1Database,
	appeal: AppealRow,
): Promise<AppealStatusData> {
	const [historyRows, decisionRow, verificationRow] = await Promise.all([
		db
			.prepare(
				`SELECT to_status, created_at FROM appeal_status_history
				 WHERE appeal_id = ? ORDER BY created_at ASC, rowid ASC`,
			)
			.bind(appeal.id)
			.all<{ to_status: string; created_at: string }>(),
		db
			.prepare('SELECT * FROM appeal_decisions WHERE appeal_id = ? LIMIT 1')
			.bind(appeal.id)
			.first<DecisionRow>(),
		db
			.prepare(
				`SELECT status, record_name, verified_at FROM appeal_domain_verifications
				 WHERE appeal_id = ? LIMIT 1`,
			)
			.bind(appeal.id)
			.first<{
				status: 'pending' | 'verified' | 'failed';
				record_name: string;
				verified_at: string | null;
			}>(),
	]);

	const history = (historyRows.results ?? [])
		.filter((row) => isAppealStatus(row.to_status))
		.map((row) => ({ status: row.to_status as AppealStatusValue, createdAt: row.created_at }));

	return {
		reference: appeal.reference,
		appealType: appeal.appeal_type,
		status: appeal.status as AppealStatusValue,
		category: appeal.category,
		createdAt: appeal.created_at,
		updatedAt: appeal.updated_at,
		history,
		decision: decisionRow ? toReviewerDecision(decisionRow) : null,
		domainVerification: verificationRow
			? {
					status: verificationRow.status,
					recordName: verificationRow.record_name,
					verifiedAt: verificationRow.verified_at,
				}
			: null,
	};
}

type AppealStatusValue = AppealStatusData['status'];

export async function getPublicAppealStatus(
	db: D1Database,
	reference: string,
): Promise<AppealStatusData> {
	const appeal = await requireAppealByReference(db, reference);
	return loadPublicStatusData(db, appeal);
}

export async function getReviewerAppealData(
	db: D1Database,
	reference: string,
): Promise<AppealReviewerData> {
	const appeal = await requireAppealByReference(db, reference);
	const [publicData, evidenceRows, verificationRow, historyRows] = await Promise.all([
		loadPublicStatusData(db, appeal),
		db
			.prepare(
				`SELECT id, kind, value, created_at FROM appeal_evidence
				 WHERE appeal_id = ? ORDER BY created_at ASC, rowid ASC`,
			)
			.bind(appeal.id)
			.all<{
				id: string;
				kind: 'reference_url' | 'reference_text';
				value: string;
				created_at: string;
			}>(),
		db
			.prepare('SELECT * FROM appeal_domain_verifications WHERE appeal_id = ? LIMIT 1')
			.bind(appeal.id)
			.first<DomainVerificationRow>(),
		db
			.prepare(
				`SELECT from_status, to_status, actor_type, actor_user_id, actor_reference,
				        reason, created_at
				 FROM appeal_status_history
				 WHERE appeal_id = ? ORDER BY created_at ASC, rowid ASC`,
			)
			.bind(appeal.id)
			.all<HistoryRow>(),
	]);

	return {
		...publicData,
		subject: appeal.subject,
		domain: appeal.domain,
		explanation: appeal.explanation,
		contactEmail: appeal.contact_email,
		scopes: parseJsonArray<AppealScope>(appeal.scopes_json),
		evidence: (evidenceRows.results ?? []).map(
			(row): AppealEvidenceData => ({
				id: row.id,
				kind: row.kind,
				value: row.value,
				createdAt: row.created_at,
			}),
		),
		verification: verificationRow
			? {
					method: verificationRow.method,
					status: verificationRow.status,
					recordName: verificationRow.record_name,
					attempts: verificationRow.attempts,
					verifiedAt: verificationRow.verified_at,
					verificationNote: verificationRow.verification_note,
				}
			: null,
		historyDetails: (historyRows.results ?? [])
			.filter((row) => isAppealStatus(row.to_status))
			.map((row) => ({
				fromStatus:
					row.from_status && isAppealStatus(row.from_status) ? row.from_status : null,
				toStatus: row.to_status as AppealStatusValue,
				actorType: row.actor_type,
				actorReference: row.actor_reference,
				reason: row.reason,
				createdAt: row.created_at,
			})),
	};
}

function validateDecisionScopeIsolation(
	appealType: AppealType,
	appealScopes: AppealScope[],
	decision: NonNullable<ReviewerTransitionPayload['decision']>,
): void {
	const requested = new Set(appealScopes.map(scopeKey));
	const affected = new Set(decision.affectedScopes.map(scopeKey));
	const issues: Array<{ path: string; code: string }> = [];
	if (appealType === 'domain_owner') {
		for (const scope of decision.affectedScopes) {
			if (!requested.has(scopeKey(scope))) {
				issues.push({ path: 'decision.affectedScopes', code: VALIDATION_CODES.PATTERN });
			}
		}
	}
	for (const country of decision.countries) {
		if (!affected.has(`COUNTRY:${country}`) && !affected.has('GLOBAL:')) {
			issues.push({ path: 'decision.countries', code: VALIDATION_CODES.PATTERN });
		}
	}
	for (const policy of decision.policies) {
		if (!affected.has(`POLICY_GROUP:${policy}`) && !affected.has('GLOBAL:')) {
			issues.push({ path: 'decision.policies', code: VALIDATION_CODES.PATTERN });
		}
	}
	for (const change of decision.enforcementChanges) {
		if (!affected.has(scopeKey(change.scope))) {
			issues.push({
				path: 'decision.enforcementChanges',
				code: VALIDATION_CODES.PATTERN,
			});
		}
	}
	if (issues.length > 0) throw validationProblem(issues);
}

/**
 * Applies a reviewer workflow transition with audit history. Never changes any
 * threat/enforcement record and never performs outbound network requests.
 */
export async function applyReviewerTransition(
	db: D1Database,
	reference: string,
	reviewer: ReviewerIdentity,
	payload: ReviewerTransitionPayload,
	nowMs = Date.now(),
): Promise<AppealReviewerData> {
	const appeal = await requireAppealByReference(db, reference);
	if (appeal.submitter_user_id && appeal.submitter_user_id === reviewer.userId) {
		// Prevent self-approval / self-review of an appeal tied to the reviewer account.
		throw new ApiProblem(403, API_ERROR_CODES.FORBIDDEN);
	}

	const currentStatus = appeal.status;
	if (!isAppealStatus(currentStatus)) {
		throw new ApiProblem(409, API_ERROR_CODES.APPEAL_INVALID_TRANSITION);
	}
	const allowed = allowedAppealTransitions(appeal.appeal_type, currentStatus);
	if (!allowed.includes(payload.status)) {
		throw new ApiProblem(409, API_ERROR_CODES.APPEAL_INVALID_TRANSITION);
	}

	const verification = await db
		.prepare('SELECT * FROM appeal_domain_verifications WHERE appeal_id = ? LIMIT 1')
		.bind(appeal.id)
		.first<DomainVerificationRow>();

	if (
		appeal.appeal_type === 'domain_owner' &&
		payload.status === 'UNDER_REVIEW' &&
		verification?.status !== 'verified'
	) {
		throw new ApiProblem(409, API_ERROR_CODES.APPEAL_VERIFICATION_REQUIRED);
	}

	const isDecisionStatus = APPEAL_TERMINAL_DECISION_STATUSES.has(payload.status);
	if (isDecisionStatus && !payload.decision) {
		throw validationProblem([
			{ path: 'decision', code: VALIDATION_CODES.REQUIRED },
		]);
	}
	if (!isDecisionStatus && payload.decision) {
		throw validationProblem([
			{ path: 'decision', code: VALIDATION_CODES.PATTERN },
		]);
	}

	const nowIso = new Date(nowMs).toISOString();
	const appealScopes = parseJsonArray<AppealScope>(appeal.scopes_json);
	const statements: D1PreparedStatement[] = [];
	const nextUpdatedAt = nowIso;

	if (payload.decision) {
		if (payload.decision.decision !== payload.status) {
			throw validationProblem([
				{ path: 'decision.decision', code: VALIDATION_CODES.PATTERN },
			]);
		}
		validateDecisionScopeIsolation(appeal.appeal_type, appealScopes, payload.decision);
	}

	statements.push(
		db
			.prepare(
				`UPDATE appeals SET status = ?, updated_at = ?
				 WHERE id = ? AND status = ? AND updated_at = ?`,
			)
			.bind(payload.status, nextUpdatedAt, appeal.id, currentStatus, appeal.updated_at),
	);

	statements.push(
		db
			.prepare(
				`INSERT INTO appeal_status_history
				 (id, appeal_id, from_status, to_status, actor_type, actor_user_id,
				  actor_reference, reason, created_at)
				 SELECT ?, ?, ?, ?, 'reviewer', ?, ?, ?, ?
				 WHERE EXISTS (
					SELECT 1 FROM appeals
					WHERE id = ? AND status = ? AND updated_at = ?
				 )`,
			)
			.bind(
				crypto.randomUUID(),
				appeal.id,
				currentStatus,
				payload.status,
				reviewer.userId,
				reviewer.reference,
				payload.reason,
				nowIso,
				appeal.id,
				payload.status,
				nextUpdatedAt,
			),
	);

	if (payload.decision) {
		statements.push(
			db
				.prepare(
					`INSERT INTO appeal_decisions
					 (id, appeal_id, reviewer_user_id, reviewer_reference, decision, reason,
					  affected_scopes_json, countries_json, policies_json,
					  enforcement_changes_json, created_at)
					 SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
					 WHERE EXISTS (
						SELECT 1 FROM appeals
						WHERE id = ? AND status = ? AND updated_at = ?
					 )`,
				)
				.bind(
					crypto.randomUUID(),
					appeal.id,
					reviewer.userId,
					reviewer.reference,
					payload.decision.decision,
					payload.decision.reason,
					JSON.stringify(payload.decision.affectedScopes),
					JSON.stringify(payload.decision.countries),
					JSON.stringify(payload.decision.policies),
					JSON.stringify(payload.decision.enforcementChanges),
					nowIso,
					appeal.id,
					payload.status,
					nextUpdatedAt,
				),
		);
	}

	const results = await db.batch(statements);
	if ((results[0]?.meta.changes ?? 0) !== 1) {
		throw new ApiProblem(409, API_ERROR_CODES.APPEAL_CONFLICT);
	}

	return getReviewerAppealData(db, reference);
}

/** Manual domain verification by an authorized reviewer (documented fallback). */
export async function manuallyVerifyDomain(
	db: D1Database,
	reference: string,
	reviewer: ReviewerIdentity,
	reason: string,
	nowMs = Date.now(),
): Promise<AppealReviewerData> {
	const appeal = await requireAppealByReference(db, reference);
	if (appeal.submitter_user_id && appeal.submitter_user_id === reviewer.userId) {
		throw new ApiProblem(403, API_ERROR_CODES.FORBIDDEN);
	}
	if (appeal.appeal_type !== 'domain_owner') {
		throw new ApiProblem(409, API_ERROR_CODES.APPEAL_CONFLICT);
	}
	const verification = await db
		.prepare('SELECT * FROM appeal_domain_verifications WHERE appeal_id = ? LIMIT 1')
		.bind(appeal.id)
		.first<DomainVerificationRow>();
	if (!verification) throw new ApiProblem(409, API_ERROR_CODES.APPEAL_CONFLICT);
	if (verification.status === 'verified') return getReviewerAppealData(db, reference);
	if (appeal.status !== 'PENDING_VERIFICATION') {
		throw new ApiProblem(409, API_ERROR_CODES.APPEAL_INVALID_TRANSITION);
	}

	const nowIso = new Date(nowMs).toISOString();
	const results = await db.batch([
		db
			.prepare(
				`UPDATE appeal_domain_verifications
				 SET method = 'manual', status = 'verified', verified_at = ?,
				     verified_by_user_id = ?, verification_note = ?, updated_at = ?
				 WHERE id = ? AND status = 'pending'`,
			)
			.bind(nowIso, reviewer.userId, reason, nowIso, verification.id),
		db
			.prepare(
				`UPDATE appeals SET status = 'UNDER_REVIEW', updated_at = ?
				 WHERE id = ? AND status = 'PENDING_VERIFICATION' AND updated_at = ?`,
			)
			.bind(nowIso, appeal.id, appeal.updated_at),
		db
			.prepare(
				`INSERT INTO appeal_status_history
				 (id, appeal_id, from_status, to_status, actor_type, actor_user_id,
				  actor_reference, reason, created_at)
				 SELECT ?, ?, 'PENDING_VERIFICATION', 'UNDER_REVIEW', 'reviewer', ?, ?, ?, ?
				 WHERE EXISTS (
					SELECT 1 FROM appeals WHERE id = ? AND status = 'UNDER_REVIEW' AND updated_at = ?
				 )`,
			)
			.bind(
				crypto.randomUUID(),
				appeal.id,
				reviewer.userId,
				reviewer.reference,
				reason,
				nowIso,
				appeal.id,
				nowIso,
			),
	]);
	if ((results[0]?.meta.changes ?? 0) !== 1 || (results[1]?.meta.changes ?? 0) !== 1) {
		throw new ApiProblem(409, API_ERROR_CODES.APPEAL_CONFLICT);
	}
	return getReviewerAppealData(db, reference);
}

export type DnsTxtResolver = (recordName: string) => Promise<string[]>;

/**
 * Resolves DNS TXT records for domain-owner verification via Cloudflare's
 * public DNS-over-HTTPS endpoint. Never contacts evidence URLs or Google.
 */
export async function resolveDnsTxtRecords(recordName: string): Promise<string[]> {
	const url = new URL('https://cloudflare-dns.com/dns-query');
	url.searchParams.set('name', recordName);
	url.searchParams.set('type', 'TXT');
	const response = await fetch(url.toString(), {
		headers: { Accept: 'application/dns-json' },
	});
	if (!response.ok) throw new Error(`DNS lookup failed with status ${response.status}`);
	const payload = (await response.json()) as {
		Answer?: Array<{ data?: unknown }>;
	};
	return (payload.Answer ?? [])
		.map((entry) => (typeof entry.data === 'string' ? entry.data.trim().replace(/^"|"$/g, '') : ''))
		.filter((value) => value.length > 0);
}

export interface VerifyDomainResult {
	matched: boolean;
	result: AppealVerificationResult;
}

export async function verifyDomainChallenge(
	db: D1Database,
	reference: string,
	options: { resolver?: DnsTxtResolver; nowMs?: number } = {},
): Promise<VerifyDomainResult> {
	const appeal = await requireAppealByReference(db, reference);
	if (appeal.appeal_type !== 'domain_owner') {
		throw new ApiProblem(409, API_ERROR_CODES.APPEAL_CONFLICT);
	}
	const verification = await db
		.prepare('SELECT * FROM appeal_domain_verifications WHERE appeal_id = ? LIMIT 1')
		.bind(appeal.id)
		.first<DomainVerificationRow>();
	if (!verification) throw new ApiProblem(409, API_ERROR_CODES.APPEAL_CONFLICT);

	if (verification.status === 'verified') {
		return {
			matched: true,
			result: {
				reference,
				status: appeal.status as AppealStatusValue,
				verificationStatus: 'verified',
				verifiedAt: verification.verified_at,
			},
		};
	}
	if (appeal.status !== 'PENDING_VERIFICATION') {
		throw new ApiProblem(409, API_ERROR_CODES.APPEAL_INVALID_TRANSITION);
	}

	const nowMs = options.nowMs ?? Date.now();
	const nowIso = new Date(nowMs).toISOString();
	const resolver = options.resolver ?? resolveDnsTxtRecords;
	let txtValues: string[] = [];
	try {
		txtValues = await resolver(verification.record_name);
	} catch {
		txtValues = [];
	}

	let matched = false;
	for (const raw of txtValues) {
		const candidates = [raw.trim(), raw.trim().replace(/^"|"$/g, '')];
		for (const candidate of candidates) {
			if ((await sha256Hex(candidate)) === verification.challenge_hash) {
				matched = true;
				break;
			}
		}
		if (matched) break;
	}

	if (!matched) {
		await db
			.prepare(
				`UPDATE appeal_domain_verifications
				 SET attempts = attempts + 1, updated_at = ?
				 WHERE id = ? AND status = 'pending'`,
			)
			.bind(nowIso, verification.id)
			.run();
		return {
			matched: false,
			result: {
				reference,
				status: appeal.status as AppealStatusValue,
				verificationStatus: 'pending',
				verifiedAt: null,
			},
		};
	}

	const results = await db.batch([
		db
			.prepare(
				`UPDATE appeal_domain_verifications
				 SET status = 'verified', verified_at = ?, attempts = attempts + 1, updated_at = ?
				 WHERE id = ? AND status = 'pending'`,
			)
			.bind(nowIso, nowIso, verification.id),
		db
			.prepare(
				`UPDATE appeals SET status = 'UNDER_REVIEW', updated_at = ?
				 WHERE id = ? AND status = 'PENDING_VERIFICATION' AND updated_at = ?`,
			)
			.bind(nowIso, appeal.id, appeal.updated_at),
		db
			.prepare(
				`INSERT INTO appeal_status_history
				 (id, appeal_id, from_status, to_status, actor_type, actor_user_id,
				  actor_reference, reason, created_at)
				 SELECT ?, ?, 'PENDING_VERIFICATION', 'UNDER_REVIEW', 'system', NULL,
				        'system:dns_txt', 'dns_txt_verified', ?
				 WHERE EXISTS (
					SELECT 1 FROM appeals WHERE id = ? AND status = 'UNDER_REVIEW' AND updated_at = ?
				 )`,
			)
			.bind(crypto.randomUUID(), appeal.id, nowIso, appeal.id, nowIso),
	]);
	if ((results[0]?.meta.changes ?? 0) !== 1 || (results[1]?.meta.changes ?? 0) !== 1) {
		throw new ApiProblem(409, API_ERROR_CODES.APPEAL_CONFLICT);
	}
	return {
		matched: true,
		result: {
			reference,
			status: 'UNDER_REVIEW',
			verificationStatus: 'verified',
			verifiedAt: nowIso,
		},
	};
}

export async function withdrawAppealByReference(
	db: D1Database,
	reference: string,
	nowMs = Date.now(),
): Promise<AppealStatusData> {
	const appeal = await requireAppealByReference(db, reference);
	if (appeal.status === 'WITHDRAWN') {
		return loadPublicStatusData(db, appeal);
	}
	if (
		!isAppealStatus(appeal.status) ||
		!APPEAL_WITHDRAWABLE_STATUSES.has(appeal.status)
	) {
		throw new ApiProblem(409, API_ERROR_CODES.APPEAL_INVALID_TRANSITION);
	}
	const nowIso = new Date(nowMs).toISOString();
	const results = await db.batch([
		db
			.prepare(
				`UPDATE appeals SET status = 'WITHDRAWN', updated_at = ?
				 WHERE id = ? AND status = ? AND updated_at = ?`,
			)
			.bind(nowIso, appeal.id, appeal.status, appeal.updated_at),
		db
			.prepare(
				`INSERT INTO appeal_status_history
				 (id, appeal_id, from_status, to_status, actor_type, actor_user_id,
				  actor_reference, reason, created_at)
				 SELECT ?, ?, ?, 'WITHDRAWN', 'submitter', NULL, 'submitter:capability',
				        'withdrawn_by_submitter', ?
				 WHERE EXISTS (
					SELECT 1 FROM appeals WHERE id = ? AND status = 'WITHDRAWN' AND updated_at = ?
				 )`,
			)
			.bind(crypto.randomUUID(), appeal.id, appeal.status, nowIso, appeal.id, nowIso),
	]);
	if ((results[0]?.meta.changes ?? 0) !== 1) {
		throw new ApiProblem(409, API_ERROR_CODES.APPEAL_CONFLICT);
	}
	const updated = await requireAppealByReference(db, reference);
	return loadPublicStatusData(db, updated);
}
