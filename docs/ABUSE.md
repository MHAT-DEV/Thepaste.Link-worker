# Guest identity and anti-abuse

This document describes the free-only guest identity and abuse controls. There
are no plans, subscriptions, billing, or paid quota overrides.

## Identity model

- The `__Host-thepaste_guest` cookie remains the ownership key for guest
  resources. It is server-generated, `HttpOnly`, `Secure`, `SameSite=Lax`, and
  only its SHA-256 hash is stored.
- `guest_identity_registry` adds persistent server-side history for each guest
  hash: HMAC IP/network pseudonyms, first/last seen timestamps, risk score,
  reason, and an optional temporary restriction.
- Network values are keyed HMAC-SHA-256 digests. Raw addresses, user agents,
  browser fingerprints, destinations, cookies, and user content are never
  stored in the abuse tables.
- The per-IP HMAC uses the full address. The network HMAC uses the enclosing
  IPv4 `/24` or IPv6 `/64` only as a churn signal. IP is never the sole identity
  or quota key.

Production should set `ABUSE_HMAC_SECRET` as a Worker secret so pseudonyms
cannot be recomputed from the public IP space. The repository fallback keeps
local development and tests deterministic; it is not a substitute for a
deployment secret.

## Enforcement by service

| Service | Existing limit | Added enforcement |
|---|---|---|
| Short URLs | Guest `5/day`; Free Member `10/day`; Moderator `20/day`; Administrator unlimited. Bangkok reset, atomic quota batch | A new guest identity on a recently active network inherits consumed quota for the day |
| Text Sharing | Guest 32 KiB; Free 256 KiB; Moderator 512 KiB; Administrator up to the 1 MiB request cap. Fixed-window create/mutate limits | Per-IP rate-limit keys use HMAC and survive cookie replacement; identity churn is recorded |
| Bio Pages | Guest `1`; Free `5`; Moderator `10`; Administrator unlimited. Unique/trigger-protected caps | A new guest identity is temporarily restricted after a recent guest Bio page |

Quotas stay independent: Short URL carryover never changes Bio page counts or
Text Sharing byte limits.

Existing cookie holders are not restricted by another user's activity on the
same network. The reset heuristic applies only when a new identity is minted
with no valid cookie.

## Risk rules

A newly minted identity is evaluated against recent identities on the same
network HMAC:

- recent consumed Short URL quota: carry that used count into the new identity
  and apply a 15-minute creation restriction;
- recent guest Bio page: apply the restriction;
- recent guest Text Sharing activity: add risk points;
- five or more new identities in 15 minutes: add churn points.

Identity issuance itself is fixed-window limited per IP HMAC and network HMAC.
Creation APIs keep their existing per-principal and per-IP fixed-window limits.

## Turnstile

Server-side Turnstile verification is supported when
`TURNSTILE_SECRET_KEY` is configured and a client sends
`CF-Turnstile-Response`. A successful verification clears an active guest
restriction. No widget is rendered today because no Turnstile site key is
configured; without the secret the normal risk restriction applies.

## Privacy and retention

- `abuse_events` contains HMAC keys, an optional guest hash, an event type, a
  risk score, and counter-only JSON details.
- The operational retention target is 90 days (`ABUSE_EVENT_RETENTION_DAYS`).
  Scheduled cleanup is an operations task, not an automatic request-path job.
- `robots.txt` and `noindex` remain crawl hints, not security controls.

## Migration and rollback

`0010_abuse_identity.sql` is additive and part of the current schema head (version 12). The expand/verify/deploy sequence is: apply the migration, verify it, then deploy the Worker. A previous Worker version ignores the new tables and remains a safe rollback target. Rollback is a restore from backup or a Worker-version rollback, never dropping tables or deleting rows. Remote application always requires explicit approval.

## Known limitations

- Clearing cookies and changing IP at the same time can still look like a new
  network. Preventing that would require invasive fingerprinting or a challenge.
- Concurrent no-cookie requests can mint more than one identity before history
  is visible. Quota and resource creation remain atomic per identity, but the
  identity-mint race is not fully eliminated.
- Shared networks can receive a temporary restriction when a brand-new
  identity appears immediately after another identity used the service.
- Guest identities created before this migration are registered lazily on
  their next successful creation.
- Turnstile has a server verifier but no UI widget until a site key exists.
