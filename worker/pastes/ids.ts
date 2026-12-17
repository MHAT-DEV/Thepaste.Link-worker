import { PASTE_ID_ALPHABET, PASTE_LIMITS } from '../../src/shared/pastes';

const ALPHABET_LENGTH = PASTE_ID_ALPHABET.length;
const UNBIASED_LIMIT = Math.floor(256 / ALPHABET_LENGTH) * ALPHABET_LENGTH;

/**
 * Generates an unpredictable, URL-safe paste id using cryptographically
 * random bytes. Rejection sampling keeps the base62 distribution uniform.
 */
export function generatePasteId(length: number = PASTE_LIMITS.idLength): string {
	const targetLength = Math.max(PASTE_LIMITS.idMinLength, Math.min(length, PASTE_LIMITS.idMaxLength));
	let result = '';
	const buffer = new Uint8Array(targetLength * 2);
	while (result.length < targetLength) {
		crypto.getRandomValues(buffer);
		for (const byte of buffer) {
			if (byte >= UNBIASED_LIMIT) continue;
			result += PASTE_ID_ALPHABET[byte % ALPHABET_LENGTH];
			if (result.length === targetLength) break;
		}
	}
	return result;
}
