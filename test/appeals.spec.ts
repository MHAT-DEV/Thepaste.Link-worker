import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { API_ERROR_CODES } from '../src/shared/api';
import { AUTH_COOKIE_NAMES } from '../src/shared/auth';
import {
	applyReviewerTransition,
	createDomainOwnerAppeal,
	verifyDomainChallenge,
} from '../worker/appeals/service';
import {
	authFetch,
	bootstrapCsrf,
	createJar,
	DEFAULT_TEST_IP,
	getSetCookies,
	registerForTest,
	type AuthFetchResult,
} from './helpers/auth';
import { resetAuthData } from './helpers/auth';
import { expectFailure, expectSuccess, resetLinkData } from './helpers/links';

async function createMemberJar(
	username: string,
	password = 'correct horse battery',
	ip = DEFAULT_TEST_IP,
): Promise<{ jar: Map<string, string>; userId: string }> {
	const jar = createJar();
	await bootstrapCsrf(jar, ip);
	const result = await registerForTest(jar, {
		username,
		email: `${username}@example.com`,
		password,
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
	if (!userId) throw new Error('missing user row');
	return { jar, userId };
}

async function createReviewerJar(
	username: string,
	ip = DEFAULT_TEST_IP,
): Promise<{ jar: Map<string, string>; userId: string }> {
	const member = await createMemberJar(username, 'correct horse battery', ip);
	await env.DB.prepare(
		`INSERT INTO user_roles (user_id, role, created_at) VALUES (?, 'reviewer', ?)`,
	)
		.bind(member.userId, new Date().toISOString())
		.run();
	return member;
}

async function anonymousJar(ip = DEFAULT_TEST_IP): Promise<Map<string, string>> {
	const jar = createJar();
	await bootstrapCsrf(jar, ip);
	return jar;
}

function expectAppealFailure(
	result: AuthFetchResult,
	status: number,
	code: string,
): void {
	expectFailure(result, status, code as never);
}

describe('appeals and dispute resolution', () => {
	beforeEach(async () => {
		await resetAuthData();
		await env.DB.batch([
			env.DB.prepare('DELETE FROM short_links'),
			env.DB.prepare('DELETE FROM pastes'),
			env.DB.prepare('DELETE FROM daily_link_quotas'),
		]);
	});

	it('accepts anonymous service-user appeals, generates an unguessable reference, and keeps private data private', async () => {
		const jar = await anonymousJar();
		const explanation = 'This warning looks like a false positive for our internal tool.';
		const result = await authFetch('/api/appeals/user', {
			method: 'POST',
			jar,
			body: {
				category: 'false_positive',
				subject: 'https://example.com/tool',
				explanation,
				contactEmail: 'reporter@example.com',
				evidenceReferences: ['https://example.com/evidence', 'screenshot note in ticket 42'],
			},
		});
		const data = expectSuccess<{ reference: string; status: string; createdAt: string }>(result);
		expect(result.response.status).toBe(201);
		expect(data.reference.length).toBeGreaterThanOrEqual(20);
		expect(data.status).toBe('SUBMITTED');

		const appealRow = await env.DB.prepare(
			'SELECT appeal_type, status, category, submitter_user_id FROM appeals WHERE reference = ?',
		)
			.bind(data.reference)
			.first<{
				appeal_type: string;
				status: string;
				category: string;
				submitter_user_id: string | null;
			}>();
		expect(appealRow).toEqual({
			appeal_type: 'service_user',
			status: 'SUBMITTED',
			category: 'FALSE_POSITIVE',
			submitter_user_id: null,
		});

		const history = await env.DB.prepare(
			'SELECT from_status, to_status, actor_type, actor_reference FROM appeal_status_history WHERE appeal_id = (SELECT id FROM appeals WHERE reference = ?)',
		)
			.bind(data.reference)
			.all<{
				from_status: string | null;
				to_status: string;
				actor_type: string;
				actor_reference: string;
			}>();
		expect(history.results).toEqual([
			{
				from_status: null,
				to_status: 'SUBMITTED',
				actor_type: 'submitter',
				actor_reference: 'anonymous',
			},
		]);

		const evidence = await env.DB.prepare(
			'SELECT kind, value FROM appeal_evidence WHERE appeal_id = (SELECT id FROM appeals WHERE reference = ?)',
		)
			.bind(data.reference)
			.all<{ kind: string; value: string }>();
		expect(evidence.results).toHaveLength(2);

		const status = await authFetch('/api/appeals/status', {
			method: 'POST',
			body: { reference: data.reference },
			csrf: null,
		});
		const statusData = expectSuccess<Record<string, unknown>>(status);
		expect(statusData.status).toBe('SUBMITTED');
		expect(statusData.appealType).toBe('service_user');
		expect(statusData.decision).toBeNull();
		expect(status.text).not.toContain(explanation);
		expect(status.text).not.toContain('reporter@example.com');
		expect(status.text).not.toContain('screenshot note');
		expect(status.text).not.toContain('actor_reference');
		expect(status.text).not.toContain('submitter_user_id');

		const withdrawn = await authFetch('/api/appeals/withdraw', {
			method: 'POST',
			jar,
			body: { reference: data.reference },
		});
		const withdrawnData = expectSuccess<{ status: string; history: Array<{ status: string }> }>(
			withdrawn,
		);
		expect(withdrawnData.status).toBe('WITHDRAWN');
		expect(withdrawnData.history.map((entry) => entry.status)).toEqual([
			'SUBMITTED',
			'WITHDRAWN',
		]);
		const withdrawnAgain = await authFetch('/api/appeals/withdraw', {
			method: 'POST',
			jar,
			body: { reference: data.reference },
		});
		expect(withdrawnAgain.response.status).toBe(200);
	});

	it('requires CSRF on submissions and rate limits repeated appeals and status lookups', async () => {
		const noCsrfJar = createJar();
		const noCsrf = await authFetch('/api/appeals/user', {
			method: 'POST',
			jar: noCsrfJar,
			csrf: null,
			body: { category: 'FALSE_POSITIVE', explanation: 'test' },
		});
		expectAppealFailure(noCsrf, 403, API_ERROR_CODES.CSRF_INVALID);

		const ip = '203.0.113.120';
		const jar = await anonymousJar(ip);
		let lastStatus = 0;
		let lastCode = '';
		for (let attempt = 0; attempt < 11; attempt += 1) {
			const result = await authFetch('/api/appeals/user', {
				method: 'POST',
				jar,
				ip,
				body: { category: 'FALSE_POSITIVE', explanation: `attempt ${attempt}` },
			});
			lastStatus = result.response.status;
			lastCode = result.payload?.ok === false ? result.payload.error.code : '';
		}
		expect(lastStatus).toBe(429);
		expect(lastCode).toBe(API_ERROR_CODES.RATE_LIMITED);

		const lookupIp = '203.0.113.121';
		const lookupJar = await anonymousJar(lookupIp);
		let lastLookupStatus = 0;
		for (let attempt = 0; attempt < 31; attempt += 1) {
			const result = await authFetch('/api/appeals/status', {
				method: 'POST',
				jar: lookupJar,
				ip: lookupIp,
				body: { reference: `unknown_reference_${String(attempt).padStart(4, '0')}` },
			});
			lastLookupStatus = result.response.status;
		}
		expect(lastLookupStatus).toBe(429);
	});

	it('supports domain owner appeals with DNS TXT proof, workflow history, and no automatic threat or Google changes', async () => {
		const jar = await anonymousJar();
		const result = await authFetch('/api/appeals/domain-owner', {
			method: 'POST',
			jar,
			body: {
				domain: 'Example.COM.',
				contactEmail: 'owner@example.com',
				scopes: [
					{ type: 'GLOBAL' },
					{ type: 'COUNTRY', value: 'us' },
					{ type: 'POLICY_GROUP', value: 'policy_a' },
					{ type: 'RESOURCE_ENFORCEMENT', value: 'resource-1' },
				],
				explanation: 'Our domain is wrongly classified.',
				evidenceReferences: ['https://example.com/reference'],
			},
		});
		const submitted = expectSuccess<{
			reference: string;
			status: string;
			verification: { recordName: string; recordValue: string; method: string };
		}>(result);
		expect(result.response.status).toBe(201);
		expect(submitted.status).toBe('PENDING_VERIFICATION');
		expect(submitted.verification.recordName).toBe('_thepaste-verify.example.com');
		expect(submitted.verification.recordValue).toMatch(/^thepaste-verify=/);

		const row = await env.DB.prepare(
			'SELECT id, domain, scopes_json FROM appeals WHERE reference = ?',
		)
			.bind(submitted.reference)
			.first<{ id: string; domain: string; scopes_json: string }>();
		expect(row?.domain).toBe('example.com');
		expect(JSON.parse(row?.scopes_json ?? '[]')).toEqual([
			{ type: 'GLOBAL' },
			{ type: 'COUNTRY', value: 'US' },
			{ type: 'POLICY_GROUP', value: 'policy_a' },
			{ type: 'RESOURCE_ENFORCEMENT', value: 'resource-1' },
		]);
		const verification = await env.DB.prepare(
			'SELECT method, status, challenge_hash, attempts FROM appeal_domain_verifications WHERE appeal_id = ?',
		)
			.bind(row?.id)
			.first<{ method: string; status: string; challenge_hash: string; attempts: number }>();
		expect(verification?.method).toBe('dns_txt');
		expect(verification?.status).toBe('pending');
		expect(verification?.challenge_hash).toHaveLength(64);
		expect(verification?.challenge_hash).not.toContain('thepaste-verify');

		// Contact email alone cannot verify; incorrect DNS TXT keeps status unchanged.
		const failed = await verifyDomainChallenge(env.DB, submitted.reference, {
			resolver: async () => ['"wrong-value"'],
		});
		expect(failed.matched).toBe(false);
		expect(failed.result.status).toBe('PENDING_VERIFICATION');
		expect(failed.result.verificationStatus).toBe('pending');

		const originalFetch = globalThis.fetch;
		let outboundCalls = 0;
		globalThis.fetch = (async (...args: Parameters<typeof fetch>) => {
			outboundCalls += 1;
			return originalFetch(...args);
		}) as typeof fetch;
		try {
			const verified = await verifyDomainChallenge(env.DB, submitted.reference, {
				resolver: async (recordName) =>
					recordName === submitted.verification.recordName
						? [submitted.verification.recordValue]
						: [],
			});
			expect(verified.matched).toBe(true);
			expect(verified.result.status).toBe('UNDER_REVIEW');
			expect(verified.result.verificationStatus).toBe('verified');
			expect(outboundCalls).toBe(0);
		} finally {
			globalThis.fetch = originalFetch;
		}

		const updated = await env.DB.prepare(
			'SELECT status FROM appeals WHERE reference = ?',
		)
			.bind(submitted.reference)
			.first<{ status: string }>();
		expect(updated?.status).toBe('UNDER_REVIEW');
		const history = await env.DB.prepare(
			`SELECT from_status, to_status, actor_type, actor_reference, reason
			 FROM appeal_status_history
			 WHERE appeal_id = ? ORDER BY created_at ASC, rowid ASC`,
		)
			.bind(row?.id)
			.all<{
				from_status: string | null;
				to_status: string;
				actor_type: string;
				actor_reference: string;
				reason: string | null;
			}>();
		expect(history.results?.map((entry) => entry.to_status)).toEqual([
			'SUBMITTED',
			'PENDING_VERIFICATION',
			'UNDER_REVIEW',
		]);
		expect(history.results?.[2]).toMatchObject({
			actor_type: 'system',
			actor_reference: 'system:dns_txt',
			reason: 'dns_txt_verified',
		});

		// Status lookup never returns private evidence or challenge hash.
		const status = await authFetch('/api/appeals/status', {
			method: 'POST',
			body: { reference: submitted.reference },
			csrf: null,
		});
		expect(status.text).not.toContain('owner@example.com');
		expect(status.text).not.toContain('wrongly classified');
		expect(status.text).not.toContain('challenge_hash');
		expect(status.text).not.toContain('https://example.com/reference');
	});

	it('requires reviewer authorization, prevents self-review, and records decisions with explicit scopes', async () => {
		const { jar: submitterJar, userId: submitterId } = await createMemberJar('appeal_member');
		const submitted = await authFetch('/api/appeals/user', {
			method: 'POST',
			jar: submitterJar,
			body: {
				category: 'OUTDATED_THREAT',
				subject: 'example.com',
				explanation: 'The threat information is outdated.',
				evidenceReferences: ['https://example.com/evidence'],
			},
		});
		const { reference } = expectSuccess<{ reference: string }>(submitted);

		const anonymous = await anonymousJar();
		const unauth = await authFetch(`/api/appeals/reviewer/${reference}`, { jar: anonymous });
		expectFailure(unauth, 401, API_ERROR_CODES.UNAUTHENTICATED);

		const memberGet = await authFetch(`/api/appeals/reviewer/${reference}`, {
			jar: submitterJar,
		});
		expectFailure(memberGet, 403, API_ERROR_CODES.FORBIDDEN);

		const { jar: reviewerJar, userId: reviewerId } = await createReviewerJar('appeal_reviewer');
		const detail = await authFetch(`/api/appeals/reviewer/${reference}`, { jar: reviewerJar });
		const reviewerData = expectSuccess<{
			explanation: string;
			contactEmail: string | null;
			evidence: Array<{ value: string }>;
			scopes: unknown[];
			historyDetails: Array<{ toStatus: string }>;
		}>(detail);
		expect(reviewerData.explanation).toContain('outdated');
		expect(reviewerData.evidence[0]?.value).toBe('https://example.com/evidence');
		expect(reviewerData.historyDetails[0]?.toStatus).toBe('SUBMITTED');

		// Invalid transition from SUBMITTED directly to ACCEPTED is rejected.
		const invalid = await authFetch(`/api/appeals/reviewer/${reference}/transition`, {
			method: 'POST',
			jar: reviewerJar,
			body: { status: 'ACCEPTED', reason: 'skip' },
		});
		expectAppealFailure(invalid, 409, API_ERROR_CODES.APPEAL_INVALID_TRANSITION);

		const needInfo = await authFetch(`/api/appeals/reviewer/${reference}/transition`, {
			method: 'POST',
			jar: reviewerJar,
			body: { status: 'NEED_MORE_INFO', reason: 'Please add context.' },
		});
		expect(needInfo.response.status).toBe(200);
		const underReview = await authFetch(`/api/appeals/reviewer/${reference}/transition`, {
			method: 'POST',
			jar: reviewerJar,
			body: { status: 'UNDER_REVIEW', reason: 'Context received.' },
		});
		expect(underReview.response.status).toBe(200);

		// Decision status requires an explicit decision object.
		const missingDecision = await authFetch(`/api/appeals/reviewer/${reference}/transition`, {
			method: 'POST',
			jar: reviewerJar,
			body: { status: 'ACCEPTED', reason: 'ok' },
		});
		expectAppealFailure(missingDecision, 422, API_ERROR_CODES.VALIDATION_FAILED);

		// Decision must cover listed countries/policies with explicit scopes.
		const uncovered = await authFetch(`/api/appeals/reviewer/${reference}/transition`, {
			method: 'POST',
			jar: reviewerJar,
			body: {
				status: 'ACCEPTED',
				reason: 'accepted',
				decision: {
					decision: 'ACCEPTED',
					reason: 'accepted',
					affectedScopes: [{ type: 'COUNTRY', value: 'US' }],
					countries: ['CA'],
					policies: [],
					enforcementChanges: [
						{
							classification: 'BLOCK',
							action: 'KEEP',
							scope: { type: 'COUNTRY', value: 'US' },
							reason: 'keep',
						},
					],
				},
			},
		});
		expectAppealFailure(uncovered, 422, API_ERROR_CODES.VALIDATION_FAILED);

		const accepted = await authFetch(`/api/appeals/reviewer/${reference}/transition`, {
			method: 'POST',
			jar: reviewerJar,
			body: {
				status: 'ACCEPTED',
				reason: 'Decision recorded.',
				decision: {
					decision: 'ACCEPTED',
					reason: 'False warning removed from this scope only.',
					affectedScopes: [{ type: 'COUNTRY', value: 'US' }],
					countries: ['US'],
					policies: [],
					enforcementChanges: [
						{
							classification: 'HIGH_RISK',
							action: 'KEEP',
							scope: { type: 'COUNTRY', value: 'US' },
							reason: 'Unrelated classification preserved.',
						},
					],
				},
			},
		});
		expect(accepted.response.status).toBe(200);
		const decisionRow = await env.DB.prepare(
			'SELECT reviewer_user_id, reviewer_reference, decision, countries_json, policies_json, affected_scopes_json, enforcement_changes_json FROM appeal_decisions WHERE appeal_id = (SELECT id FROM appeals WHERE reference = ?)',
		)
			.bind(reference)
			.first<{
				reviewer_user_id: string;
				reviewer_reference: string;
				decision: string;
				countries_json: string;
				policies_json: string;
				affected_scopes_json: string;
				enforcement_changes_json: string;
			}>();
		expect(decisionRow?.reviewer_user_id).toBe(reviewerId);
		expect(decisionRow?.reviewer_reference).toBe(`reviewer:${reviewerId}`);
		expect(decisionRow?.decision).toBe('ACCEPTED');
		expect(JSON.parse(decisionRow?.countries_json ?? '[]')).toEqual(['US']);
		expect(JSON.parse(decisionRow?.policies_json ?? '[]')).toEqual([]);
		expect(JSON.parse(decisionRow?.affected_scopes_json ?? '[]')).toEqual([
			{ type: 'COUNTRY', value: 'US' },
		]);

		const reviewHistory = await env.DB.prepare(
			"SELECT actor_type, actor_user_id, actor_reference, reason FROM appeal_status_history WHERE appeal_id = (SELECT id FROM appeals WHERE reference = ?) AND to_status = 'ACCEPTED'",
		)
			.bind(reference)
			.first<{
				actor_type: string;
				actor_user_id: string;
				actor_reference: string;
				reason: string;
			}>();
		expect(reviewHistory).toEqual({
			actor_type: 'reviewer',
			actor_user_id: reviewerId,
			actor_reference: `reviewer:${reviewerId}`,
			reason: 'Decision recorded.',
		});

		const publicStatus = await authFetch('/api/appeals/status', {
			method: 'POST',
			body: { reference },
			csrf: null,
		});
		expect(publicStatus.text).not.toContain(reviewerId);
		expect(publicStatus.text).not.toContain('actor_reference');
		const publicData = expectSuccess<{
			status: string;
			decision: { decision: string; countries: string[]; reason: string };
		}>(publicStatus);
		expect(publicData.decision.decision).toBe('ACCEPTED');
		expect(publicData.decision.countries).toEqual(['US']);
		expect(publicData.decision.reason).toContain('False warning');

		// Self-approval is blocked even for a reviewer who submitted the appeal.
		const selfAppeal = await authFetch('/api/appeals/user', {
			method: 'POST',
			jar: reviewerJar,
			body: { category: 'ENFORCEMENT_DISPUTE', explanation: 'My own appeal.' },
		});
		const selfReference = expectSuccess<{ reference: string }>(selfAppeal).reference;
		const selfTransition = await authFetch(
			`/api/appeals/reviewer/${selfReference}/transition`,
			{
				method: 'POST',
				jar: reviewerJar,
				body: { status: 'UNDER_REVIEW', reason: 'self' },
			},
		);
		expectFailure(selfTransition, 403, API_ERROR_CODES.FORBIDDEN);
		expect(submitterId).not.toBe(reviewerId);
	});

	it('requires verified domain ownership before review and enforces scope isolation', async () => {
		const jar = await anonymousJar();
		const submitted = await authFetch('/api/appeals/domain-owner', {
			method: 'POST',
			jar,
			body: {
				domain: 'scoped.example',
				scopes: [
					{ type: 'COUNTRY', value: 'US' },
					{ type: 'POLICY_GROUP', value: 'policy_one' },
				],
				explanation: 'Only these scopes are disputed.',
			},
		});
		const data = expectSuccess<{ reference: string; verification: { recordName: string; recordValue: string } }>(submitted);
		const { jar: reviewerJar, userId: reviewerId } = await createReviewerJar('domain_reviewer');

		const premature = await authFetch(
			`/api/appeals/reviewer/${data.reference}/transition`,
			{
				method: 'POST',
				jar: reviewerJar,
				body: { status: 'UNDER_REVIEW', reason: 'try review' },
			},
		);
		expectAppealFailure(premature, 409, API_ERROR_CODES.APPEAL_VERIFICATION_REQUIRED);

		const manualVerify = await authFetch(
			`/api/appeals/reviewer/${data.reference}/verify-domain`,
			{
				method: 'POST',
				jar: reviewerJar,
				body: { reason: 'Verified via domain registrar documentation.' },
			},
		);
		expect(manualVerify.response.status).toBe(200);
		const verifyRow = await env.DB.prepare(
			`SELECT method, status, verified_by_user_id FROM appeal_domain_verifications
			 WHERE appeal_id = (SELECT id FROM appeals WHERE reference = ?)`,
		)
			.bind(data.reference)
			.first<{ method: string; status: string; verified_by_user_id: string }>();
		expect(verifyRow).toEqual({
			method: 'manual',
			status: 'verified',
			verified_by_user_id: reviewerId,
		});

		const outOfScope = await authFetch(
			`/api/appeals/reviewer/${data.reference}/transition`,
			{
				method: 'POST',
				jar: reviewerJar,
				body: {
					status: 'PARTIALLY_ACCEPTED',
					reason: 'partial',
					decision: {
						decision: 'PARTIALLY_ACCEPTED',
						reason: 'partial',
						affectedScopes: [{ type: 'COUNTRY', value: 'CA' }],
						countries: ['CA'],
						policies: [],
						enforcementChanges: [
							{
								classification: 'POLICY_BLOCK',
								action: 'KEEP',
								scope: { type: 'COUNTRY', value: 'CA' },
								reason: 'keep',
							},
						],
					},
				},
			},
		);
		expectAppealFailure(outOfScope, 422, API_ERROR_CODES.VALIDATION_FAILED);

		const inScope = await authFetch(
			`/api/appeals/reviewer/${data.reference}/transition`,
			{
				method: 'POST',
				jar: reviewerJar,
				body: {
					status: 'PARTIALLY_ACCEPTED',
					reason: 'partial',
					decision: {
						decision: 'PARTIALLY_ACCEPTED',
						reason: 'Only country scope accepted.',
						affectedScopes: [{ type: 'COUNTRY', value: 'US' }],
						countries: ['US'],
						policies: [],
						enforcementChanges: [
							{
								classification: 'BLOCK',
								action: 'REMOVE',
								scope: { type: 'COUNTRY', value: 'US' },
								reason: 'country-only removal recorded',
							},
						],
					},
				},
			},
		);
		expect(inScope.response.status).toBe(200);
		const stored = await env.DB.prepare(
			'SELECT affected_scopes_json, countries_json FROM appeal_decisions WHERE appeal_id = (SELECT id FROM appeals WHERE reference = ?)',
		)
			.bind(data.reference)
			.first<{ affected_scopes_json: string; countries_json: string }>();
		expect(JSON.parse(stored?.affected_scopes_json ?? '[]')).toEqual([
			{ type: 'COUNTRY', value: 'US' },
		]);
		expect(JSON.parse(stored?.countries_json ?? '[]')).toEqual(['US']);
	});

	it('prevents reviewers from rating their own domain appeal', async () => {
		const reviewer = await createReviewerJar('self_domain_reviewer');
		const submitted = await authFetch('/api/appeals/domain-owner', {
			method: 'POST',
			jar: reviewer.jar,
			body: {
				domain: 'self.example',
				scopes: [{ type: 'GLOBAL' }],
				explanation: 'Self domain appeal',
			},
		});
		const { reference } = expectSuccess<{ reference: string }>(submitted);
		const verify = await authFetch(`/api/appeals/reviewer/${reference}/verify-domain`, {
			method: 'POST',
			jar: reviewer.jar,
			body: { reason: 'self verify' },
		});
		expectFailure(verify, 403, API_ERROR_CODES.FORBIDDEN);
		const transition = await authFetch(`/api/appeals/reviewer/${reference}/transition`, {
			method: 'POST',
			jar: reviewer.jar,
			body: { status: 'WITHDRAWN', reason: 'self' },
		});
		expectFailure(transition, 403, API_ERROR_CODES.FORBIDDEN);
	});

	it('does not call outbound network during submission or reviewer transitions', async () => {
		const originalFetch = globalThis.fetch;
		let calls = 0;
		globalThis.fetch = (async (...args: Parameters<typeof fetch>) => {
			calls += 1;
			return originalFetch(...args);
		}) as typeof fetch;
		try {
			const reference = await createDomainOwnerAppeal(
				env.DB,
				{
					category: 'DOMAIN_ENFORCEMENT',
					domain: 'no-fetch.example',
					scopes: [{ type: 'GLOBAL' }],
					explanation: 'no network',
					contactEmail: null,
					evidenceReferences: ['https://example.com/never-fetched'],
				},
				{ nowMs: Date.now() },
			);
			expect(reference.reference.length).toBeGreaterThanOrEqual(20);
			expect(calls).toBe(0);
			const reviewer = await createReviewerJar('no_fetch_reviewer');
			const detail = await env.DB.prepare(
				'SELECT id, status FROM appeals WHERE reference = ?',
			)
				.bind(reference.reference)
				.first<{ id: string; status: string }>();
			expect(detail?.status).toBe('PENDING_VERIFICATION');
			const updated = await applyReviewerTransition(
				env.DB,
				reference.reference,
				{
					userId: reviewer.userId,
					username: 'no_fetch_reviewer',
					role: 'reviewer',
					reference: `reviewer:${reviewer.userId}`,
				},
				{ status: 'WITHDRAWN', reason: 'no network transition' },
			);
			expect(updated.status).toBe('WITHDRAWN');
			expect(calls).toBe(0);
		} finally {
			globalThis.fetch = originalFetch;
		}
	});
});
