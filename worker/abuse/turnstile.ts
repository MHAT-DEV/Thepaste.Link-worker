import { TURNSTILE_RESPONSE_HEADER } from '../../src/shared/abuse';
import { getClientAddress } from '../auth/rateLimit';
import { turnstileSecret } from './signals';

const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/**
 * Optional challenge verification. It is active only when the deployment has a
 * TURNSTILE_SECRET_KEY and the caller supplies a response token. Without both,
 * the normal risk restriction applies.
 */
export async function verifyTurnstile(request: Request, env: Env): Promise<boolean> {
	const secret = turnstileSecret(env);
	const token = request.headers.get(TURNSTILE_RESPONSE_HEADER)?.trim();
	if (!secret || !token) return false;

	try {
		const form = new FormData();
		form.set('secret', secret);
		form.set('response', token);
		form.set('remoteip', getClientAddress(request));
		const response = await fetch(TURNSTILE_VERIFY_URL, { method: 'POST', body: form });
		if (!response.ok) return false;
		const result = (await response.json()) as { success?: unknown };
		return result.success === true;
	} catch {
		return false;
	}
}
