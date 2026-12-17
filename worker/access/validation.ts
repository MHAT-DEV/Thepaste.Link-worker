import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../../src/shared/password';
import { VALIDATION_CODES, type ValidationCollector } from '../http/validation';

/**
 * Reads an optional `password` field. Omitted means "leave unchanged"; a
 * present value must be a non-empty string within the password bounds.
 * Removing protection uses the explicit `clearPassword: true` flag so an
 * empty string can never silently disable a password.
 */
export function readOptionalPassword(
	source: Record<string, unknown>,
	collector: ValidationCollector,
	path = 'password',
): string | undefined {
	if (!Object.hasOwn(source, 'password')) return undefined;
	const raw = source.password;
	if (typeof raw !== 'string') {
		collector.add(path, VALIDATION_CODES.TYPE);
		return undefined;
	}
	if (raw.length < PASSWORD_MIN_LENGTH) {
		collector.add(path, VALIDATION_CODES.TOO_SHORT, { min: PASSWORD_MIN_LENGTH });
		return undefined;
	}
	if (raw.length > PASSWORD_MAX_LENGTH) {
		collector.add(path, VALIDATION_CODES.TOO_LONG, { max: PASSWORD_MAX_LENGTH });
		return undefined;
	}
	return raw;
}

export function readClearPasswordFlag(
	source: Record<string, unknown>,
	collector: ValidationCollector,
): boolean | undefined {
	if (!Object.hasOwn(source, 'clearPassword')) return undefined;
	const raw = source.clearPassword;
	if (typeof raw !== 'boolean') {
		collector.add('clearPassword', VALIDATION_CODES.TYPE);
		return undefined;
	}
	return raw;
}
