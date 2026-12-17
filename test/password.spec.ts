import { describe, expect, it } from 'vitest';
import {
	hashPassword,
	needsPasswordRehash,
	parsePasswordHash,
	PASSWORD_HASH_ALGORITHM,
	PASSWORD_HASH_BYTES,
	PASSWORD_HASH_ITERATIONS,
	PASSWORD_SALT_BYTES,
	verifyPassword,
	WORKERS_MAX_PBKDF2_ITERATIONS,
} from '../worker/auth/password';
import {
	base64UrlToBytes,
	bytesToBase64Url,
	generateRandomBytes,
	generateToken,
	sha256Hex,
	timingSafeEqualBytes,
	timingSafeEqualString,
} from '../worker/auth/tokens';

describe('password hashing', () => {
	it('uses a Workers-compatible PBKDF2 configuration with a stored algorithm format', async () => {
		expect(PASSWORD_HASH_ALGORITHM).toBe('pbkdf2_sha256');
		expect(PASSWORD_HASH_ITERATIONS).toBe(100_000);
		expect(WORKERS_MAX_PBKDF2_ITERATIONS).toBe(100_000);
		expect(PASSWORD_HASH_ITERATIONS).toBeLessThanOrEqual(WORKERS_MAX_PBKDF2_ITERATIONS);

		const password = 'correct horse battery staple';
		const hash = await hashPassword(password);
		expect(hash).not.toContain(password);
		expect(hash.startsWith('pbkdf2_sha256$100000$')).toBe(true);
		const parsed = parsePasswordHash(hash);
		expect(parsed).not.toBeNull();
		expect(parsed?.algorithm).toBe(PASSWORD_HASH_ALGORITHM);
		expect(parsed?.iterations).toBe(PASSWORD_HASH_ITERATIONS);
		expect(parsed?.salt.length).toBe(PASSWORD_SALT_BYTES);
		expect(parsed?.hash.length).toBe(PASSWORD_HASH_BYTES);
	});

	it('salts each hash and verifies only the original password', async () => {
		const password = 'another good passphrase';
		const first = await hashPassword(password);
		const second = await hashPassword(password);
		expect(first).not.toBe(second);

		await expect(verifyPassword(password, first)).resolves.toBe(true);
		await expect(verifyPassword(password, second)).resolves.toBe(true);
		await expect(verifyPassword('wrong password', first)).resolves.toBe(false);
		await expect(verifyPassword(`${password} `, first)).resolves.toBe(false);
	});

	it('rejects malformed hashes and iteration counts above the Workers cap', async () => {
		const valid = await hashPassword('valid password 123');
		const parts = valid.split('$');

		expect(parsePasswordHash(valid)).not.toBeNull();
		expect(parsePasswordHash('not-a-hash')).toBeNull();
		expect(parsePasswordHash('pbkdf2_sha256$100000$onlythree')).toBeNull();
		expect(parsePasswordHash(['pbkdf2_sha256', '100000', '', parts[3]].join('$'))).toBeNull();
		expect(parsePasswordHash(['pbkdf2_sha256', '100000', parts[2], ''].join('$'))).toBeNull();
		expect(parsePasswordHash(parts.map((part, index) => (index === 0 ? 'scrypt' : part)).join('$'))).toBeNull();
		expect(parsePasswordHash(parts.map((part, index) => (index === 1 ? '999' : part)).join('$'))).toBeNull();
		expect(parsePasswordHash(parts.map((part, index) => (index === 1 ? '1000000' : part)).join('$'))).toBeNull();
		expect(parsePasswordHash(parts.map((part, index) => (index === 1 ? 'abc' : part)).join('$'))).toBeNull();
		expect(parsePasswordHash(parts.map((part, index) => (index === 2 ? 'bad!' : part)).join('$'))).toBeNull();
		expect(parsePasswordHash(parts.map((part, index) => (index === 3 ? 'AAAA' : part)).join('$'))).toBeNull();

		await expect(verifyPassword('valid password 123', 'garbage')).resolves.toBe(false);
		await expect(
			verifyPassword('valid password 123', parts.map((part, index) => (index === 1 ? '1000000' : part)).join('$')),
		).resolves.toBe(false);

		expect(needsPasswordRehash(valid)).toBe(false);
		expect(needsPasswordRehash('garbage')).toBe(true);
		expect(
			needsPasswordRehash(parts.map((part, index) => (index === 1 ? '1000' : part)).join('$')),
		).toBe(true);
	});
});

describe('token and encoding helpers', () => {
	it('generates unique cryptographically random tokens and hashes them deterministically', async () => {
		const first = generateToken(32);
		const second = generateToken(32);
		expect(first).not.toBe(second);
		expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
		expect(generateRandomBytes(16).length).toBe(16);

		const firstHash = await sha256Hex(first);
		const secondHash = await sha256Hex(first);
		expect(firstHash).toHaveLength(64);
		expect(firstHash).toBe(secondHash);
		expect(firstHash).not.toBe(first);
	});

	it('round-trips base64url bytes and rejects malformed input', () => {
		const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 253, 254, 255]);
		const encoded = bytesToBase64Url(bytes);
		expect(base64UrlToBytes(encoded)).toEqual(bytes);
		expect(base64UrlToBytes('')).toBeNull();
		expect(base64UrlToBytes('A')).toBeNull();
		expect(base64UrlToBytes('!!!!')).toBeNull();
	});

	it('compares strings and bytes in constant time without early length exit', () => {
		expect(timingSafeEqualString('same-token', 'same-token')).toBe(true);
		expect(timingSafeEqualString('same-token', 'same-tokeN')).toBe(false);
		expect(timingSafeEqualString('short', 'longer-value')).toBe(false);
		expect(timingSafeEqualBytes(new Uint8Array([1, 2]), new Uint8Array([1, 2]))).toBe(true);
		expect(timingSafeEqualBytes(new Uint8Array([1, 2]), new Uint8Array([1, 3]))).toBe(false);
		expect(timingSafeEqualBytes(new Uint8Array([1]), new Uint8Array([1, 0]))).toBe(false);
	});
});
