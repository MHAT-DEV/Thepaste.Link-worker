/** Shared contract for appeals, dispute resolution, and reviewer workflows. */

export const APPEAL_TYPES = ['service_user', 'domain_owner'] as const;
export type AppealType = (typeof APPEAL_TYPES)[number];

export const APPEAL_CATEGORIES = [
	'FALSE_POSITIVE',
	'INCORRECT_SECURITY_WARNING',
	'COUNTRY_POLICY_DECISION',
	'OUTDATED_THREAT',
	'ENFORCEMENT_DISPUTE',
	'DOMAIN_ENFORCEMENT',
] as const;
export type AppealCategory = (typeof APPEAL_CATEGORIES)[number];

export const SERVICE_USER_APPEAL_CATEGORIES = APPEAL_CATEGORIES.filter(
	(category) => category !== 'DOMAIN_ENFORCEMENT',
);

export const REVIEWER_APPEAL_ROLES = ['reviewer', 'admin'] as const;
export type ReviewerRole = (typeof REVIEWER_APPEAL_ROLES)[number];

export const APPEAL_STATUSES = [
	'SUBMITTED',
	'PENDING_VERIFICATION',
	'UNDER_REVIEW',
	'NEED_MORE_INFO',
	'ACCEPTED',
	'PARTIALLY_ACCEPTED',
	'REJECTED',
	'CLOSED',
	'DUPLICATE',
	'WITHDRAWN',
] as const;
export type AppealStatus = (typeof APPEAL_STATUSES)[number];

export const APPEAL_DECISION_STATUSES = [
	'ACCEPTED',
	'PARTIALLY_ACCEPTED',
	'REJECTED',
] as const;
export type AppealDecisionStatus = (typeof APPEAL_DECISION_STATUSES)[number];

export const APPEAL_TERMINAL_DECISION_STATUSES = new Set<AppealStatus>([
	'ACCEPTED',
	'PARTIALLY_ACCEPTED',
	'REJECTED',
]);

export const APPEAL_WITHDRAWABLE_STATUSES = new Set<AppealStatus>([
	'SUBMITTED',
	'PENDING_VERIFICATION',
	'UNDER_REVIEW',
	'NEED_MORE_INFO',
]);

export const APPEAL_SCOPE_TYPES = [
	'GLOBAL',
	'COUNTRY',
	'POLICY_GROUP',
	'RESOURCE_ENFORCEMENT',
] as const;
export type AppealScopeType = (typeof APPEAL_SCOPE_TYPES)[number];

export const ENFORCEMENT_CLASSIFICATIONS = [
	'BLOCK',
	'HIGH_RISK',
	'POLICY_BLOCK',
	'SUSPENDED',
] as const;
export type EnforcementClassification = (typeof ENFORCEMENT_CLASSIFICATIONS)[number];

export const ENFORCEMENT_CHANGE_ACTIONS = ['KEEP', 'REMOVE'] as const;
export type EnforcementChangeAction = (typeof ENFORCEMENT_CHANGE_ACTIONS)[number];

export const APPEAL_LIMITS = {
	explanationMax: 4000,
	subjectMax: 512,
	contactEmailMax: 320,
	domainMax: 253,
	evidenceMaxCount: 5,
	evidenceMaxLength: 1000,
	scopesMaxCount: 8,
	decisionReasonMax: 4000,
	countriesMaxCount: 32,
	policiesMaxCount: 32,
	enforcementChangesMaxCount: 32,
} as const;

export const APPEAL_RATE_LIMITS = {
	userSubmit: { limit: 10, windowSeconds: 60 * 60 },
	domainSubmit: { limit: 5, windowSeconds: 60 * 60 },
	statusLookup: { limit: 30, windowSeconds: 15 * 60 },
	withdraw: { limit: 10, windowSeconds: 60 * 60 },
	domainVerify: { limit: 20, windowSeconds: 60 * 60 },
	reviewerMutation: { limit: 200, windowSeconds: 60 * 60 },
} as const;

export interface AppealScope {
	type: AppealScopeType;
	value?: string;
}

export function scopeKey(scope: AppealScope): string {
	return `${scope.type}:${scope.value ?? ''}`;
}

export interface EnforcementChange {
	classification: EnforcementClassification;
	action: EnforcementChangeAction;
	scope: AppealScope;
	reason: string;
}

export interface AppealDecisionData {
	decision: AppealDecisionStatus;
	reason: string;
	affectedScopes: AppealScope[];
	countries: string[];
	policies: string[];
	enforcementChanges: EnforcementChange[];
	decidedAt: string;
}

export interface AppealSubmissionResult {
	reference: string;
	status: AppealStatus;
	createdAt: string;
	verification?: {
		method: 'dns_txt';
		recordName: string;
		recordValue: string;
	};
}

export interface AppealVerificationResult {
	reference: string;
	status: AppealStatus;
	verificationStatus: 'pending' | 'verified' | 'failed';
	verifiedAt: string | null;
}

export interface AppealStatusHistoryPublic {
	status: AppealStatus;
	createdAt: string;
}

export interface AppealStatusData {
	reference: string;
	appealType: AppealType;
	status: AppealStatus;
	category: AppealCategory;
	createdAt: string;
	updatedAt: string;
	history: AppealStatusHistoryPublic[];
	decision: AppealDecisionData | null;
	domainVerification: {
		status: 'pending' | 'verified' | 'failed';
		recordName: string;
		verifiedAt: string | null;
	} | null;
}

export interface AppealEvidenceData {
	id: string;
	kind: 'reference_url' | 'reference_text';
	value: string;
	createdAt: string;
}

export interface AppealReviewerData extends AppealStatusData {
	subject: string;
	domain: string | null;
	explanation: string;
	contactEmail: string | null;
	scopes: AppealScope[];
	evidence: AppealEvidenceData[];
	verification: {
		method: 'dns_txt' | 'manual';
		status: 'pending' | 'verified' | 'failed';
		recordName: string;
		attempts: number;
		verifiedAt: string | null;
		verificationNote: string | null;
	} | null;
	historyDetails: Array<{
		fromStatus: AppealStatus | null;
		toStatus: AppealStatus;
		actorType: 'system' | 'submitter' | 'reviewer';
		actorReference: string;
		reason: string | null;
		createdAt: string;
	}>;
}

export interface AppealReviewerDecisionInput {
	decision: AppealDecisionStatus;
	reason: string;
	affectedScopes: AppealScope[];
	countries: string[];
	policies: string[];
	enforcementChanges: EnforcementChange[];
}

export interface AppealTransitionInput {
	status: AppealStatus;
	reason: string;
	decision?: AppealReviewerDecisionInput;
}

export function normalizeAppealCategory(value: unknown): AppealCategory | null {
	if (typeof value !== 'string') return null;
	const normalized = value
		.trim()
		.toUpperCase()
		.replace(/[\s-]+/g, '_');
	return (APPEAL_CATEGORIES as readonly string[]).includes(normalized)
		? (normalized as AppealCategory)
		: null;
}

export function isAppealStatus(value: unknown): value is AppealStatus {
	return typeof value === 'string' && (APPEAL_STATUSES as readonly string[]).includes(value);
}

/**
 * Workflow transition graph. Owner appeals cannot enter UNDER_REVIEW from
 * PENDING_VERIFICATION without server-side verification; the service enforces
 * that extra condition.
 */
export function allowedAppealTransitions(
	appealType: AppealType,
	status: AppealStatus,
): readonly AppealStatus[] {
	if (appealType === 'service_user') {
		switch (status) {
			case 'SUBMITTED':
				return ['UNDER_REVIEW', 'NEED_MORE_INFO', 'DUPLICATE', 'WITHDRAWN'];
			case 'UNDER_REVIEW':
				return [
					'NEED_MORE_INFO',
					'ACCEPTED',
					'PARTIALLY_ACCEPTED',
					'REJECTED',
					'DUPLICATE',
					'WITHDRAWN',
				];
			case 'NEED_MORE_INFO':
				return ['UNDER_REVIEW', 'ACCEPTED', 'PARTIALLY_ACCEPTED', 'REJECTED', 'DUPLICATE', 'WITHDRAWN'];
			case 'ACCEPTED':
			case 'PARTIALLY_ACCEPTED':
			case 'REJECTED':
			case 'DUPLICATE':
			case 'WITHDRAWN':
				return ['CLOSED'];
			default:
				return [];
		}
	}

	switch (status) {
		case 'SUBMITTED':
			return ['PENDING_VERIFICATION', 'DUPLICATE', 'WITHDRAWN'];
		case 'PENDING_VERIFICATION':
			return ['UNDER_REVIEW', 'DUPLICATE', 'WITHDRAWN'];
		case 'UNDER_REVIEW':
			return [
				'NEED_MORE_INFO',
				'ACCEPTED',
				'PARTIALLY_ACCEPTED',
				'REJECTED',
				'DUPLICATE',
				'WITHDRAWN',
			];
		case 'NEED_MORE_INFO':
			return ['UNDER_REVIEW', 'ACCEPTED', 'PARTIALLY_ACCEPTED', 'REJECTED', 'DUPLICATE', 'WITHDRAWN'];
		case 'ACCEPTED':
		case 'PARTIALLY_ACCEPTED':
		case 'REJECTED':
		case 'DUPLICATE':
		case 'WITHDRAWN':
			return ['CLOSED'];
		default:
			return [];
	}
}

const REFERENCE_PATTERN = /^[A-Za-z0-9_-]{20,128}$/;

export function isAppealReference(value: unknown): value is string {
	return typeof value === 'string' && REFERENCE_PATTERN.test(value);
}

export function isAppealScope(value: unknown): value is AppealScope {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const record = value as Record<string, unknown>;
	return (
		typeof record.type === 'string' &&
		(APPEAL_SCOPE_TYPES as readonly string[]).includes(record.type) &&
		(record.value === undefined || typeof record.value === 'string')
	);
}

export function isAppealScopeList(value: unknown): value is AppealScope[] {
	return Array.isArray(value) && value.length > 0 && value.every(isAppealScope);
}

export function isAppealStatusData(value: unknown): value is AppealStatusData {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const record = value as Record<string, unknown>;
	return (
		typeof record.reference === 'string' &&
		(record.appealType === 'service_user' || record.appealType === 'domain_owner') &&
		isAppealStatus(record.status) &&
		typeof record.category === 'string' &&
		typeof record.createdAt === 'string' &&
		typeof record.updatedAt === 'string' &&
		Array.isArray(record.history) &&
		(record.decision === null || typeof record.decision === 'object') &&
		(record.domainVerification === null || typeof record.domainVerification === 'object')
	);
}

export function isAppealVerificationResult(value: unknown): value is AppealVerificationResult {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const record = value as Record<string, unknown>;
	return (
		typeof record.reference === 'string' &&
		isAppealStatus(record.status) &&
		(record.verificationStatus === 'pending' ||
			record.verificationStatus === 'verified' ||
			record.verificationStatus === 'failed') &&
		(record.verifiedAt === null || typeof record.verifiedAt === 'string')
	);
}

export function isAppealSubmissionResult(value: unknown): value is AppealSubmissionResult {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
	const record = value as Record<string, unknown>;
	return (
		typeof record.reference === 'string' &&
		isAppealStatus(record.status) &&
		typeof record.createdAt === 'string'
	);
}
