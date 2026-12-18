/**
 * Small Web Crypto helpers for opaque tokens, hashes, and constant-time
 * comparisons. Uses only Workers-native APIs (crypto.getRandomValues,
 * crypto.subtle.digest, and TextEncoder).
 */

const encoder = new TextEncoder();
const BASE64URL_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export function bytesToHex(bytes: Uint8Array): string {
	let output = '';
	for (const byte of bytes) {
		output += byte.toString(16).padStart(2, '0');
	}
	return output;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
	let output = '';
	for (let index = 0; index < bytes.length; index += 3) {
		const byteOne = bytes[index] ?? 0;
		const byteTwo = bytes[index + 1];
		const byteThree = bytes[index + 2];
		output += BASE64URL_ALPHABET[byteOne >> 2];
		output += BASE64URL_ALPHABET[((byteOne & 0x03) << 4) | ((byteTwo ?? 0) >> 4)];
		if (byteTwo !== undefined) {
			output += BASE64URL_ALPHABET[((byteTwo & 0x0f) << 2) | ((byteThree ?? 0) >> 6)];
		}
		if (byteThree !== undefined) {
			output += BASE64URL_ALPHABET[byteThree & 0x3f];
		}
	}
	return output;
}

export function base64UrlToBytes(value: string): Uint8Array | null {
	if (value.length === 0) return null;
	const padding = value.length % 4;
	if (padding === 1) return null;
	const padded = value + '='.repeat(padding === 0 ? 0 : 4 - padding);
	let binary: string;
	try {
		binary = atob(padded.replace(/-/g, '+').replace(/_/g, '/'));
	} catch {
		return null;
	}
	const bytes = new Uint8Array(binary.length);
	for (let index = 0; index < binary.length; index += 1) {
		bytes[index] = binary.charCodeAt(index);
	}
	return bytes;
}

export function generateRandomBytes(length: number): Uint8Array {
	const bytes = new Uint8Array(length);
	crypto.getRandomValues(bytes);
	return bytes;
}

export function generateToken(byteLength = 32): string {
	return bytesToBase64Url(generateRandomBytes(byteLength));
}

export async function sha256Hex(value: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
	return bytesToHex(new Uint8Array(digest));
}

/**
 * Keyed pseudonym for network signals. Callers must pass the raw address only
 * in memory and persist the returned digest, never the input.
 */
export async function hmacSha256Hex(secret: string, value: string): Promise<string> {
	const key = await crypto.subtle.importKey(
		'raw',
		encoder.encode(secret),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign'],
	);
	const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(value));
	return bytesToHex(new Uint8Array(signature));
}

/**
 * Constant-time comparison for two equal-purpose byte buffers. Length
 * differences are incorporated into the result instead of returning early.
 */
export function timingSafeEqualBytes(left: Uint8Array, right: Uint8Array): boolean {
	const maxLength = Math.max(left.length, right.length);
	let difference = left.length ^ right.length;
	for (let index = 0; index < maxLength; index += 1) {
		difference |= (left[index] ?? 0) ^ (right[index] ?? 0);
	}
	return difference === 0;
}

export function timingSafeEqualString(left: string, right: string): boolean {
	return timingSafeEqualBytes(encoder.encode(left), encoder.encode(right));
}
