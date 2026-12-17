import { base64UrlToBytes, bytesToBase64Url, generateRandomBytes, timingSafeEqualBytes } from './tokens';

/**
 * Password hashing uses Web Crypto PBKDF2-HMAC-SHA-256 with a random 128-bit
 * salt and a 256-bit derived key.
 *
 * Cloudflare Workers production enforces a hard PBKDF2 iteration ceiling of
 * 100,000 (higher counts throw NotSupportedError). The iteration count and
 * algorithm are stored in each hash string so future platform/algorithm
 * upgrades can verify old hashes and rehash on a later login.
 */
export const PASSWORD_HASH_ALGORITHM = 'pbkdf2_sha256';
export const PASSWORD_HASH_ITERATIONS = 100_000;
export const WORKERS_MAX_PBKDF2_ITERATIONS = 100_000;
export const PASSWORD_SALT_BYTES = 16;
export const PASSWORD_HASH_BYTES = 32;

const encoder = new TextEncoder();

export interface ParsedPasswordHash {
	algorithm: string;
	iterations: number;
	salt: Uint8Array;
	hash: Uint8Array;
}

async function derivePasswordBits(
	password: string,
	salt: Uint8Array,
	iterations: number,
	outputBytes: number,
): Promise<Uint8Array> {
	const keyMaterial = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, [
		'deriveBits',
	]);
	const bits = await crypto.subtle.deriveBits(
		{
			name: 'PBKDF2',
			hash: 'SHA-256',
			salt,
			iterations,
		},
		keyMaterial,
		outputBytes * 8,
	);
	return new Uint8Array(bits);
}

export async function hashPassword(password: string): Promise<string> {
	const salt = generateRandomBytes(PASSWORD_SALT_BYTES);
	const derived = await derivePasswordBits(password, salt, PASSWORD_HASH_ITERATIONS, PASSWORD_HASH_BYTES);
	return [
		PASSWORD_HASH_ALGORITHM,
		String(PASSWORD_HASH_ITERATIONS),
		bytesToBase64Url(salt),
		bytesToBase64Url(derived),
	].join('$');
}

export function parsePasswordHash(stored: string): ParsedPasswordHash | null {
	const parts = stored.split('$');
	if (parts.length !== 4) return null;
	const [algorithm, iterationsText, saltText, hashText] = parts;
	if (algorithm !== PASSWORD_HASH_ALGORITHM) return null;
	if (!/^\d+$/.test(iterationsText)) return null;
	const iterations = Number(iterationsText);
	if (
		!Number.isSafeInteger(iterations) ||
		iterations < 1_000 ||
		iterations > WORKERS_MAX_PBKDF2_ITERATIONS
	) {
		return null;
	}
	const salt = base64UrlToBytes(saltText ?? '');
	const hash = base64UrlToBytes(hashText ?? '');
	if (!salt || !hash || salt.length < PASSWORD_SALT_BYTES || hash.length !== PASSWORD_HASH_BYTES) {
		return null;
	}
	return { algorithm, iterations, salt, hash };
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
	const parsed = parsePasswordHash(stored);
	if (!parsed) return false;
	try {
		const candidate = await derivePasswordBits(password, parsed.salt, parsed.iterations, parsed.hash.length);
		return timingSafeEqualBytes(candidate, parsed.hash);
	} catch {
		return false;
	}
}

export function needsPasswordRehash(stored: string): boolean {
	const parsed = parsePasswordHash(stored);
	return (
		parsed === null ||
		parsed.algorithm !== PASSWORD_HASH_ALGORITHM ||
		parsed.iterations < PASSWORD_HASH_ITERATIONS
	);
}
