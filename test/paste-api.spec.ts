import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { sha256Hex } from '../worker/auth/tokens';
import { API_ERROR_CODES, type ApiFailure } from '../src/shared/api';
import { GUEST_COOKIE_NAME } from '../src/shared/links';
import {
	PASTE_LIMITS,
	PASTE_RATE_LIMITS,
	type DeletePasteData,
	type PasteData,
	type PasteListData,
} from '../src/shared/pastes';
import { VALIDATION_CODES } from '../worker/http/validation';
import {
	authFetch,
	bootstrapCsrf,
	createJar,
	DEFAULT_TEST_IP,
	findSetCookie,
	type AuthFetchResult,
} from './helpers/auth';
import {
	createGuestPasteJar,
	createPasteForTest,
	createPasteMember,
	deletePasteForTest,
	getPasteForTest,
	listPastesForTest,
	patchPasteForTest,
	pasteDataFrom,
	resetPasteData,
} from './helpers/pastes';

function expectFailure(
	result: AuthFetchResult,
	status: number,
	code: string,
): ApiFailure['error'] {
	expect(result.response.status, result.text).toBe(status);
	if (!result.payload || result.payload.ok !== false) {
		throw new Error(`Expected failure envelope, got: ${result.text}`);
	}
	expect(result.payload.error.code).toBe(code);
	return result.payload.error;
}

function expectSuccessData<T>(result: AuthFetchResult, status = 200): T {
	expect(result.response.status, result.text).toBe(status);
	if (!result.payload || !result.payload.ok) {
		throw new Error(`Expected success envelope, got: ${result.text}`);
	}
	return result.payload.data as T;
}

interface MemberSession {
	jar: Map<string, string>;
	userId: string;
}

async function createMemberSession(
	username: string,
	ip: string,
): Promise<MemberSession> {
	const jar = createJar();
	const userId = await createPasteMember(jar, username, ip);
	return { jar, userId };
}

async function expirePaste(id: string): Promise<void> {
	await env.DB.prepare('UPDATE pastes SET expires_at = ? WHERE id = ?')
		.bind(new Date(Date.now() - 60_000).toISOString(), id)
		.run();
}

async function seedRateLimit(
	key: string,
	action: string,
	attemptCount: number,
): Promise<void> {
	const nowSeconds = Math.floor(Date.now() / 1000);
	await env.DB.prepare(
		`INSERT INTO auth_rate_limits (key, action, attempt_count, window_started_at, updated_at)
		 VALUES (?, ?, ?, ?, ?)`,
	)
		.bind(key, action, attemptCount, nowSeconds, new Date().toISOString())
		.run();
}

beforeEach(async () => {
	await resetPasteData();
});

describe('paste guest identity and CRUD lifecycle', () => {
	it('issues and reuses a guest cookie, stores only its hash, and supports guest CRUD', async () => {
		const jar = createJar();
		await bootstrapCsrf(jar);

		const firstList = await authFetch('/api/pastes', { method: 'GET', jar });
		const initial = expectSuccessData<PasteListData>(firstList);
		expect(initial).toEqual({ accountType: 'guest', pastes: [] });
		expect(findSetCookie(firstList.setCookies, GUEST_COOKIE_NAME)).toBeDefined();
		const guestToken = jar.get(GUEST_COOKIE_NAME);
		expect(guestToken).toBeTruthy();

		const secondList = await authFetch('/api/pastes', { method: 'GET', jar });
		expect(expectSuccessData<PasteListData>(secondList).pastes).toEqual([]);
		expect(findSetCookie(secondList.setCookies, GUEST_COOKIE_NAME)).toBeUndefined();

		const createResult = await createPasteForTest(jar, {
			title: '  Guest release notes  ',
			content: 'hello world',
			contentType: 'code',
			syntaxLanguage: 'typescript',
			visibility: 'unlisted',
		});
		const created = expectSuccessData<PasteData>(createResult, 201);
		expect(created).toMatchObject({
			title: 'Guest release notes',
			content: 'hello world',
			contentType: 'code',
			syntaxLanguage: 'typescript',
			visibility: 'unlisted',
			expiresAt: null,
			isOwner: true,
		});
		expect(created.id).toMatch(/^[A-Za-z0-9]{8,64}$/);
		expect(findSetCookie(createResult.setCookies, GUEST_COOKIE_NAME)).toBeUndefined();

		const row = await env.DB.prepare(
			'SELECT owner_type, owner_user_id, guest_key_hash FROM pastes WHERE id = ?',
		)
			.bind(created.id)
			.first<{
				owner_type: string;
				owner_user_id: string | null;
				guest_key_hash: string | null;
			}>();
		expect(row).toEqual({
			owner_type: 'guest',
			owner_user_id: null,
			guest_key_hash: await sha256Hex(guestToken ?? ''),
		});
		expect(row?.guest_key_hash).not.toBe(guestToken);

		const listed = await listPastesForTest(jar);
		expect(listed.data.accountType).toBe('guest');
		expect(listed.data.pastes).toHaveLength(1);
		expect(listed.data.pastes[0]).toMatchObject({
			id: created.id,
			title: 'Guest release notes',
			contentType: 'code',
			syntaxLanguage: 'typescript',
			visibility: 'unlisted',
			isExpired: false,
		});

		const searched = await listPastesForTest(jar, '?q=release');
		expect(searched.data.pastes.map((paste) => paste.id)).toEqual([created.id]);
		const searchedByContent = await listPastesForTest(jar, '?q=HELLO');
		expect(searchedByContent.data.pastes.map((paste) => paste.id)).toEqual([
			created.id,
		]);
		const searchedByLanguage = await listPastesForTest(jar, '?q=type');
		expect(searchedByLanguage.data.pastes.map((paste) => paste.id)).toEqual([
			created.id,
		]);
		const noMatch = await listPastesForTest(jar, '?q=missing-term');
		expect(noMatch.data.pastes).toEqual([]);

		const fetched = await getPasteForTest(jar, created.id);
		expect(pasteDataFrom(fetched)).toMatchObject({
			id: created.id,
			isOwner: true,
			content: 'hello world',
		});

		const updatedResult = await patchPasteForTest(jar, created.id, {
			title: 'Updated title',
			content: 'console.log(1)',
		});
		const updated = expectSuccessData<PasteData>(updatedResult);
		expect(updated).toMatchObject({
			id: created.id,
			title: 'Updated title',
			content: 'console.log(1)',
			contentType: 'code',
			syntaxLanguage: 'typescript',
			visibility: 'unlisted',
			isOwner: true,
		});

		const deletedResult = await deletePasteForTest(jar, created.id);
		expect(expectSuccessData<DeletePasteData>(deletedResult)).toEqual({
			deleted: true,
			id: created.id,
		});

		expectFailure(
			await getPasteForTest(jar, created.id),
			404,
			API_ERROR_CODES.PASTE_NOT_FOUND,
		);
		expectFailure(
			await deletePasteForTest(jar, created.id),
			404,
			API_ERROR_CODES.PASTE_NOT_FOUND,
		);
		expect((await listPastesForTest(jar)).data.pastes).toEqual([]);
	});

	it('issues a guest cookie during create when the browser has none yet', async () => {
		const jar = createJar();
		await bootstrapCsrf(jar);
		expect(jar.has(GUEST_COOKIE_NAME)).toBe(false);

		const result = await createPasteForTest(jar, { content: 'first guest paste' });
		const created = expectSuccessData<PasteData>(result, 201);
		expect(findSetCookie(result.setCookies, GUEST_COOKIE_NAME)).toBeDefined();
		expect(jar.has(GUEST_COOKIE_NAME)).toBe(true);

		const listed = await listPastesForTest(jar);
		expect(listed.data.pastes.map((item) => item.id)).toEqual([created.id]);
	});

	it('reads public and unlisted pastes without minting an unnecessary guest cookie', async () => {
		const ownerJar = await createGuestPasteJar();
		const created = pasteDataFrom(
			await createPasteForTest(ownerJar, { content: 'shared secret note' }),
		);

		const anonymousJar = createJar();
		const read = await authFetch(`/api/pastes/${created.id}`, {
			method: 'GET',
			jar: anonymousJar,
		});
		const fetched = expectSuccessData<PasteData>(read);
		expect(fetched).toMatchObject({
			id: created.id,
			content: 'shared secret note',
			isOwner: false,
			visibility: 'unlisted',
		});
		expect(findSetCookie(read.setCookies, GUEST_COOKIE_NAME)).toBeUndefined();
		expect(anonymousJar.has(GUEST_COOKIE_NAME)).toBe(false);

		// Unlisted pastes never appear in another principal's listing or search.
		const otherGuest = createJar();
		await bootstrapCsrf(otherGuest);
		expect((await listPastesForTest(otherGuest, '?q=secret')).data.pastes).toEqual([]);
	});

	it('applies default content types and languages, and rejects unsupported values', async () => {
		const guest = await createGuestPasteJar();
		const markdown = pasteDataFrom(
			await createPasteForTest(guest, { content: '# Heading', contentType: 'markdown' }),
		);
		expect(markdown.contentType).toBe('markdown');
		expect(markdown.syntaxLanguage).toBe('markdown');

		const plain = pasteDataFrom(
			await createPasteForTest(guest, { content: 'plain text' }),
		);
		expect(plain.contentType).toBe('plain');
		expect(plain.syntaxLanguage).toBe('plaintext');
		expect(plain.visibility).toBe('unlisted');

		const badContentType = expectFailure(
			await createPasteForTest(guest, { content: 'x', contentType: 'html' }),
			422,
			API_ERROR_CODES.VALIDATION_FAILED,
		);
		expect(badContentType.issues).toContainEqual({
			path: 'contentType',
			code: VALIDATION_CODES.UNSUPPORTED_CONTENT_TYPE,
		});

		const badLanguage = expectFailure(
			await createPasteForTest(guest, {
				content: 'x',
				contentType: 'code',
				syntaxLanguage: 'brainfuck',
			}),
			422,
			API_ERROR_CODES.VALIDATION_FAILED,
		);
		expect(badLanguage.issues).toContainEqual({
			path: 'syntaxLanguage',
			code: VALIDATION_CODES.UNSUPPORTED_LANGUAGE,
		});

		const badVisibility = expectFailure(
			await createPasteForTest(guest, { content: 'x', visibility: 'secret' }),
			422,
			API_ERROR_CODES.VALIDATION_FAILED,
		);
		expect(badVisibility.issues).toContainEqual({
			path: 'visibility',
			code: VALIDATION_CODES.UNSUPPORTED_VISIBILITY,
		});

		const emptyPatchSchema = expectFailure(
			await patchPasteForTest(guest, plain.id, {}),
			422,
			API_ERROR_CODES.VALIDATION_FAILED,
		);
		expect(emptyPatchSchema.issues).toContainEqual({
			path: 'body',
			code: VALIDATION_CODES.REQUIRED,
		});
	});
});

describe('paste visibility and ownership security', () => {
	it('prevents guests from creating or updating private or public pastes', async () => {
		const guest = await createGuestPasteJar();

		for (const visibility of ['private', 'public'] as const) {
			expectFailure(
				await createPasteForTest(guest, { content: 'nope', visibility }),
				403,
				API_ERROR_CODES.PASTE_GUEST_VISIBILITY_FORBIDDEN,
			);
		}
		expect((await listPastesForTest(guest)).data.pastes).toEqual([]);

		const created = pasteDataFrom(
			await createPasteForTest(guest, { content: 'guest memo' }),
		);
		for (const visibility of ['private', 'public'] as const) {
			expectFailure(
				await patchPasteForTest(guest, created.id, { visibility }),
				403,
				API_ERROR_CODES.PASTE_GUEST_VISIBILITY_FORBIDDEN,
			);
		}

		const still = pasteDataFrom(await getPasteForTest(guest, created.id));
		expect(still.visibility).toBe('unlisted');
		expect(still.content).toBe('guest memo');
	});

	it('keeps private pastes owner-only and hides them from other listings and searches', async () => {
		const alice = await createMemberSession('alice_paste', '203.0.113.21');
		const bob = await createMemberSession('bob_paste', '203.0.113.22');

		const publicPaste = pasteDataFrom(
			await createPasteForTest(alice.jar, {
				title: 'Public note',
				content: 'public body',
				visibility: 'public',
			}),
		);
		const unlistedPaste = pasteDataFrom(
			await createPasteForTest(alice.jar, {
				title: 'Unlisted note',
				content: 'unlisted body',
				visibility: 'unlisted',
			}),
		);
		const privatePaste = pasteDataFrom(
			await createPasteForTest(alice.jar, {
				title: 'Private note',
				content: 'private body',
				visibility: 'private',
			}),
		);
		expect(privatePaste.visibility).toBe('private');

		const aliceList = await listPastesForTest(alice.jar);
		expect(aliceList.data.accountType).toBe('member');
		expect(new Set(aliceList.data.pastes.map((paste) => paste.id))).toEqual(
			new Set([publicPaste.id, unlistedPaste.id, privatePaste.id]),
		);

		// Bob cannot see Alice's pastes in his list or search results.
		expect((await listPastesForTest(bob.jar)).data.pastes).toEqual([]);
		for (const query of ['note', 'private', 'body', 'markdown']) {
			expect(
				(await listPastesForTest(bob.jar, `?q=${encodeURIComponent(query)}`)).data.pastes,
			).toEqual([]);
		}

		// Public and unlisted are readable by others; private looks like it does not exist.
		expect(pasteDataFrom(await getPasteForTest(bob.jar, publicPaste.id))).toMatchObject({
			id: publicPaste.id,
			isOwner: false,
			visibility: 'public',
		});
		expect(pasteDataFrom(await getPasteForTest(bob.jar, unlistedPaste.id))).toMatchObject({
			id: unlistedPaste.id,
			isOwner: false,
			visibility: 'unlisted',
		});
		expectFailure(
			await getPasteForTest(bob.jar, privatePaste.id),
			404,
			API_ERROR_CODES.PASTE_NOT_FOUND,
		);
		expectFailure(
			await getPasteForTest(undefined, privatePaste.id),
			404,
			API_ERROR_CODES.PASTE_NOT_FOUND,
		);
		const guestJar = await createGuestPasteJar();
		expectFailure(
			await getPasteForTest(guestJar, privatePaste.id),
			404,
			API_ERROR_CODES.PASTE_NOT_FOUND,
		);

		// The owner still reads the private paste, with a non-cacheable response.
		const privateRead = await getPasteForTest(alice.jar, privatePaste.id);
		const ownerPrivate = expectSuccessData<PasteData>(privateRead);
		expect(ownerPrivate).toMatchObject({
			id: privatePaste.id,
			content: 'private body',
			visibility: 'private',
			isOwner: true,
		});
		expect(privateRead.response.headers.get('cache-control')).toContain('no-store');

		// Cross-owner mutations always fail and leave the paste untouched.
		for (const id of [publicPaste.id, unlistedPaste.id, privatePaste.id]) {
			expectFailure(
				await patchPasteForTest(bob.jar, id, { content: 'hijacked' }),
				404,
				API_ERROR_CODES.PASTE_NOT_FOUND,
			);
			expectFailure(
				await deletePasteForTest(bob.jar, id),
				404,
				API_ERROR_CODES.PASTE_NOT_FOUND,
			);
		}
		const intact = pasteDataFrom(await getPasteForTest(alice.jar, unlistedPaste.id));
		expect(intact.content).toBe('unlisted body');

		// The owner can switch visibility, after which others can read it.
		const published = pasteDataFrom(
			await patchPasteForTest(alice.jar, privatePaste.id, { visibility: 'public' }),
		);
		expect(published.visibility).toBe('public');
		expect(pasteDataFrom(await getPasteForTest(bob.jar, privatePaste.id))).toMatchObject({
			id: privatePaste.id,
			isOwner: false,
			visibility: 'public',
		});
	});

	it('isolates guest-owned pastes from other guests and members', async () => {
		const guestA = await createGuestPasteJar(DEFAULT_TEST_IP);
		const guestB = await createGuestPasteJar('203.0.113.31');
		const member = await createMemberSession('member_paste', '203.0.113.32');

		const paste = pasteDataFrom(
			await createPasteForTest(guestA, { content: 'guest A content' }),
		);

		// Unlisted stays readable by link id, but never owned or listed by others.
		expect(pasteDataFrom(await getPasteForTest(guestB, paste.id)).isOwner).toBe(false);
		expect((await listPastesForTest(guestB)).data.pastes).toEqual([]);
		expect((await listPastesForTest(member.jar)).data.pastes).toEqual([]);

		expectFailure(
			await patchPasteForTest(guestB, paste.id, { content: 'guest B edit' }),
			404,
			API_ERROR_CODES.PASTE_NOT_FOUND,
		);
		expectFailure(
			await deletePasteForTest(guestB, paste.id),
			404,
			API_ERROR_CODES.PASTE_NOT_FOUND,
		);
		expectFailure(
			await patchPasteForTest(member.jar, paste.id, { content: 'member edit' }),
			404,
			API_ERROR_CODES.PASTE_NOT_FOUND,
		);
		expectFailure(
			await deletePasteForTest(member.jar, paste.id),
			404,
			API_ERROR_CODES.PASTE_NOT_FOUND,
		);

		const intact = pasteDataFrom(await getPasteForTest(guestA, paste.id));
		expect(intact).toMatchObject({ content: 'guest A content', isOwner: true });

		// Members cannot act on another owner's pastes either direction.
		const memberPaste = pasteDataFrom(
			await createPasteForTest(member.jar, {
				content: 'member content',
				visibility: 'private',
			}),
		);
		expectFailure(
			await patchPasteForTest(guestA, memberPaste.id, { content: 'guest edit' }),
			404,
			API_ERROR_CODES.PASTE_NOT_FOUND,
		);
		expectFailure(
			await deletePasteForTest(guestA, memberPaste.id),
			404,
			API_ERROR_CODES.PASTE_NOT_FOUND,
		);
	});
});

describe('paste expiration and validation limits', () => {
	it('resolves preset and custom expirations and rejects invalid dates', async () => {
		const guest = await createGuestPasteJar();

		const preset = pasteDataFrom(
			await createPasteForTest(guest, { content: 'ten minutes', expiration: '10m' }),
		);
		expect(preset.expiresAt).not.toBeNull();
		const remaining = Date.parse(preset.expiresAt ?? '') - Date.now();
		expect(remaining).toBeGreaterThan(9 * 60 * 1000);
		expect(remaining).toBeLessThan(11 * 60 * 1000);

		const future = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
		const custom = pasteDataFrom(
			await createPasteForTest(guest, {
				content: 'custom expiry',
				expiration: 'custom',
				expiresAt: future,
			}),
		);
		expect(custom.expiresAt).toBe(future);

		const past = new Date(Date.now() - 60_000).toISOString();
		const pastError = expectFailure(
			await createPasteForTest(guest, {
				content: 'x',
				expiration: 'custom',
				expiresAt: past,
			}),
			422,
			API_ERROR_CODES.VALIDATION_FAILED,
		);
		expect(pastError.issues).toContainEqual({
			path: 'expiresAt',
			code: VALIDATION_CODES.MUST_BE_FUTURE,
		});

		const tooFar = new Date(
			Date.now() + (PASTE_LIMITS.customExpirationMaxDays + 1) * 24 * 60 * 60 * 1000,
		).toISOString();
		const tooFarError = expectFailure(
			await createPasteForTest(guest, {
				content: 'x',
				expiration: 'custom',
				expiresAt: tooFar,
			}),
			422,
			API_ERROR_CODES.VALIDATION_FAILED,
		);
		expect(tooFarError.issues).toContainEqual({
			path: 'expiresAt',
			code: VALIDATION_CODES.INVALID_EXPIRATION,
			params: { maxDays: PASTE_LIMITS.customExpirationMaxDays },
		});

		const missingCustom = expectFailure(
			await createPasteForTest(guest, { content: 'x', expiration: 'custom' }),
			422,
			API_ERROR_CODES.VALIDATION_FAILED,
		);
		expect(missingCustom.issues).toContainEqual({
			path: 'expiresAt',
			code: VALIDATION_CODES.REQUIRED,
		});

		const badPreset = expectFailure(
			await createPasteForTest(guest, { content: 'x', expiration: '2w' }),
			422,
			API_ERROR_CODES.VALIDATION_FAILED,
		);
		expect(badPreset.issues).toContainEqual({
			path: 'expiration',
			code: VALIDATION_CODES.INVALID_EXPIRATION,
		});

		const conflicting = expectFailure(
			await createPasteForTest(guest, {
				content: 'x',
				expiration: '1h',
				expiresAt: future,
			}),
			422,
			API_ERROR_CODES.VALIDATION_FAILED,
		);
		expect(conflicting.issues).toContainEqual({
			path: 'expiresAt',
			code: VALIDATION_CODES.INVALID_EXPIRATION,
		});
	});

	it('blocks expired pastes from reads and updates but keeps owner deletion available', async () => {
		const member = await createMemberSession('expiry_member', '203.0.113.41');
		const other = await createMemberSession('expiry_other', '203.0.113.42');

		const publicPaste = pasteDataFrom(
			await createPasteForTest(member.jar, {
				content: 'expires soon',
				visibility: 'public',
				expiration: '1h',
			}),
		);
		const privatePaste = pasteDataFrom(
			await createPasteForTest(member.jar, {
				content: 'private expiry',
				visibility: 'private',
				expiration: '1h',
			}),
		);
		await expirePaste(publicPaste.id);
		await expirePaste(privatePaste.id);

		expectFailure(
			await getPasteForTest(member.jar, publicPaste.id),
			410,
			API_ERROR_CODES.PASTE_EXPIRED,
		);
		expectFailure(
			await getPasteForTest(other.jar, publicPaste.id),
			410,
			API_ERROR_CODES.PASTE_EXPIRED,
		);
		expectFailure(
			await patchPasteForTest(member.jar, publicPaste.id, { content: 'revive' }),
			410,
			API_ERROR_CODES.PASTE_EXPIRED,
		);

		// Private pastes still mask their existence from non-owners regardless of expiry.
		expectFailure(
			await getPasteForTest(other.jar, privatePaste.id),
			404,
			API_ERROR_CODES.PASTE_NOT_FOUND,
		);
		expectFailure(
			await getPasteForTest(member.jar, privatePaste.id),
			410,
			API_ERROR_CODES.PASTE_EXPIRED,
		);
		expectFailure(
			await patchPasteForTest(member.jar, privatePaste.id, { visibility: 'public' }),
			410,
			API_ERROR_CODES.PASTE_EXPIRED,
		);

		// The owner listing marks expired items.
		const list = await listPastesForTest(member.jar);
		const summary = list.data.pastes.find((paste) => paste.id === publicPaste.id);
		expect(summary?.isExpired).toBe(true);

		const deleted = await deletePasteForTest(member.jar, publicPaste.id);
		expect(expectSuccessData<DeletePasteData>(deleted)).toEqual({
			deleted: true,
			id: publicPaste.id,
		});
		expectFailure(
			await getPasteForTest(member.jar, publicPaste.id),
			404,
			API_ERROR_CODES.PASTE_NOT_FOUND,
		);
	});

	it('enforces UTF-8 byte limits on the server for guests and members', async () => {
		const guest = await createGuestPasteJar();
		const nearGuestLimit = 'ก'.repeat(Math.floor(PASTE_LIMITS.guestBytes / 3));
		expect(new TextEncoder().encode(nearGuestLimit).byteLength).toBeLessThanOrEqual(
			PASTE_LIMITS.guestBytes,
		);
		const okGuest = pasteDataFrom(
			await createPasteForTest(guest, { content: nearGuestLimit }),
		);
		expect(okGuest.content).toBe(nearGuestLimit);

		const overGuest = `${nearGuestLimit}ก`;
		expect(new TextEncoder().encode(overGuest).byteLength).toBeGreaterThan(
			PASTE_LIMITS.guestBytes,
		);
		const overGuestError = expectFailure(
			await createPasteForTest(guest, { content: overGuest }),
			413,
			API_ERROR_CODES.PASTE_TOO_LARGE,
		);
		expect(overGuestError.params).toEqual({
			accountType: 'guest',
			limitBytes: PASTE_LIMITS.guestBytes,
			maxBytes: PASTE_LIMITS.guestBytes,
		});

		const overGuestPatch = expectFailure(
			await patchPasteForTest(guest, okGuest.id, { content: overGuest }),
			413,
			API_ERROR_CODES.PASTE_TOO_LARGE,
		);
		expect(overGuestPatch.params).toMatchObject({ accountType: 'guest' });
		const unchanged = pasteDataFrom(await getPasteForTest(guest, okGuest.id));
		expect(unchanged.content).toBe(nearGuestLimit);

		const member = await createMemberSession('limit_member', '203.0.113.43');
		const nearMemberLimit = 'a'.repeat(PASTE_LIMITS.memberBytes);
		const okMember = pasteDataFrom(
			await createPasteForTest(member.jar, { content: nearMemberLimit }),
		);
		expect(okMember.content).toHaveLength(PASTE_LIMITS.memberBytes);

		const overMember = `${nearMemberLimit}b`;
		const overMemberError = expectFailure(
			await createPasteForTest(member.jar, { content: overMember }),
			413,
			API_ERROR_CODES.PASTE_TOO_LARGE,
		);
		expect(overMemberError.params).toEqual({
			accountType: 'member',
			limitBytes: PASTE_LIMITS.memberBytes,
			maxBytes: PASTE_LIMITS.memberBytes,
		});
	});

	it('validates titles, content, search queries, JSON media types, and method routing', async () => {
		const guest = await createGuestPasteJar();

		const missingContent = expectFailure(
			await createPasteForTest(guest, {}),
			422,
			API_ERROR_CODES.VALIDATION_FAILED,
		);
		expect(missingContent.issues).toContainEqual({
			path: 'content',
			code: VALIDATION_CODES.REQUIRED,
		});

		const emptyContent = expectFailure(
			await createPasteForTest(guest, { content: '' }),
			422,
			API_ERROR_CODES.VALIDATION_FAILED,
		);
		expect(emptyContent.issues).toContainEqual({
			path: 'content',
			code: VALIDATION_CODES.TOO_SHORT,
			params: { min: 1 },
		});

		const wrongType = expectFailure(
			await createPasteForTest(guest, { content: 123 }),
			422,
			API_ERROR_CODES.VALIDATION_FAILED,
		);
		expect(wrongType.issues).toContainEqual({
			path: 'content',
			code: VALIDATION_CODES.TYPE,
		});

		const longTitle = expectFailure(
			await createPasteForTest(guest, {
				content: 'x',
				title: 't'.repeat(PASTE_LIMITS.titleMaxLength + 1),
			}),
			422,
			API_ERROR_CODES.VALIDATION_FAILED,
		);
		expect(longTitle.issues).toContainEqual({
			path: 'title',
			code: VALIDATION_CODES.TOO_LONG,
			params: { max: PASTE_LIMITS.titleMaxLength },
		});

		const maxTitle = pasteDataFrom(
			await createPasteForTest(guest, {
				content: 'x',
				title: 't'.repeat(PASTE_LIMITS.titleMaxLength),
			}),
		);
		expect(maxTitle.title).toHaveLength(PASTE_LIMITS.titleMaxLength);

		const longSearch = expectFailure(
			await authFetch(`/api/pastes?q=${'a'.repeat(PASTE_LIMITS.searchMaxLength + 1)}`, {
				method: 'GET',
				jar: guest,
			}),
			422,
			API_ERROR_CODES.VALIDATION_FAILED,
		);
		expect(longSearch.issues).toContainEqual({
			path: 'q',
			code: VALIDATION_CODES.TOO_LONG,
			params: { max: PASTE_LIMITS.searchMaxLength },
		});

		const badJson = expectFailure(
			await authFetch('/api/pastes', {
				method: 'POST',
				jar: guest,
				rawBody: '{not-json',
			}),
			400,
			API_ERROR_CODES.INVALID_JSON,
		);
		expect(badJson.code).toBe(API_ERROR_CODES.INVALID_JSON);

		const wrongMediaType = expectFailure(
			await authFetch('/api/pastes', {
				method: 'POST',
				jar: guest,
				rawBody: JSON.stringify({ content: 'x' }),
				contentType: 'text/plain',
			}),
			415,
			API_ERROR_CODES.UNSUPPORTED_MEDIA_TYPE,
		);
		expect(wrongMediaType.code).toBe(API_ERROR_CODES.UNSUPPORTED_MEDIA_TYPE);

		const methodNotAllowed = expectFailure(
			await authFetch('/api/pastes', { method: 'PUT', jar: guest, body: {} }),
			405,
			API_ERROR_CODES.METHOD_NOT_ALLOWED,
		);
		expect(methodNotAllowed.code).toBe(API_ERROR_CODES.METHOD_NOT_ALLOWED);

		const badId = expectFailure(
			await authFetch('/api/pastes/short', { method: 'GET', jar: guest }),
			404,
			API_ERROR_CODES.PASTE_NOT_FOUND,
		);
		expect(badId.code).toBe(API_ERROR_CODES.PASTE_NOT_FOUND);

		const itemMethodNotAllowed = expectFailure(
			await authFetch(`/api/pastes/${maxTitle.id}`, {
				method: 'POST',
				jar: guest,
				body: {},
			}),
			405,
			API_ERROR_CODES.METHOD_NOT_ALLOWED,
		);
		expect(itemMethodNotAllowed.code).toBe(API_ERROR_CODES.METHOD_NOT_ALLOWED);
	});
});

describe('paste CSRF and rate limiting', () => {
	it('requires valid double-submit CSRF tokens for every paste mutation', async () => {
		const guest = await createGuestPasteJar();
		const paste = pasteDataFrom(
			await createPasteForTest(guest, { content: 'original content' }),
		);

		expectFailure(
			await createPasteForTest(guest, { content: 'missing csrf' }, {
				csrf: null,
				omitCsrfCookie: true,
			}),
			403,
			API_ERROR_CODES.CSRF_INVALID,
		);
		expectFailure(
			await createPasteForTest(guest, { content: 'wrong csrf' }, {
				csrf: 'wrong-token-value',
			}),
			403,
			API_ERROR_CODES.CSRF_INVALID,
		);
		expectFailure(
			await authFetch('/api/pastes', {
				method: 'POST',
				jar: guest,
				body: { content: 'cross origin' },
				headers: { Origin: 'https://evil.example' },
			}),
			403,
			API_ERROR_CODES.CSRF_INVALID,
		);
		expectFailure(
			await patchPasteForTest(guest, paste.id, { content: 'hijacked' }, { csrf: null, omitCsrfCookie: true }),
			403,
			API_ERROR_CODES.CSRF_INVALID,
		);
		expectFailure(
			await deletePasteForTest(guest, paste.id, { csrf: null, omitCsrfCookie: true }),
			403,
			API_ERROR_CODES.CSRF_INVALID,
		);

		const listed = await listPastesForTest(guest);
		expect(listed.data.pastes.map((item) => item.id)).toEqual([paste.id]);
		expect(pasteDataFrom(await getPasteForTest(guest, paste.id)).content).toBe(
			'original content',
		);
	});

	it('enforces per-principal create and mutate rate limits without blocking reads', async () => {
		const guest = await createGuestPasteJar();
		const guestHash = await sha256Hex(guest.get(GUEST_COOKIE_NAME) ?? '');
		const createKey = `paste_create:principal:guest:${guestHash}`;
		await seedRateLimit(
			createKey,
			'paste_create',
			PASTE_RATE_LIMITS.create.limit,
		);

		const limitedResult = await createPasteForTest(guest, {
			content: 'one too many',
		});
		const limited = expectFailure(
			limitedResult,
			429,
			API_ERROR_CODES.RATE_LIMITED,
		);
		const retryAfter = Number(limited.params?.retryAfter);
		expect(retryAfter).toBeGreaterThanOrEqual(1);
		expect(retryAfter).toBeLessThanOrEqual(PASTE_RATE_LIMITS.create.windowSeconds);
		expect(Number(limitedResult.response.headers.get('retry-after'))).toBe(retryAfter);
		expect((await listPastesForTest(guest)).data.pastes).toEqual([]);

		// Another guest principal is unaffected by the first guest's counter.
		const otherGuest = await createGuestPasteJar('203.0.113.51');
		const otherPaste = pasteDataFrom(
			await createPasteForTest(
				otherGuest,
				{ content: 'allowed' },
				{ ip: '203.0.113.51' },
			),
		);

		// Mutations use their own per-principal counter.
		await seedRateLimit(
			`paste_mutate:principal:guest:${guestHash}`,
			'paste_mutate',
			PASTE_RATE_LIMITS.mutate.limit,
		);
		const mutateLimitedResult = await patchPasteForTest(guest, otherPaste.id, {
			content: 'nope',
		});
		const mutateLimited = expectFailure(
			mutateLimitedResult,
			429,
			API_ERROR_CODES.RATE_LIMITED,
		);
		expect(Number(mutateLimited.params?.retryAfter)).toBeGreaterThanOrEqual(1);
		expect(
			Number(mutateLimitedResult.response.headers.get('retry-after')),
		).toBeGreaterThanOrEqual(1);
		const deleteLimited = expectFailure(
			await deletePasteForTest(guest, otherPaste.id),
			429,
			API_ERROR_CODES.RATE_LIMITED,
		);
		expect(Number(deleteLimited.params?.retryAfter)).toBeGreaterThanOrEqual(1);

		// Reads are never rate-limited.
		const read = await getPasteForTest(otherGuest, otherPaste.id);
		expect(pasteDataFrom(read).content).toBe('allowed');
		const list = await listPastesForTest(otherGuest);
		expect(list.data.pastes).toHaveLength(1);
	});
});
