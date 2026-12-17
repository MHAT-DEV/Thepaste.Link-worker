import { normalizeDestinationUrl } from '../../src/shared/links';
import {
	APPEAL_CATEGORIES,
	APPEAL_DECISION_STATUSES,
	APPEAL_LIMITS,
	APPEAL_SCOPE_TYPES,
	ENFORCEMENT_CHANGE_ACTIONS,
	ENFORCEMENT_CLASSIFICATIONS,
	isAppealStatus,
	normalizeAppealCategory,
	scopeKey,
	type AppealCategory,
	type AppealDecisionStatus,
	type AppealScope,
	type AppealScopeType,
	type AppealStatus,
	type EnforcementChange,
	type EnforcementChangeAction,
	type EnforcementClassification,
} from '../../src/shared/appeals';
import { ValidationCollector, VALIDATION_CODES, isPlainObject } from '../http/validation';

export interface CreateUserAppealPayload {
	category: AppealCategory;
	subject: string;
	explanation: string;
	contactEmail: string | null;
	evidenceReferences: string[];
}

export interface CreateDomainAppealPayload {
	category: AppealCategory;
	domain: string;
	scopes: AppealScope[];
	explanation: string;
	contactEmail: string | null;
	evidenceReferences: string[];
}

export interface ReviewerDecisionPayload {
	decision: AppealDecisionStatus;
	reason: string;
	affectedScopes: AppealScope[];
	countries: string[];
	policies: string[];
	enforcementChanges: EnforcementChange[];
}

export interface ReviewerTransitionPayload {
	status: AppealStatus;
	reason: string;
	decision?: ReviewerDecisionPayload;
}

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DOMAIN_PATTERN = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const COUNTRY_PATTERN = /^[A-Z]{2}$/;
const POLICY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

function readTrimmedString(
	source: Record<string, unknown>,
	key: string,
	collector: ValidationCollector,
	options: { required?: boolean; min?: number; max: number; path?: string },
): string | undefined {
	const path = options.path ?? key;
	if (!Object.hasOwn(source, key) || source[key] === null || source[key] === undefined) {
		if (options.required) collector.add(path, VALIDATION_CODES.REQUIRED);
		return undefined;
	}
	if (typeof source[key] !== 'string') {
		collector.add(path, VALIDATION_CODES.TYPE);
		return undefined;
	}
	const value = source[key].trim();
	if (value.length === 0) {
		if (options.required) collector.add(path, VALIDATION_CODES.REQUIRED);
		return undefined;
	}
	if (CONTROL_CHARS.test(value)) {
		collector.add(path, VALIDATION_CODES.PATTERN);
		return undefined;
	}
	if (value.length < (options.min ?? 1)) {
		collector.add(path, VALIDATION_CODES.TOO_SHORT, { min: options.min ?? 1 });
		return undefined;
	}
	if (value.length > options.max) {
		collector.add(path, VALIDATION_CODES.TOO_LONG, { max: options.max });
		return undefined;
	}
	return value;
}

function readOptionalEmail(
	source: Record<string, unknown>,
	collector: ValidationCollector,
): string | null {
	const value = readTrimmedString(source, 'contactEmail', collector, {
		max: APPEAL_LIMITS.contactEmailMax,
	});
	if (value === undefined) return null;
	if (!EMAIL_PATTERN.test(value)) {
		collector.add('contactEmail', VALIDATION_CODES.PATTERN);
		return null;
	}
	return value.toLowerCase();
}

function readEvidenceReferences(
	source: Record<string, unknown>,
	collector: ValidationCollector,
): string[] {
	if (!Object.hasOwn(source, 'evidenceReferences') || source.evidenceReferences === undefined) {
		return [];
	}
	const raw = source.evidenceReferences;
	if (!Array.isArray(raw)) {
		collector.add('evidenceReferences', VALIDATION_CODES.TYPE);
		return [];
	}
	if (raw.length > APPEAL_LIMITS.evidenceMaxCount) {
		collector.add('evidenceReferences', VALIDATION_CODES.LIMIT_REACHED, {
			max: APPEAL_LIMITS.evidenceMaxCount,
		});
		return [];
	}
	const references: string[] = [];
	for (const [index, entry] of raw.entries()) {
		const path = `evidenceReferences.${index}`;
		if (typeof entry !== 'string') {
			collector.add(path, VALIDATION_CODES.TYPE);
			continue;
		}
		const value = entry.trim();
		if (value.length === 0 || value.length > APPEAL_LIMITS.evidenceMaxLength) {
			collector.add(path, VALIDATION_CODES.PATTERN);
			continue;
		}
		if (CONTROL_CHARS.test(value)) {
			collector.add(path, VALIDATION_CODES.PATTERN);
			continue;
		}
		const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(value);
		if (scheme) {
			const name = scheme[1]?.toLowerCase();
			if (name !== 'http' && name !== 'https') {
				collector.add(path, VALIDATION_CODES.UNSAFE_URL);
				continue;
			}
			const normalized = normalizeDestinationUrl(value);
			if (!normalized.ok) {
				collector.add(
					path,
					normalized.code === 'UNSAFE_URL'
						? VALIDATION_CODES.UNSAFE_URL
						: VALIDATION_CODES.INVALID_URL,
				);
				continue;
			}
			references.push(normalized.url);
		} else {
			references.push(value);
		}
	}
	return references;
}

export function normalizeAppealDomain(value: unknown, collector: ValidationCollector): string | undefined {
	if (typeof value !== 'string') {
		collector.add('domain', VALIDATION_CODES.TYPE);
		return undefined;
	}
	const domain = value.trim().toLowerCase().replace(/\.$/, '');
	if (
		domain.length === 0 ||
		domain.length > APPEAL_LIMITS.domainMax ||
		CONTROL_CHARS.test(domain) ||
		!DOMAIN_PATTERN.test(domain)
	) {
		collector.add('domain', VALIDATION_CODES.PATTERN);
		return undefined;
	}
	return domain;
}

function normalizeScopeValue(type: AppealScopeType, raw: unknown): string | undefined | null {
	if (type === 'GLOBAL') return undefined;
	if (typeof raw !== 'string') return null;
	const value = raw.trim();
	if (value.length === 0 || value.length > 512 || CONTROL_CHARS.test(value)) return null;
	if (type === 'COUNTRY') {
		const upper = value.toUpperCase();
		return COUNTRY_PATTERN.test(upper) ? upper : null;
	}
	if (type === 'POLICY_GROUP') {
		return POLICY_PATTERN.test(value) ? value : null;
	}
	return value;
}

export function parseScopeList(
	raw: unknown,
	collector: ValidationCollector,
	path: string,
	options: { allowEmpty?: boolean } = {},
): AppealScope[] {
	if (!Array.isArray(raw)) {
		collector.add(path, VALIDATION_CODES.TYPE);
		return [];
	}
	if (raw.length === 0) {
		if (!options.allowEmpty) collector.add(path, VALIDATION_CODES.REQUIRED);
		return [];
	}
	if (raw.length > APPEAL_LIMITS.scopesMaxCount) {
		collector.add(path, VALIDATION_CODES.LIMIT_REACHED, {
			max: APPEAL_LIMITS.scopesMaxCount,
		});
		return [];
	}
	const scopes: AppealScope[] = [];
	const seen = new Set<string>();
	for (const [index, entry] of raw.entries()) {
		const entryPath = `${path}.${index}`;
		let rawType: unknown;
		let rawValue: unknown;
		if (typeof entry === 'string') {
			const trimmed = entry.trim();
			const separator = trimmed.indexOf(':');
			rawType = (separator >= 0 ? trimmed.slice(0, separator) : trimmed).toUpperCase();
			rawValue = separator >= 0 ? trimmed.slice(separator + 1) : '';
		} else if (typeof entry === 'object' && entry !== null && !Array.isArray(entry)) {
			const record = entry as Record<string, unknown>;
			rawType =
				typeof record.type === 'string'
					? record.type.trim().toUpperCase()
					: typeof record.scopeType === 'string'
						? record.scopeType.trim().toUpperCase()
						: record.type;
			rawValue = record.value ?? record.country ?? record.policy ?? record.resource;
		} else {
			collector.add(entryPath, VALIDATION_CODES.TYPE);
			continue;
		}
		if (
			typeof rawType !== 'string' ||
			!(APPEAL_SCOPE_TYPES as readonly string[]).includes(rawType)
		) {
			collector.add(`${entryPath}.type`, VALIDATION_CODES.PATTERN);
			continue;
		}
		const type = rawType as AppealScopeType;
		const value = normalizeScopeValue(type, rawValue);
		if (value === null) {
			collector.add(`${entryPath}.value`, VALIDATION_CODES.PATTERN);
			continue;
		}
		const key = `${type}:${value ?? ''}`;
		if (seen.has(key)) continue;
		seen.add(key);
		scopes.push(value === undefined ? { type } : { type, value });
	}
	if (scopes.length === 0 && !collector.hasIssues) {
		collector.add(path, VALIDATION_CODES.REQUIRED);
	}
	return scopes;
}

function readCategory(
	source: Record<string, unknown>,
	collector: ValidationCollector,
	options: { required: boolean; fallback?: AppealCategory; allowed?: readonly AppealCategory[] },
): AppealCategory | undefined {
	if (!Object.hasOwn(source, 'category') || source.category === undefined) {
		if (options.required) {
			collector.add('category', VALIDATION_CODES.REQUIRED);
			return undefined;
		}
		return options.fallback;
	}
	const normalized = normalizeAppealCategory(source.category);
	const aliases: Record<string, AppealCategory> = {
		INCORRECT_WARNING: 'INCORRECT_SECURITY_WARNING',
		COUNTRY_POLICY: 'COUNTRY_POLICY_DECISION',
		COUNTRY_OR_POLICY_DECISION: 'COUNTRY_POLICY_DECISION',
		OUTDATED_THREATS: 'OUTDATED_THREAT',
		ENFORCEMENT: 'ENFORCEMENT_DISPUTE',
	};
	const canonical = normalized ? (aliases[normalized] ?? normalized) : null;
	if (!canonical || (options.allowed && !options.allowed.includes(canonical))) {
		collector.add('category', VALIDATION_CODES.PATTERN);
		return undefined;
	}
	return canonical;
}

export function parseCreateUserAppealPayload(body: unknown): CreateUserAppealPayload {
	const collector = new ValidationCollector();
	if (!isPlainObject(body)) {
		collector.add('body', VALIDATION_CODES.TYPE);
		collector.throwIfInvalid();
	}
	const source = body as Record<string, unknown>;
	const category = readCategory(source, collector, {
		required: true,
		allowed: APPEAL_CATEGORIES.filter((value) => value !== 'DOMAIN_ENFORCEMENT'),
	});
	const subject = readTrimmedString(source, 'subject', collector, {
		max: APPEAL_LIMITS.subjectMax,
	}) ?? '';
	const explanation = readTrimmedString(source, 'explanation', collector, {
		required: true,
		max: APPEAL_LIMITS.explanationMax,
	}) ?? '';
	const contactEmail = readOptionalEmail(source, collector);
	const evidenceReferences = readEvidenceReferences(source, collector);
	collector.throwIfInvalid();
	return {
		category: category as AppealCategory,
		subject,
		explanation,
		contactEmail,
		evidenceReferences,
	};
}

export function parseCreateDomainAppealPayload(body: unknown): CreateDomainAppealPayload {
	const collector = new ValidationCollector();
	if (!isPlainObject(body)) {
		collector.add('body', VALIDATION_CODES.TYPE);
		collector.throwIfInvalid();
	}
	const source = body as Record<string, unknown>;
	const category = readCategory(source, collector, {
		required: false,
		fallback: 'DOMAIN_ENFORCEMENT',
	});
	const domain = normalizeAppealDomain(source.domain, collector);
	const rawScopes =
		source.scopes !== undefined
			? source.scopes
			: source.scope !== undefined
				? [source.scope]
				: source.scopes;
	const scopes = parseScopeList(rawScopes, collector, 'scopes');
	const explanation = readTrimmedString(source, 'explanation', collector, {
		required: true,
		max: APPEAL_LIMITS.explanationMax,
	}) ?? '';
	const contactEmail = readOptionalEmail(source, collector);
	const evidenceReferences = readEvidenceReferences(source, collector);
	collector.throwIfInvalid();
	return {
		category: category as AppealCategory,
		domain: domain as string,
		scopes,
		explanation,
		contactEmail,
		evidenceReferences,
	};
}

export function parseAppealReferenceBody(body: unknown): string {
	const collector = new ValidationCollector();
	if (!isPlainObject(body)) {
		collector.add('body', VALIDATION_CODES.TYPE);
		collector.throwIfInvalid();
	}
	const source = body as Record<string, unknown>;
	const reference = readTrimmedString(source, 'reference', collector, {
		required: true,
		min: 20,
		max: 128,
	});
	collector.throwIfInvalid();
	return reference as string;
}

export function parseReviewerReasonPayload(body: unknown): string {
	const collector = new ValidationCollector();
	if (!isPlainObject(body)) {
		collector.add('body', VALIDATION_CODES.TYPE);
		collector.throwIfInvalid();
	}
	const source = body as Record<string, unknown>;
	const reason = readTrimmedString(source, 'reason', collector, {
		required: true,
		max: APPEAL_LIMITS.decisionReasonMax,
	});
	collector.throwIfInvalid();
	return reason as string;
}

export function parseReviewerTransitionPayload(body: unknown): ReviewerTransitionPayload {
	const collector = new ValidationCollector();
	if (!isPlainObject(body)) {
		collector.add('body', VALIDATION_CODES.TYPE);
		collector.throwIfInvalid();
	}
	const source = body as Record<string, unknown>;
	if (!isAppealStatus(source.status)) {
		collector.add('status', source.status === undefined ? VALIDATION_CODES.REQUIRED : VALIDATION_CODES.PATTERN);
	}
	const reason = readTrimmedString(source, 'reason', collector, {
		required: true,
		max: APPEAL_LIMITS.decisionReasonMax,
	}) ?? '';
	let decision: ReviewerDecisionPayload | undefined;
	if (Object.hasOwn(source, 'decision') && source.decision !== undefined && source.decision !== null) {
		if (!isPlainObject(source.decision)) {
			collector.add('decision', VALIDATION_CODES.TYPE);
		} else {
			const raw = source.decision;
			const rawDecision = raw.decision;
			if (
				typeof rawDecision !== 'string' ||
				!(APPEAL_DECISION_STATUSES as readonly string[]).includes(rawDecision)
			) {
				collector.add('decision.decision', VALIDATION_CODES.PATTERN);
			}
			const decisionReason = readTrimmedString(raw, 'reason', collector, {
				required: true,
				max: APPEAL_LIMITS.decisionReasonMax,
				path: 'decision.reason',
			});
			const affectedScopes = parseScopeList(raw.affectedScopes, collector, 'decision.affectedScopes');
			const countries = parseCountries(raw.countries, collector, 'decision.countries');
			const policies = parsePolicies(raw.policies, collector, 'decision.policies');
			const enforcementChanges = parseEnforcementChanges(
				raw.enforcementChanges,
				collector,
				'decision.enforcementChanges',
			);
			decision = {
				decision: rawDecision as AppealDecisionStatus,
				reason: decisionReason ?? '',
				affectedScopes,
				countries,
				policies,
				enforcementChanges,
			};
		}
	}
	collector.throwIfInvalid();
	return {
		status: source.status as AppealStatus,
		reason,
		...(decision ? { decision } : {}),
	};
}

function parseCountries(raw: unknown, collector: ValidationCollector, path: string): string[] {
	if (!Array.isArray(raw)) {
		collector.add(path, VALIDATION_CODES.TYPE);
		return [];
	}
	if (raw.length > APPEAL_LIMITS.countriesMaxCount) {
		collector.add(path, VALIDATION_CODES.LIMIT_REACHED, { max: APPEAL_LIMITS.countriesMaxCount });
		return [];
	}
	const countries: string[] = [];
	for (const [index, entry] of raw.entries()) {
		if (typeof entry !== 'string') {
			collector.add(`${path}.${index}`, VALIDATION_CODES.TYPE);
			continue;
		}
		const upper = entry.trim().toUpperCase();
		if (!COUNTRY_PATTERN.test(upper)) {
			collector.add(`${path}.${index}`, VALIDATION_CODES.PATTERN);
			continue;
		}
		if (!countries.includes(upper)) countries.push(upper);
	}
	return countries;
}

function parsePolicies(raw: unknown, collector: ValidationCollector, path: string): string[] {
	if (!Array.isArray(raw)) {
		collector.add(path, VALIDATION_CODES.TYPE);
		return [];
	}
	if (raw.length > APPEAL_LIMITS.policiesMaxCount) {
		collector.add(path, VALIDATION_CODES.LIMIT_REACHED, { max: APPEAL_LIMITS.policiesMaxCount });
		return [];
	}
	const policies: string[] = [];
	for (const [index, entry] of raw.entries()) {
		if (typeof entry !== 'string' || !POLICY_PATTERN.test(entry.trim())) {
			collector.add(`${path}.${index}`, VALIDATION_CODES.PATTERN);
			continue;
		}
		const value = entry.trim();
		if (!policies.includes(value)) policies.push(value);
	}
	return policies;
}

function parseEnforcementChanges(
	raw: unknown,
	collector: ValidationCollector,
	path: string,
): EnforcementChange[] {
	if (!Array.isArray(raw)) {
		collector.add(path, VALIDATION_CODES.TYPE);
		return [];
	}
	if (raw.length === 0) {
		collector.add(path, VALIDATION_CODES.REQUIRED);
		return [];
	}
	if (raw.length > APPEAL_LIMITS.enforcementChangesMaxCount) {
		collector.add(path, VALIDATION_CODES.LIMIT_REACHED, {
			max: APPEAL_LIMITS.enforcementChangesMaxCount,
		});
		return [];
	}
	const changes: EnforcementChange[] = [];
	for (const [index, entry] of raw.entries()) {
		const entryPath = `${path}.${index}`;
		if (!isPlainObject(entry)) {
			collector.add(entryPath, VALIDATION_CODES.TYPE);
			continue;
		}
		const classification = entry.classification;
		const action = entry.action;
		if (
			typeof classification !== 'string' ||
			!(ENFORCEMENT_CLASSIFICATIONS as readonly string[]).includes(classification)
		) {
			collector.add(`${entryPath}.classification`, VALIDATION_CODES.PATTERN);
			continue;
		}
		if (
			typeof action !== 'string' ||
			!(ENFORCEMENT_CHANGE_ACTIONS as readonly string[]).includes(action)
		) {
			collector.add(`${entryPath}.action`, VALIDATION_CODES.PATTERN);
			continue;
		}
		const scopeRaw = isPlainObject(entry.scope) ? entry.scope : null;
		if (!scopeRaw) {
			collector.add(`${entryPath}.scope`, VALIDATION_CODES.REQUIRED);
			continue;
		}
		const scopeList = parseScopeList([scopeRaw], collector, `${entryPath}.scope`);
		const scope = scopeList[0];
		if (!scope) continue;
		const reason = readTrimmedString(entry, 'reason', collector, {
			required: true,
			max: 1000,
			path: `${entryPath}.reason`,
		});
		if (!reason) continue;
		changes.push({
			classification: classification as EnforcementClassification,
			action: action as EnforcementChangeAction,
			scope,
			reason,
		});
	}
	return changes;
}
