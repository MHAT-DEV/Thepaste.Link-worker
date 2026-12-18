import {
	base64UrlToBytes,
	bytesToBase64Url,
	generateRandomBytes,
} from '../auth/tokens';

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const KEY_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const ADDITIONAL_DATA = encoder.encode('thepaste-admin-bootstrap-v1');

export interface AdminCredentialEnvelope {
	ciphertext: string;
	iv: string;
	salt: string;
}

export interface GeneratedAdminCredentials {
	username: string;
	email: string;
	password: string;
}

async function deriveBootstrapKey(secret: string, salt: Uint8Array): Promise<CryptoKey> {
	const material = await crypto.subtle.importKey(
		'raw',
		encoder.encode(secret),
		'PBKDF2',
		false,
		['deriveKey'],
	);
	return crypto.subtle.deriveKey(
		{
			name: 'PBKDF2',
			hash: 'SHA-256',
			salt,
			iterations: KEY_ITERATIONS,
		},
		material,
		{ name: 'AES-GCM', length: 256 },
		false,
		['encrypt', 'decrypt'],
	);
}

export async function encryptAdminCredentials(
	secret: string,
	credentials: GeneratedAdminCredentials,
): Promise<AdminCredentialEnvelope> {
	const salt = generateRandomBytes(SALT_BYTES);
	const iv = generateRandomBytes(IV_BYTES);
	const key = await deriveBootstrapKey(secret, salt);
	const ciphertext = await crypto.subtle.encrypt(
		{ name: 'AES-GCM', iv, additionalData: ADDITIONAL_DATA },
		key,
		encoder.encode(JSON.stringify(credentials)),
	);
	return {
		ciphertext: bytesToBase64Url(new Uint8Array(ciphertext)),
		iv: bytesToBase64Url(iv),
		salt: bytesToBase64Url(salt),
	};
}

export async function decryptAdminCredentials(
	secret: string,
	envelope: AdminCredentialEnvelope,
): Promise<GeneratedAdminCredentials | null> {
	const salt = base64UrlToBytes(envelope.salt);
	const iv = base64UrlToBytes(envelope.iv);
	const ciphertext = base64UrlToBytes(envelope.ciphertext);
	if (!salt || !iv || !ciphertext) return null;
	try {
		const key = await deriveBootstrapKey(secret, salt);
		const plaintext = await crypto.subtle.decrypt(
			{ name: 'AES-GCM', iv, additionalData: ADDITIONAL_DATA },
			key,
			ciphertext,
		);
		const parsed = JSON.parse(decoder.decode(plaintext)) as Record<string, unknown>;
		if (
			typeof parsed.username !== 'string' ||
			typeof parsed.email !== 'string' ||
			typeof parsed.password !== 'string'
		) {
			return null;
		}
		return { username: parsed.username, email: parsed.email, password: parsed.password };
	} catch {
		return null;
	}
}
