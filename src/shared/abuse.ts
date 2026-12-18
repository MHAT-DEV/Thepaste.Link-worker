/**
 * Shared anti-abuse constants for guest identity issuance and risk decisions.
 * Limits are free-tier only: there are no plans, billing, or paid overrides.
 */

export const GUEST_IDENTITY_RATE_LIMITS = {
	/** Per HMAC IP key. */
	ip: { limit: 30, windowSeconds: 15 * 60 },
	/** Per HMAC network key; currently the same address family signal. */
	network: { limit: 60, windowSeconds: 15 * 60 },
} as const;

export const GUEST_RESET_WINDOW_SECONDS = 5 * 60;
export const GUEST_RESTRICTION_SECONDS = 15 * 60;
export const GUEST_CHURN_WINDOW_SECONDS = 15 * 60;
export const GUEST_CHURN_IDENTITY_THRESHOLD = 5;

/** Header used only when a Turnstile secret is configured server-side. */
export const TURNSTILE_RESPONSE_HEADER = 'CF-Turnstile-Response';

/** Operational retention target for abuse_events; cleanup is a scheduled job. */
export const ABUSE_EVENT_RETENTION_DAYS = 90;
