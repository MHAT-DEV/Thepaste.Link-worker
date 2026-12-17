import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { API_ERROR_CODES } from '../src/shared/api';
import { AUTH_COOKIE_NAMES } from '../src/shared/auth';
import { GUEST_COOKIE_NAME } from '../src/shared/links';
import {
	authFetch,
	bootstrapCsrf,
	createJar,
	DEFAULT_TEST_IP,
	registerForTest,
	resetAuthData,
	type AuthFetchResult,
} from './helpers/auth';
import { expectFailure, expectSuccess } from './helpers/links';
import type {
	FeedbackCommentResult,
	FeedbackDetail,
	FeedbackListData,
	FeedbackMineData,
	FeedbackSubmissionResult,
	FeedbackVoteData,
} from '../src/shared/feedback';

async function resetFeedbackData(): Promise<void> {
	await env.DB.batch([
		env.DB.prepare('DELETE FROM feedback_votes'),
		env.DB.prepare('DELETE FROM feedback_comments'),
		env.DB.prepare('DELETE FROM feedback_label_links'),
		env.DB.prepare('DELETE FROM feedback_labels'),
		env.DB.prepare('DELETE FROM feedback_status_history'),
		env.DB.prepare('DELETE FROM feedback_revisions'),
		env.DB.prepare('DELETE FROM feedback'),
		env.DB.prepare('DELETE FROM feedback_rate_limits'),
	]);
	await resetAuthData();
}

async function guestJar(): Promise<Map<string, string>> {
	const jar = createJar();
	await bootstrapCsrf(jar);
	return jar;
}

async function memberJar(
	username = 'feedback_member',
): Promise<{ jar: Map<string, string>; userId: string }> {
	const jar = createJar();
	const result = await registerForTest(jar, {
		username,
		email: `${username}@example.com`,
	});
	if (!result.payload || !result.payload.ok) {
		throw new Error(`registration failed: ${result.response.status} ${result.text}`);
	}
	const userId = (
		await env.DB.prepare('SELECT id FROM users WHERE username = ?')
			.bind(username)
			.first<{ id: string }>()
	)?.id;
	if (!userId) throw new Error('missing member');
	return { jar, userId };
}

async function makeReviewer(jar: Map<string, string>, userId: string): Promise<void> {
	await env.DB.prepare(
		`INSERT INTO user_roles (user_id, role, created_at) VALUES (?, 'reviewer', ?)`,
	)
		.bind(userId, new Date().toISOString())
		.run();
}

function feedbackBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
	return {
		title: 'Bug report unique title',
		category: 'BUG_REPORT',
		description: 'Detailed description of the issue with enough words.',
		reproductionSteps: '1. Open page\n2. Click button',
		expectedBehavior: 'The button works',
		actualBehavior: 'The button fails',
		browserInfo: 'Firefox 128',
		osInfo: 'Windows 11',
		deviceInfo: 'Desktop',
		evidenceUrls: ['https://example.com/evidence.png'],
		contactEmail: 'reporter@example.com',
		visibility: 'public',
		...overrides,
	};
}

async function createFeedbackForTest(
	jar: Map<string, string>,
	overrides: Record<string, unknown> = {},
): Promise<FeedbackSubmissionResult> {
	const result = await authFetch('/api/feedback', {
		method: 'POST',
		jar,
		body: feedbackBody(overrides),
	});
	expect(result.response.status).toBe(201);
	return expectSuccess<FeedbackSubmissionResult>(result);
}

function expectFeedbackFailure(result: AuthFetchResult, status: number, code: string): void {
	expectFailure(result, status, code as never);
}

describe('Feedback Centre API', () => {
	beforeEach(async () => {
		await resetFeedbackData();
	});

	it('accepts guest submissions, stores hashed ownership, ignores client moderation/owner fields, and preserves visibility rules', async () => {
		const jar = await guestJar();
		const result = await authFetch('/api/feedback', {
			method: 'POST',
			jar,
			body: feedbackBody({
				status: 'COMPLETED',
				priority: 'CRITICAL',
				labels: ['fake-admin-label'],
				ownerUserId: 'attacker-controlled',
				ownerType: 'member',
				resolutionSummary: 'self-approved',
			}),
		});
		const data = expectSuccess<FeedbackSubmissionResult>(result);
		expect(result.response.status).toBe(201);
		expect(data.reference).toMatch(/^FB-[A-Z0-9]{8,12}$/);
		expect(data.status).toBe('OPEN');
		expect(data.priority).toBe('NORMAL');
		expect(jar.has(GUEST_COOKIE_NAME)).toBe(true);
		expect(jar.has(AUTH_COOKIE_NAMES.session)).toBe(false);

		const row = await env.DB.prepare(
			`SELECT owner_type, owner_user_id, guest_key_hash, status, priority, resolution_summary,
				contact_email, evidence_urls_json
			 FROM feedback WHERE reference = ?`,
		)
			.bind(data.reference)
			.first<{
				owner_type: string;
				owner_user_id: string | null;
				guest_key_hash: string | null;
				status: string;
				priority: string;
				resolution_summary: string;
				contact_email: string | null;
				evidence_urls_json: string;
			}>();
		expect(row?.owner_type).toBe('guest');
		expect(row?.owner_user_id).toBeNull();
		expect(row?.guest_key_hash).toMatch(/^[a-f0-9]{64}$/);
		expect(row?.status).toBe('OPEN');
		expect(row?.priority).toBe('NORMAL');
		expect(row?.resolution_summary).toBe('');
		expect(row?.contact_email).toBe('reporter@example.com');
		expect(JSON.parse(row?.evidence_urls_json ?? '[]')).toEqual(['https://example.com/evidence.png']);

		const history = await env.DB.prepare(
			`SELECT from_status, to_status, from_priority, to_priority, actor_type
			 FROM feedback_status_history
			 WHERE feedback_id = (SELECT id FROM feedback WHERE reference = ?)`,
		)
			.bind(data.reference)
			.all<{
				from_status: string | null;
				to_status: string;
				from_priority: string | null;
				to_priority: string;
				actor_type: string;
			}>();
		expect(history.results).toEqual([
			{
				from_status: null,
				to_status: 'OPEN',
				from_priority: null,
				to_priority: 'NORMAL',
				actor_type: 'submitter',
			},
		]);
		const revisions = await env.DB.prepare(
			`SELECT revision_number, snapshot_json FROM feedback_revisions
			 WHERE feedback_id = (SELECT id FROM feedback WHERE reference = ?) ORDER BY revision_number`,
		)
			.bind(data.reference)
			.all<{ revision_number: number; snapshot_json: string }>();
		expect(revisions.results).toHaveLength(1);
		expect(JSON.parse(revisions.results[0].snapshot_json).title).toBe('Bug report unique title');

		// Anonymous public detail exposes public fields only.
		const anonymous = await authFetch(`/api/feedback/${data.reference}`, {
			method: 'GET',
			csrf: null,
		});
		const anonymousData = expectSuccess<FeedbackDetail>(anonymous);
		expect(anonymousData.isOwner).toBe(false);
		expect(anonymousData.canModerate).toBe(false);
		expect(anonymousData.description).toContain('Detailed description');
		expect(anonymousData.statusHistory).toHaveLength(1);
		for (const secret of [
			'reporter@example.com',
			'https://example.com/evidence.png',
			'Firefox 128',
			'Windows 11',
			'Desktop',
			'guest_key_hash',
			'owner_user_id',
		]) {
			expect(anonymous.text).not.toContain(secret);
		}
		expect(anonymousData.contactEmail).toBeUndefined();
		expect(anonymousData.evidenceUrls).toBeUndefined();

		// Guest owner sees their own private details.
		const owner = await authFetch(`/api/feedback/${data.reference}`, { method: 'GET', jar });
		const ownerData = expectSuccess<FeedbackDetail>(owner);
		expect(ownerData.isOwner).toBe(true);
		expect(ownerData.contactEmail).toBe('reporter@example.com');
		expect(ownerData.evidenceUrls).toEqual(['https://example.com/evidence.png']);
		expect(ownerData.submitterType).toBe('guest');

		// Private guest submission is hidden from the public list and other identities.
		const privateResult = await createFeedbackForTest(jar, {
			title: 'Private guest submission',
			visibility: 'private',
		});
		const publicList = await authFetch('/api/feedback?pageSize=50', { csrf: null });
		const listData = expectSuccess<FeedbackListData>(publicList);
		expect(listData.items.some((item) => item.reference === privateResult.reference)).toBe(false);
		expect(publicList.text).not.toContain('Private guest submission');

		const anonymousPrivate = await authFetch(`/api/feedback/${privateResult.reference}`, {
			method: 'GET',
			csrf: null,
		});
		expectFeedbackFailure(anonymousPrivate, 404, API_ERROR_CODES.FEEDBACK_NOT_FOUND);

		const otherGuest = await guestJar();
		const otherView = await authFetch(`/api/feedback/${privateResult.reference}`, {
			method: 'GET',
			jar: otherGuest,
		});
		expectFeedbackFailure(otherView, 404, API_ERROR_CODES.FEEDBACK_NOT_FOUND);

		const ownPrivate = await authFetch(`/api/feedback/${privateResult.reference}`, {
			method: 'GET',
			jar,
		});
		expect(expectSuccess<FeedbackDetail>(ownPrivate).visibility).toBe('private');
	});

	it('enforces member ownership, preserves edits in revisions, hides moderation fields, and restricts reviewer transitions to real roles', async () => {
		const { jar: ownerJar } = await memberJar('feedback_owner');
		const { jar: otherJar } = await memberJar('feedback_other');
		const created = await createFeedbackForTest(ownerJar, {
			title: 'Member private feedback',
			visibility: 'private',
			status: 'CLOSED',
			priority: 'LOW',
		});

		const otherGet = await authFetch(`/api/feedback/${created.reference}`, {
			method: 'GET',
			jar: otherJar,
		});
		expectFeedbackFailure(otherGet, 404, API_ERROR_CODES.FEEDBACK_NOT_FOUND);

		const otherEdit = await authFetch(`/api/feedback/${created.reference}`, {
			method: 'PATCH',
			jar: otherJar,
			body: { title: 'Stolen title' },
		});
		expectFeedbackFailure(otherEdit, 404, API_ERROR_CODES.FEEDBACK_NOT_FOUND);

		const editResult = await authFetch(`/api/feedback/${created.reference}`, {
			method: 'PATCH',
			jar: ownerJar,
			body: {
				title: 'Edited member feedback',
				description: 'Updated description with safe markdown [docs](/docs/faq).',
				visibility: 'public',
				status: 'COMPLETED',
				priority: 'CRITICAL',
				labels: ['not-allowed'],
				resolutionSummary: 'User supplied resolution',
			},
		});
		const edited = expectSuccess<FeedbackDetail>(editResult);
		expect(edited.title).toBe('Edited member feedback');
		expect(edited.visibility).toBe('public');
		expect(edited.status).toBe('OPEN');
		expect(edited.priority).toBe('NORMAL');
		expect(edited.labels).toEqual([]);
		expect(edited.resolutionSummary).toBe('');

		const revisions = await env.DB.prepare(
			`SELECT revision_number, snapshot_json FROM feedback_revisions
			 WHERE feedback_id = (SELECT id FROM feedback WHERE reference = ?) ORDER BY revision_number`,
		)
			.bind(created.reference)
			.all<{ revision_number: number; snapshot_json: string }>();
		expect(revisions.results.map((entry) => entry.revision_number)).toEqual([1, 2]);
		expect(JSON.parse(revisions.results[0].snapshot_json).title).toBe('Member private feedback');
		expect(JSON.parse(revisions.results[0].snapshot_json).visibility).toBe('private');
		expect(JSON.parse(revisions.results[1].snapshot_json).title).toBe('Edited member feedback');

		const mine = await authFetch('/api/feedback/mine', { method: 'GET', jar: ownerJar });
		const mineData = expectSuccess<FeedbackMineData>(mine);
		expect(mineData.accountType).toBe('member');
		expect(mineData.items.map((item) => item.reference)).toContain(created.reference);
		const otherMine = await authFetch('/api/feedback/mine', { method: 'GET', jar: otherJar });
		expect(expectSuccess<FeedbackMineData>(otherMine).items).toEqual([]);

		// Ordinary member cannot use reviewer endpoints.
		const ordinaryReviewerGet = await authFetch(
			`/api/feedback/reviewer/${created.reference}`,
			{ method: 'GET', jar: ownerJar },
		);
		expectFeedbackFailure(ordinaryReviewerGet, 403, API_ERROR_CODES.FORBIDDEN);
		const ordinaryTransition = await authFetch(
			`/api/feedback/reviewer/${created.reference}/transition`,
			{ method: 'POST', jar: ownerJar, body: { status: 'COMPLETED' } },
		);
		expectFeedbackFailure(ordinaryTransition, 403, API_ERROR_CODES.FORBIDDEN);

		const anonymousReviewerGet = await authFetch(
			`/api/feedback/reviewer/${created.reference}`,
			{ method: 'GET', csrf: null },
		);
		expect(anonymousReviewerGet.response.status).toBe(401);
		const anonymousReviewer = await authFetch(
			`/api/feedback/reviewer/${created.reference}/transition`,
			{ method: 'POST', body: { status: 'COMPLETED' } },
		);
		expectFeedbackFailure(anonymousReviewer, 403, API_ERROR_CODES.CSRF_INVALID);

		const { jar: reviewerJar, userId: reviewerId } = await memberJar('feedback_reviewer');
		await makeReviewer(reviewerJar, reviewerId);
		const reviewerGet = await authFetch(`/api/feedback/reviewer/${created.reference}`, {
			method: 'GET',
			jar: reviewerJar,
		});
		const reviewerDetail = expectSuccess<FeedbackDetail>(reviewerGet);
		expect(reviewerDetail.canModerate).toBe(true);
		expect(reviewerDetail.visibility).toBe('public');

		const transition = await authFetch(
			`/api/feedback/reviewer/${created.reference}/transition`,
			{
				method: 'POST',
				jar: reviewerJar,
				body: {
					status: 'PLANNED',
					priority: 'HIGH',
					labels: ['text-sharing', 'needs-repro'],
					resolutionSummary: 'Planned for the next release.',
					reason: 'Triaged by reviewer',
				},
			},
		);
		const transitioned = expectSuccess<FeedbackDetail>(transition);
		expect(transitioned.status).toBe('PLANNED');
		expect(transitioned.priority).toBe('HIGH');
		expect(transitioned.labels).toEqual(['needs-repro', 'text-sharing']);
		expect(transitioned.resolutionSummary).toBe('Planned for the next release.');
		expect(transitioned.statusHistory.at(-1)?.toStatus).toBe('PLANNED');
		expect(transitioned.statusHistory.at(-1)?.reason).toBe('Triaged by reviewer');

		const publicAfter = await authFetch(`/api/feedback/${created.reference}`, {
			method: 'GET',
			csrf: null,
		});
		const publicDetail = expectSuccess<FeedbackDetail>(publicAfter);
		expect(publicDetail.status).toBe('PLANNED');
		expect(publicDetail.priority).toBe('HIGH');
		expect(publicDetail.labels).toEqual(['needs-repro', 'text-sharing']);
		expect(publicDetail.statusHistory.at(-1)?.reason).toBeUndefined();
	});

	it('supports comments, replies, voting, duplicate vote prevention, and vote removal without changing moderation fields', async () => {
		const guest = await guestJar();
		const created = await createFeedbackForTest(guest, { title: 'Public discussion item' });
		const member = await memberJar('feedback_voter');

		const guestVote = await authFetch(`/api/feedback/${created.reference}/vote`, {
			method: 'POST',
			jar: guest,
		});
		expect(expectSuccess<FeedbackVoteData>(guestVote)).toEqual({
			reference: created.reference,
			helpfulCount: 1,
			hasVoted: true,
		});
		const duplicateVote = await authFetch(`/api/feedback/${created.reference}/vote`, {
			method: 'POST',
			jar: guest,
		});
		expect(expectSuccess<FeedbackVoteData>(duplicateVote).helpfulCount).toBe(1);

		const memberVote = await authFetch(`/api/feedback/${created.reference}/vote`, {
			method: 'POST',
			jar: member.jar,
		});
		expect(expectSuccess<FeedbackVoteData>(memberVote).helpfulCount).toBe(2);

		const removeVote = await authFetch(`/api/feedback/${created.reference}/vote`, {
			method: 'DELETE',
			jar: member.jar,
		});
		expect(expectSuccess<FeedbackVoteData>(removeVote)).toEqual({
			reference: created.reference,
			helpfulCount: 1,
			hasVoted: false,
		});

		const comment = await authFetch(`/api/feedback/${created.reference}/comments`, {
			method: 'POST',
			jar: member.jar,
			body: { body: 'First comment with **markdown**.' },
		});
		const commentResult = expectSuccess<FeedbackCommentResult>(comment);
		expect(commentResult.comment.isOwn).toBe(true);
		expect(commentResult.comment.authorType).toBe('member');
		expect(commentResult.commentCount).toBe(1);

		const reply = await authFetch(`/api/feedback/${created.reference}/comments`, {
			method: 'POST',
			jar: guest,
			body: { body: 'Guest reply', parentCommentId: commentResult.comment.id },
		});
		const replyResult = expectSuccess<FeedbackCommentResult>(reply);
		expect(replyResult.comment.parentCommentId).toBe(commentResult.comment.id);
		expect(replyResult.commentCount).toBe(2);

		const invalidParent = await authFetch(`/api/feedback/${created.reference}/comments`, {
			method: 'POST',
			jar: guest,
			body: { body: 'Bad parent', parentCommentId: 'missing-comment-id' },
		});
		expectFeedbackFailure(invalidParent, 404, API_ERROR_CODES.FEEDBACK_COMMENT_NOT_FOUND);

		const anonymous = await authFetch(`/api/feedback/${created.reference}`, {
			method: 'GET',
			csrf: null,
		});
		const detail = expectSuccess<FeedbackDetail>(anonymous);
		expect(detail.comments).toHaveLength(2);
		expect(detail.helpfulCount).toBe(1);
		expect(detail.status).toBe('OPEN');
		expect(detail.priority).toBe('NORMAL');
		expect(detail.comments.every((entry) => entry.isOwn === false)).toBe(true);
		// Comment markdown is stored as text; unsafe HTML is rendered safely by the client UI.
		expect(detail.comments[0]?.body).toContain('**markdown**');

		const guestOwnView = await authFetch(`/api/feedback/${created.reference}`, {
			method: 'GET',
			jar: guest,
		});
		const ownDetail = expectSuccess<FeedbackDetail>(guestOwnView);
		expect(ownDetail.comments.find((entry) => entry.body === 'Guest reply')?.isOwn).toBe(true);
	});

	it('searches, filters, sorts, paginates, and reports counts for public feedback only', async () => {
		const jar = await guestJar();
		const first = await createFeedbackForTest(jar, {
			title: 'Alpha bug report',
			description: 'Searchable alpha description with unique-needle',
			category: 'BUG_REPORT',
			visibility: 'public',
		});
		const second = await createFeedbackForTest(jar, {
			title: 'Beta feature request',
			description: 'Second public item for filters',
			category: 'FEATURE_REQUEST',
			visibility: 'public',
		});
		await createFeedbackForTest(jar, {
			title: 'Private hidden feedback',
			description: 'Hidden private description unique-needle',
			category: 'SERVICE_REQUEST',
			visibility: 'private',
		});

		const { jar: reviewerJar, userId: reviewerId } = await memberJar('search_reviewer');
		await makeReviewer(reviewerJar, reviewerId);
		await authFetch(`/api/feedback/reviewer/${second.reference}/transition`, {
			method: 'POST',
			jar: reviewerJar,
			body: { status: 'PLANNED', priority: 'HIGH', labels: ['search-label'] },
		});
		const comment = await authFetch(`/api/feedback/${second.reference}/comments`, {
			method: 'POST',
			jar,
			body: { body: 'Discussion makes this item active' },
		});
		expect(comment.response.status).toBe(201);

		const search = await authFetch('/api/feedback?q=unique-needle', { csrf: null });
		const searchData = expectSuccess<FeedbackListData>(search);
		expect(searchData.items.map((item) => item.reference)).toEqual([first.reference]);
		expect(search.text).not.toContain('Hidden private');

		const byReference = await authFetch(`/api/feedback?q=${first.reference}`, { csrf: null });
		expect(expectSuccess<FeedbackListData>(byReference).items[0]?.reference).toBe(first.reference);

		const byTitleDescription = await authFetch('/api/feedback?q=Alpha%20bug', { csrf: null });
		expect(expectSuccess<FeedbackListData>(byTitleDescription).items[0]?.reference).toBe(
			first.reference,
		);

		const category = await authFetch('/api/feedback?category=FEATURE_REQUEST', { csrf: null });
		expect(expectSuccess<FeedbackListData>(category).items.map((item) => item.reference)).toEqual([
			second.reference,
		]);
		const status = await authFetch('/api/feedback?status=PLANNED', { csrf: null });
		expect(expectSuccess<FeedbackListData>(status).items.map((item) => item.reference)).toEqual([
			second.reference,
		]);
		const priority = await authFetch('/api/feedback?priority=HIGH', { csrf: null });
		expect(expectSuccess<FeedbackListData>(priority).items.map((item) => item.reference)).toEqual([
			second.reference,
		]);
		const label = await authFetch('/api/feedback?label=search-label', { csrf: null });
		expect(expectSuccess<FeedbackListData>(label).items.map((item) => item.reference)).toEqual([
			second.reference,
		]);

		const discussed = await authFetch('/api/feedback?sort=discussed&pageSize=1&page=1', {
			csrf: null,
		});
		const discussedData = expectSuccess<FeedbackListData>(discussed);
		expect(discussedData.items[0]?.reference).toBe(second.reference);
		expect(discussedData.items[0]?.commentCount).toBe(1);
		expect(discussedData.total).toBe(2);
		expect(discussedData.totalPages).toBe(2);
		expect(discussed.text).not.toContain('reporter@example.com');

		const secondPage = await authFetch('/api/feedback?pageSize=1&page=2', { csrf: null });
		const secondPageData = expectSuccess<FeedbackListData>(secondPage);
		expect(secondPageData.items).toHaveLength(1);
		expect(secondPageData.items[0]?.reference).toBe(first.reference);

		const invalidQuery = await authFetch('/api/feedback?category=NOPE', { csrf: null });
		expectFeedbackFailure(invalidQuery, 422, API_ERROR_CODES.VALIDATION_FAILED);
	});

	it('validates input, rejects unsafe evidence URLs and CSRF failures, detects duplicates, and enforces rate limits', async () => {
		const jar = await guestJar();
		const noCsrf = await authFetch('/api/feedback', {
			method: 'POST',
			jar,
			csrf: null,
			body: feedbackBody(),
		});
		expectFeedbackFailure(noCsrf, 403, API_ERROR_CODES.CSRF_INVALID);

		const badCategory = await authFetch('/api/feedback', {
			method: 'POST',
			jar,
			body: feedbackBody({ category: 'INVALID' }),
		});
		expectFeedbackFailure(badCategory, 422, API_ERROR_CODES.VALIDATION_FAILED);

		const unsafeEvidence = await authFetch('/api/feedback', {
			method: 'POST',
			jar,
			body: feedbackBody({ title: 'Unsafe evidence', evidenceUrls: ['javascript:alert(1)'] }),
		});
		expectFeedbackFailure(unsafeEvidence, 422, API_ERROR_CODES.VALIDATION_FAILED);
		expect(unsafeEvidence.text).not.toContain('alert(1)');
		// No arbitrary URLs are fetched by validation or storage.

		const badEmail = await authFetch('/api/feedback', {
			method: 'POST',
			jar,
			body: feedbackBody({ title: 'Bad email', contactEmail: 'not-an-email' }),
		});
		expectFeedbackFailure(badEmail, 422, API_ERROR_CODES.VALIDATION_FAILED);

		const shortDescription = await authFetch('/api/feedback', {
			method: 'POST',
			jar,
			body: feedbackBody({ title: 'Short description', description: 'too short' }),
		});
		expectFeedbackFailure(shortDescription, 422, API_ERROR_CODES.VALIDATION_FAILED);

		const duplicatePayload = { title: 'Duplicate title test', category: 'GENERAL_FEEDBACK' };
		const first = await authFetch('/api/feedback', {
			method: 'POST',
			jar,
			body: feedbackBody({ ...duplicatePayload, description: 'First unique description for duplicate.' }),
		});
		expect(first.response.status).toBe(201);
		const duplicate = await authFetch('/api/feedback', {
			method: 'POST',
			jar,
			body: feedbackBody({ ...duplicatePayload, description: 'Second slightly different description.' }),
		});
		expectFeedbackFailure(duplicate, 409, API_ERROR_CODES.FEEDBACK_DUPLICATE);

		// Different guest identity can submit the same title.
		const otherJar = await guestJar();
		const other = await authFetch('/api/feedback', {
			method: 'POST',
			jar: otherJar,
			body: feedbackBody({ ...duplicatePayload, description: 'Different guest same title allowed.' }),
		});
		expect(other.response.status).toBe(201);

		// Rate limit per identity/IP: exhaust the remaining create allowance.
		for (let index = 0; index < 10; index += 1) {
			const response = await authFetch('/api/feedback', {
				method: 'POST',
				jar,
				body: feedbackBody({
					title: `Rate limit item ${index}`,
					description: `Rate limit description number ${index}.`,
				}),
			});
			if (response.response.status === 429) {
				expectFailure(response, 429, API_ERROR_CODES.RATE_LIMITED as never);
				return;
			}
		}
		throw new Error('Expected feedback create rate limit to trigger');
	});

	it('keeps private comments inaccessible to other identities and allows reviewers to read private reviewer detail', async () => {
		const owner = await guestJar();
		const created = await createFeedbackForTest(owner, {
			title: 'Private discussion',
			visibility: 'private',
		});
		const ownerComment = await authFetch(`/api/feedback/${created.reference}/comments`, {
			method: 'POST',
			jar: owner,
			body: { body: 'Owner private note' },
		});
		expect(ownerComment.response.status).toBe(201);

		const other = await guestJar();
		const otherComment = await authFetch(`/api/feedback/${created.reference}/comments`, {
			method: 'POST',
			jar: other,
			body: { body: 'Unwanted comment' },
		});
		expectFeedbackFailure(otherComment, 404, API_ERROR_CODES.FEEDBACK_NOT_FOUND);

		const otherVote = await authFetch(`/api/feedback/${created.reference}/vote`, {
			method: 'POST',
			jar: other,
		});
		expectFeedbackFailure(otherVote, 404, API_ERROR_CODES.FEEDBACK_NOT_FOUND);

		const { jar: reviewerJar, userId: reviewerId } = await memberJar('private_reviewer');
		await makeReviewer(reviewerJar, reviewerId);
		const reviewerDetail = await authFetch(`/api/feedback/reviewer/${created.reference}`, {
			method: 'GET',
			jar: reviewerJar,
		});
		const detail = expectSuccess<FeedbackDetail>(reviewerDetail);
		expect(detail.visibility).toBe('private');
		expect(detail.comments).toHaveLength(1);
		expect(detail.comments[0]?.body).toBe('Owner private note');
		const reviewerComment = await authFetch(`/api/feedback/${created.reference}/comments`, {
			method: 'POST',
			jar: reviewerJar,
			body: { body: 'Reviewer note' },
		});
		expect(reviewerComment.response.status).toBe(201);
	});
});
