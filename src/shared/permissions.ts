/**
 * Central permission catalog. The Worker checks these permissions with the
 * authenticated session's server-side membership tier; the dashboard uses the
 * same catalog only to decide what to render.
 */

import type { MemberTier } from './membership';

export const PERMISSIONS = {
	dashboardRead: 'dashboard.read',
	linksRead: 'links.read',
	linksManage: 'links.manage',
	pastesRead: 'pastes.read',
	pastesManage: 'pastes.manage',
	bioRead: 'bio.read',
	bioManage: 'bio.manage',
	feedbackRead: 'feedback.read',
	feedbackSubmit: 'feedback.submit',
	feedbackManage: 'feedback.manage',
	moderationRead: 'moderation.read',
	moderationReview: 'moderation.review',
	moderationManage: 'moderation.manage',
	threatsRead: 'threats.read',
	threatsManage: 'threats.manage',
	abuseRead: 'abuse.read',
	abuseManage: 'abuse.manage',
	usersRead: 'users.read',
	usersManageRoles: 'users.manage_roles',
	usersSuspend: 'users.suspend',
	adsRead: 'ads.read',
	adsManage: 'ads.manage',
	docsManage: 'docs.manage',
	systemRead: 'system.read',
	systemManage: 'system.manage',
	auditRead: 'audit.read',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

const FREE_PERMISSIONS: readonly Permission[] = [
	PERMISSIONS.dashboardRead,
	PERMISSIONS.linksRead,
	PERMISSIONS.linksManage,
	PERMISSIONS.pastesRead,
	PERMISSIONS.pastesManage,
	PERMISSIONS.bioRead,
	PERMISSIONS.bioManage,
	PERMISSIONS.feedbackRead,
	PERMISSIONS.feedbackSubmit,
];

const MOD_PERMISSIONS: readonly Permission[] = [
	...FREE_PERMISSIONS,
	PERMISSIONS.moderationRead,
	PERMISSIONS.moderationReview,
	PERMISSIONS.threatsRead,
	PERMISSIONS.abuseRead,
	PERMISSIONS.feedbackManage,
];

const ADMIN_PERMISSIONS: readonly Permission[] = [
	...MOD_PERMISSIONS,
	PERMISSIONS.usersRead,
	PERMISSIONS.usersManageRoles,
	PERMISSIONS.usersSuspend,
	PERMISSIONS.moderationManage,
	PERMISSIONS.threatsManage,
	PERMISSIONS.abuseManage,
	PERMISSIONS.adsRead,
	PERMISSIONS.adsManage,
	PERMISSIONS.docsManage,
	PERMISSIONS.systemRead,
	PERMISSIONS.systemManage,
	PERMISSIONS.auditRead,
];

export const TIER_PERMISSIONS: Record<MemberTier, readonly Permission[]> = {
	free: FREE_PERMISSIONS,
	mod: MOD_PERMISSIONS,
	admin: ADMIN_PERMISSIONS,
};

/** Deny by default. Only the server-derived tier list grants access. */
export function hasPermission(tier: MemberTier, permission: Permission): boolean {
	return TIER_PERMISSIONS[tier].includes(permission);
}
