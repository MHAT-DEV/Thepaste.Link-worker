/**
 * Trusted Types support for the only application-controlled script sink:
 * non-executable JSON-LD metadata elements. The policy name is allow-listed in
 * the CSP and the input must parse as a JSON-LD object or array.
 */

interface TrustedTypePolicy {
	createScript(input: string): unknown;
}

interface TrustedTypePolicyFactory {
	createPolicy(
		name: string,
		rules: { createScript?: (input: string) => string },
	): TrustedTypePolicy;
}

interface TrustedTypesGlobal {
	trustedTypes?: TrustedTypePolicyFactory;
}

export const JSON_LD_POLICY_NAME = 'thepaste-jsonld';

let policy: TrustedTypePolicy | null | undefined;

function isJsonLd(value: unknown): boolean {
	if (Array.isArray(value)) {
		return value.every((entry) => typeof entry === 'object' && entry !== null);
	}
	return typeof value === 'object' && value !== null && '@context' in value;
}

function getPolicy(): TrustedTypePolicy | null {
	if (policy !== undefined) return policy;
	const factory = (globalThis as TrustedTypesGlobal).trustedTypes;
	if (!factory) {
		policy = null;
		return null;
	}
	policy = factory.createPolicy(JSON_LD_POLICY_NAME, {
		createScript(input: string): string {
			const parsed: unknown = JSON.parse(input);
			if (!isJsonLd(parsed)) {
				throw new TypeError('Refusing to create a non-JSON-LD script.');
			}
			return input;
		},
	});
	return policy;
}

/**
 * Returns a TrustedScript when Trusted Types is available and a plain string
 * otherwise. Callers still assign this only to `application/ld+json` scripts.
 */
export function createJsonLdScriptText(json: string): string {
	const active = getPolicy();
	return active ? (active.createScript(json) as string) : json;
}
