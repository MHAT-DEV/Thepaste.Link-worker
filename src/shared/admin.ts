/** Shared administrator contract. Credentials are intentionally not part of it. */

import { isMemberTier, type MemberTier } from './membership';

export const ADMIN_ROLE = 'admin';
export const ADMIN_USER_SEARCH_MAX_LENGTH = 100;
export const ADMIN_MEMBERSHIP_ACTIONS = ['promote', 'demote'] as const;
export type AdminMembershipAction = (typeof ADMIN_MEMBERSHIP_ACTIONS)[number];
export const ADMIN_BOOTSTRAP_HEADER = 'X-Admin-Bootstrap-Secret';
export const ADMIN_RATE_LIMITS = {
	bootstrapClaim: { limit: 5, windowSeconds: 15 * 60 },
	roleChange: { limit: 60, windowSeconds: 15 * 60 },
} as const;

export interface AdminBootstrapStatus {
	initialized: boolean;
	credentialPending: boolean;
	claimed: boolean;
}

export interface AdminStatusData {
	role: typeof ADMIN_ROLE;
	mustChangePassword: boolean;
	bootstrap: AdminBootstrapStatus;
}

export interface AdminUserSummary {
	id: string;
	username: string;
	email: string;
	membership: MemberTier;
	isSelf: boolean;
	createdAt: string;
}

export interface AdminUserListData {
	users: AdminUserSummary[];
	query: string;
}

export interface AdminMembershipUpdateData {
	userId: string;
	membership: MemberTier;
	changed: boolean;
}

export interface AdminAuditEvent {
	id: string;
	eventType: string;
	actorUsername: string | null;
	targetUsername: string | null;
	details: string | null;
	createdAt: string;
}

export interface AdminAuditListData {
	events: AdminAuditEvent[];
}

export function isAdminAuditListData(value: unknown): value is AdminAuditListData {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const events = (value as Record<string, unknown>).events;
	return (
		Array.isArray(events) &&
		events.every((entry) => {
			if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return false;
			const event = entry as Record<string, unknown>;
			return (
				typeof event.id === 'string' &&
				typeof event.eventType === 'string' &&
				(event.actorUsername === null || typeof event.actorUsername === 'string') &&
				(event.targetUsername === null || typeof event.targetUsername === 'string') &&
				(event.details === null || typeof event.details === 'string') &&
				typeof event.createdAt === 'string'
			);
		})
	);
}

export function isAdminMembershipAction(value: unknown): value is AdminMembershipAction {
	return typeof value === 'string' && (ADMIN_MEMBERSHIP_ACTIONS as readonly string[]).includes(value);
}

export function isAdminUserListData(value: unknown): value is AdminUserListData {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const record = value as Record<string, unknown>;
	if (typeof record.query !== 'string' || !Array.isArray(record.users)) return false;
	return record.users.every((entry) => {
		if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return false;
		const user = entry as Record<string, unknown>;
		return (
			typeof user.id === 'string' &&
			typeof user.username === 'string' &&
			typeof user.email === 'string' &&
			isMemberTier(user.membership) &&
			typeof user.isSelf === 'boolean' &&
			typeof user.createdAt === 'string'
		);
	});
}

export function isAdminMembershipUpdateData(value: unknown): value is AdminMembershipUpdateData {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const record = value as Record<string, unknown>;
	return (
		typeof record.userId === 'string' &&
		isMemberTier(record.membership) &&
		typeof record.changed === 'boolean'
	);
}

export function isAdminStatusData(value: unknown): value is AdminStatusData {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const record = value as Record<string, unknown>;
	const bootstrap = record.bootstrap;
	if (record.role !== ADMIN_ROLE || typeof record.mustChangePassword !== 'boolean') return false;
	if (typeof bootstrap !== 'object' || bootstrap === null || Array.isArray(bootstrap)) {
		return false;
	}
	const status = bootstrap as Record<string, unknown>;
	return (
		typeof status.initialized === 'boolean' &&
		typeof status.credentialPending === 'boolean' &&
		typeof status.claimed === 'boolean'
	);
}
