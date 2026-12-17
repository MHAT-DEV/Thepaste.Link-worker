import { SHORT_CODE_ALPHABET, SHORT_CODE_LENGTH } from '../../src/shared/links';
import { generateRandomBytes } from '../auth/tokens';

/**
 * Generates a cryptographically random short code using rejection sampling so
 * every character in the alphabet has the same probability.
 */
export function generateShortCode(length = SHORT_CODE_LENGTH): string {
	const alphabetLength = SHORT_CODE_ALPHABET.length;
	const maxByte = 256 - (256 % alphabetLength);
	let code = '';

	while (code.length < length) {
		const bytes = generateRandomBytes(Math.max(8, (length - code.length) * 2));
		for (const byte of bytes) {
			if (byte >= maxByte) continue;
			code += SHORT_CODE_ALPHABET[byte % alphabetLength];
			if (code.length === length) break;
		}
	}

	return code;
}
