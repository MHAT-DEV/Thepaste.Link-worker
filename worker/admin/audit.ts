export interface SecurityAuditEventInput {
	eventType: string;
	actorUserId?: string | null;
	targetUserId?: string | null;
	details?: Record<string, string | number | boolean | null>;
}

/**
 * Append-only security audit. Details are operational counters/flags only;
 * callers must never pass passwords, hashes, cookies, or secrets.
 */
export async function recordSecurityAuditEvent(
	db: D1Database,
	input: SecurityAuditEventInput,
	nowMs = Date.now(),
): Promise<void> {
	try {
		await db
			.prepare(
				`INSERT INTO security_audit_events
					(id, event_type, actor_user_id, target_user_id, details, created_at)
				 VALUES (?, ?, ?, ?, ?, ?)`,
			)
			.bind(
				crypto.randomUUID(),
				input.eventType,
				input.actorUserId ?? null,
				input.targetUserId ?? null,
				input.details ? JSON.stringify(input.details) : null,
				new Date(nowMs).toISOString(),
			)
			.run();
	} catch (error) {
		console.error(
			JSON.stringify({
				level: 'error',
				message: 'Failed to record security audit event',
				eventType: input.eventType,
				error: error instanceof Error ? error.message : String(error),
			}),
		);
	}
}
