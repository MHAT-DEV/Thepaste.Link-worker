import { getClientAddress } from '../auth/rateLimit';
import { hmacSha256Hex } from '../auth/tokens';

/**
 * Optional deployment secret. When it is absent the keyed hash still avoids
 * storing raw addresses, but production should set ABUSE_HMAC_SECRET so the
 * pseudonyms cannot be recomputed from the public IP space.
 */
const FALLBACK_HMAC_SECRET = 'thepaste-abuse-hmac-v1';

interface AbuseEnvironment {
	ABUSE_HMAC_SECRET?: string;
	TURNSTILE_SECRET_KEY?: string;
}

export interface RequestSignals {
	/** HMAC of the full client address, used for per-IP rate limits. */
	ipKey: string;
	/** HMAC of the enclosing /24 (IPv4) or /64 (IPv6), used for churn signals. */
	networkKey: string;
}

export function abuseHmacSecret(env?: Env): string {
	const value = (env as (Env & AbuseEnvironment) | undefined)?.ABUSE_HMAC_SECRET?.trim();
	return value && value.length > 0 ? value : FALLBACK_HMAC_SECRET;
}

export function turnstileSecret(env?: Env): string | null {
	const value = (env as (Env & AbuseEnvironment) | undefined)?.TURNSTILE_SECRET_KEY?.trim();
	return value && value.length > 0 ? value : null;
}

/** Groups an address into a coarse network without persisting the address. */
export function normalizeNetworkAddress(rawAddress: string): string {
	const address = rawAddress.trim().toLowerCase();
	if (address.length === 0 || address === 'unknown') return 'unknown';

	const embeddedIpv4 = address.includes('.') ? address.slice(address.lastIndexOf(':') + 1) : '';
	if (embeddedIpv4) {
		const parts = embeddedIpv4.split('.');
		if (parts.length === 4 && parts.every((part) => /^\d{1,3}$/.test(part))) {
			return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
		}
	}

	if (address.includes(':')) {
		const plain = address.replace(/^\[|\]$/g, '').split('%', 1)[0] ?? '';
		const [head = '', tail] = plain.split('::');
		const headParts = head.length > 0 ? head.split(':') : [];
		const tailParts = tail !== undefined && tail.length > 0 ? tail.split(':') : [];
		const missing = Math.max(0, 8 - headParts.length - tailParts.length);
		const hextets = [
			...headParts,
			...Array.from({ length: tail !== undefined ? missing : 0 }, () => '0'),
			...tailParts,
		].map((hextet) => (Number.parseInt(hextet || '0', 16) || 0).toString(16));
		if (hextets.length === 8) {
			return `${hextets.slice(0, 4).join(':')}::/64`;
		}
		return 'ipv6/64';
	}

	const parts = address.split('.');
	if (parts.length === 4 && parts.every((part) => /^\d{1,3}$/.test(part))) {
		return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
	}
	return 'unknown';
}

export async function deriveRequestSignals(
	request: Request,
	env?: Env,
): Promise<RequestSignals> {
	const address = getClientAddress(request);
	const secret = abuseHmacSecret(env);
	const [ipKey, networkKey] = await Promise.all([
		hmacSha256Hex(secret, `ip:${address}`),
		hmacSha256Hex(secret, `network:${normalizeNetworkAddress(address)}`),
	]);
	return { ipKey, networkKey };
}
