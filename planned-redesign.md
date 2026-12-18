# thePaste.link --- Planned Redesign

## Freemium, Unified Quotas, Subscriptions & Bio Design

**Document status:** Planned redesign / implementation specification\
**Project:** `G:\AI\thepaste\thepaste-worker`\
**Application:** thePaste.link\
**Date:** 2026-12-17\
**Scope:** Short URL, Text Sharing, Bio Pages, subscription plans, quota
enforcement, and administration.

> This document is a phased implementation plan, not authorization to
> deploy or modify production. The implementation agent must inspect the
> existing repository, schema, APIs, tests, and Cloudflare configuration
> before making changes. Preserve existing users, content, ownership,
> URLs, security controls, and Cloudflare resources.

------------------------------------------------------------------------

# 1. Product Direction

thePaste.link will use one unified Freemium and Subscription model
across three services:

1.  **Short URL** --- create and manage short links.
2.  **Text Sharing** --- share plain text, formatted text, source code,
    and configuration content.
3.  **Bio Pages** --- create public profile/link-in-bio pages.

A single subscription unlocks entitlements across all three services. Do
not create separate subscriptions for each service.

The product should monetize: - Usage capacity: how many resources a user
can own. - Workflow capabilities: editing, bulk management, analytics,
and exports. - Design capabilities: Bio themes, backgrounds, cover
images, typography, layouts, and branding.

Do **not** make Bio Pages premium by increasing the number of links on
each page. Keep the per-page link limit equal across all plans. Premium
Bio value comes from design and branding capabilities.

# 2. Plan Matrix

The following is the proposed baseline. Values explicitly confirmed by
the product owner are identified in Section 3. Values introduced as
planning proposals must remain configurable and must not be silently
treated as immutable requirements.

  --------------------------------------------------------------------------
  Plan           Price /   Short URLs Text Sharing    Bio Pages  Bio links /
                   month                                                page
  --------- ------------ ------------ ------------ ------------ ------------
  Guest             Free  5 creations  5 creations            1           10
                          / rolling 7  / rolling 7              
                                 days         days              

  Free              Free           10           10            5           10
  Member                                                        

  Starter            ฿59           50           50         10\*           10

  Pro                ฿99          150          150         25\*           10

  Pro Plus          ฿189          500          500         50\*           10
  --------------------------------------------------------------------------

`*` Paid Bio Page counts are proposed planning values and must be
configurable in Admin. Confirm them before launch.

## 2.1 Proposed text size limits

  Plan            Maximum content size per Text Sharing item
  ------------- --------------------------------------------
  Guest                                               32 KiB
  Free Member                                        256 KiB
  Starter                                          256 KiB\*
  Pro                                              512 KiB\*
  Pro Plus                                           1 MiB\*

`*` These paid limits are proposals, not confirmed requirements. Check
D1 storage, request limits, response sizes, and abuse exposure before
enabling larger limits. Keep current production limits until explicitly
approved.

## 2.2 Pricing

  Plan         Monthly   Proposed annual price
  ---------- --------- -----------------------
  Starter          ฿59                    ฿590
  Pro              ฿99                    ฿990
  Pro Plus        ฿189                  ฿1,890

Annual pricing is discounted (approximately two months free / 10 monthly
payments for 12 months). Admin must be able to configure prices and
annual discounts. Do not hardcode prices in frontend or backend logic.

No free trial is approved yet. Do not implement a trial unless
separately approved.

# 3. Confirmed Business Rules

## 3.1 Link lifetime

-   Short URLs, Text Sharing items, and Bio Pages do not expire
    automatically.
-   A resource remains available until its owner deletes it, an
    owner-configured expiry is reached, or an authorized
    safety/moderation action restricts it.
-   Paid users may set an optional expiry date where supported.
-   An optional user-configured expiry is distinct from quota recovery.
    For Guest and Free, expiry/deletion starts the applicable quota
    recovery delay.
-   Do not silently add default expiration to any plan.

## 3.2 Short URL permissions

  Capability            Guest                Free   Starter   Pro   Pro Plus
  --------------------- -------------------- ------ --------- ----- ----------------
  Create                Yes, quota-limited   Yes    Yes       Yes   Yes
  Edit destination      No                   No     Yes       Yes   Yes
  Password protection   No                   Yes    Yes       Yes   Yes
  Custom Alias          No                   No     No        No    Yes (proposed)
  Delete                Yes                  Yes    Yes       Yes   Yes

Preserve existing threat checks and redirect safety behavior.
Destination editing must re-run the existing validation/threat checks
and must not provide a way to bypass protections.

## 3.3 Text Sharing permissions

-   Preserve supported content types and safe rendering behavior.
-   Preserve Guest Unlisted-only visibility unless the existing product
    rules explicitly differ.
-   Member visibility remains Public / Unlisted / Private.
-   Preserve existing password protection and ownership rules.
-   Editing an existing item, changing visibility, or changing its
    password does not consume a new creation quota.
-   A new Text Sharing item consumes one item quota.
-   Do not implement revision history unless separately approved; it is
    a future candidate.

## 3.4 Bio Pages

-   Maximum **10 links per Bio Page for every plan**.
-   Bio link creation, editing, deletion, and reordering do not consume
    Bio Page creation quota.
-   Creating a new Bio Page consumes one Bio Page quota.
-   Editing profile fields, username (subject to existing username
    rules), theme, appearance, or links does not consume a new page
    quota.
-   Unpublishing a page does not count as deletion and does not return
    quota.
-   Preserve Guest Bio claim/transfer behavior after registration.
-   Preserve existing avatar ownership and upload validation rules.
-   Proposed page limits: Guest 1, Free 5, Starter 10, Pro 25, Pro
    Plus 50. Paid values require owner approval and must be
    configurable.

# 4. Unified Quota Rules

Implement one shared entitlement/quota service, but keep quota buckets
independent by service. Deleting a Text Sharing item must never restore
a Short URL quota, for example.

## 4.1 Guest

### Short URL and Text Sharing

-   Maximum 5 successful creations in a rolling 7-day window,
    independently for each service.
-   Each successful creation consumes one quota unit.
-   The quota becomes available 7 days after the original creation
    timestamp.
-   Deleting the resource does **not** accelerate or reset its original
    quota-release timestamp.
-   Failed validation, rejected requests, and failed database writes
    must not consume quota.
-   Duplicate/replayed requests must not create duplicate quota
    consumption.

### Bio Pages

-   One Bio Page at a time.
-   Deleting the page does not restore availability immediately.
-   The page slot becomes available 7 days after deletion.
-   Unpublishing does not release the slot.
-   Bio links inside the page do not consume page quota.

## 4.2 Free Member

For Short URL, Text Sharing, and Bio Pages: - The plan has a maximum
resource capacity (10 Short URLs, 10 Text Sharing items, 5 Bio Pages in
the proposed baseline). - Deleting an item does not restore quota
immediately. - The deleted item's quota slot becomes available 7 days
after its deletion timestamp. - Each deletion has its own independent
release timestamp. - Deleting multiple resources creates multiple
independent pending releases. - Unpublishing a Bio Page does not count
as deletion. - Editing an existing resource does not consume another
quota unit. - User-configured expiry, when supported, is treated like
deletion for quota recovery: start the 7-day wait at the expiry event. -
A resource blocked or suspended by moderation/security must not
automatically grant quota recovery. Follow a separately defined
moderation policy.

## 4.3 Paid Members

For Starter, Pro, and Pro Plus: - Use active-resource capacity limits
from the plan. - Deleting a resource releases its capacity
immediately. - User-configured expiry releases capacity when the
resource expires. - No automatic expiry is applied by default. - Editing
an existing resource does not consume additional quota. - Bio link count
remains 10 per page for all paid tiers.

## 4.4 Quota ledger and correctness

Use durable, auditable quota accounting. Do not rely only on counting
currently existing rows, because deleted rows must retain their pending
quota-release state.

Each quota event should record, as appropriate: - owner/account or guest
identity - service/resource type - resource ID - event type (created,
deleted, expired, released, adjusted) - event timestamp - quota release
timestamp - plan/entitlement snapshot or policy version - release status
and release timestamp - idempotency key / unique event identity - reason
and actor for administrative adjustments

Requirements: - Quota enforcement must happen server-side. -
Create/delete/release operations must be atomic or transactionally
safe. - Prevent concurrent requests from exceeding a plan limit. -
Prevent duplicate release and duplicate consumption. - Use UTC
timestamps for elapsed durations; use Asia/Bangkok only for
calendar-based display or rules that explicitly require a local
calendar. - Do not use IP address as the sole Guest identity. -
Reconcile ledger state against existing resources during rollout. -
Define how quota policy changes affect existing pending events; do not
silently rewrite history. - Admin adjustments require an audit trail.

# 5. Bio Design Entitlements

Bio monetization is based on personalization, not more links per page.

## 5.1 Design tiers

  -----------------------------------------------------------------------------
  Design           Guest       Free        Starter     Pro         Pro Plus
  capability                                                       
  ---------------- ----------- ----------- ----------- ----------- ------------
  Basic preset     5 themes    5 themes    All basic + All         All themes
  themes                                   more        standard    
                                           presets     themes      

  Basic            Yes         Yes         Yes         Yes         Yes
  profile/avatar                                                   

  Standard buttons Yes         Yes         Yes         Yes         Yes

  Custom           No / preset No / preset Yes         Yes         Yes
  background color only        only                                

  Gradient         No          No          Yes         Yes         Advanced
  background                                                       

  Button           Presets     Presets     More        Advanced    Full
  color/style                              controls                controls
  controls                                                         

  Font selection   Standard    Standard    Curated set Expanded    Full
                                                       set         supported
                                                                   set

  Longer bio text  Basic       Basic       Increased   More        Highest

  Cover image      No          No          No          Yes         Yes

  Background image No          No          No          Yes         Yes

  Background       No          No          No          Basic       Advanced
  overlay / blur                                                   

  Profile frame /  Basic       Basic       More        Custom      Advanced
  image shape                              presets     controls    

  Layout and       Standard    Standard    Presets     Advanced    Full
  spacing                                              controls    supported
                                                                   controls

  SEO / social     Basic       Basic       Basic       Advanced    Advanced
  preview controls metadata    metadata                            

  Animation        No          No          No          Limited     Advanced
  effects                                                          

  Hide platform    No          No          No          No          Yes
  branding                                                         (proposed)

  Scheduled        No          No          No          No          Yes
  visibility                                                       (proposed)
  -----------------------------------------------------------------------------

All rows are proposed entitlements unless already present in the
application. Admin must be able to enable/disable design features by
plan.

## 5.2 Bio Editor

Build a visual editor with real-time preview and capability-aware
controls: 1. Profile --- name, username, avatar, bio. 2. Appearance ---
theme, colors, gradient, cover, background, overlay. 3. Typography ---
font family, size, weight, color. 4. Buttons --- style, shape, border,
shadow, hover state. 5. Layout --- spacing, alignment, supported
layouts. 6. Social --- supported social links and icons. 7. SEO &
Sharing --- title, description, social preview. 8. Effects --- supported
motion and background effects.

Editor requirements: - Real-time preview, including mobile preview. -
Undo/redo where feasible. - Save/cancel behavior that does not lose
existing profile data. - Premium feature preview may be shown while
locked, but saving a locked entitlement must be rejected server-side. -
On downgrade, preserve stored design settings and uploaded assets. Do
not delete user data. Mark unavailable features as locked and render a
safe fallback until the user upgrades. - Respect
`prefers-reduced-motion`. - Sanitize all user-controlled text and
metadata. - Never execute user-supplied scripts, HTML, CSS, or arbitrary
code. - Store uploaded images in the existing R2 bucket after validating
actual file type, dimensions, and size. Do not add a new storage
service. - Use responsive image variants/thumbnails where feasible to
reduce page weight.

## 5.3 Proposed upload limits

Do not hardcode these until inspected and approved: - Cover image
maximum size. - Background image maximum size. - Accepted image
formats. - Maximum pixel dimensions. - Per-page and per-account storage
budgets.

Reuse existing avatar validation and R2 conventions where possible, but
do not assume avatar limits automatically fit larger cover/background
assets.

# 6. Subscription and Billing Rules

-   One subscription covers all three services.
-   Support Monthly and Annual billing.
-   Annual price is discounted and configurable.
-   Prices and plan entitlements must be stored as
    versioned/configurable plan data.
-   A successful payment is required before activating paid
    entitlements.
-   Upgrade: activate the new plan only after payment/provider
    confirmation.
-   Downgrade: schedule for the end of the paid period unless the
    existing provider contract requires another safe flow.
-   Cancellation: retain paid access until the end of the paid period
    unless a refund, chargeback, or authorized suspension changes
    access.
-   Failed renewal must enter a configurable grace/past-due state; do
    not immediately delete or mutate resources.
-   Never delete user resources on downgrade or subscription expiry.
-   If a user exceeds the new plan limit after downgrade, preserve all
    resources, prevent new creation in the over-limit service, and allow
    management/deletion of existing resources.
-   Keep transaction records immutable. A later plan-price change must
    not rewrite past invoices or payments.
-   Support provider webhooks with signature verification, idempotency,
    replay protection, and audit logs.
-   Do not choose or integrate a payment gateway until the owner
    approves a provider and its fees/availability for Thailand.
-   No free trial is approved at this stage.

# 7. Admin Plan & Quota Management

Create an admin interface only for users with the existing verified
admin role. Do not seed or invent admin roles.

Admin capabilities: - Create/edit/enable/disable/archive plans. -
Configure monthly and annual prices. - Configure quotas for Short URL,
Text Sharing, and Bio Pages. - Configure Text Sharing size limits. -
Configure the 10-link-per-Bio-page limit only if the product owner later
changes this global rule; default remains 10 for all plans. - Configure
quota recovery durations and policy versions. - Configure Bio design
entitlements. - Configure analytics retention, Custom Alias, bulk
management, and export. - View subscriptions, payment status, quota
usage, pending quota releases, and audit history. - Perform manual quota
adjustments with mandatory reason and audit record. - Preview the plan
comparison page.

Security: - All admin actions must be authorized server-side. - Never
trust plan IDs or entitlement values supplied by the browser. - Record
actor, timestamp, target, previous value, new value, and reason. - Do
not expose private customer/payment data in public APIs.

# 8. Phased Implementation Plan

Implement in the following order. Each phase must have its own review,
tests, and acceptance report. Avoid a large all-at-once rewrite.

## Phase 0 --- Repository Audit & Design Freeze

**Goal:** Understand the current application and resolve implementation
constraints before editing.

Tasks: - Inspect `README`, `AGENTS.md`, `docs/DESIGN.md`, package
scripts, Worker routes, D1 schema/migrations, R2 usage, authentication,
guest identity, quota code, and tests. - Map existing Short URL, Text
Sharing, and Bio Page create/edit/delete/expiry flows. - Identify all
existing quota checks and any duplicated frontend/backend logic. -
Confirm current production schema version and existing data assumptions
without modifying production. - Inspect Cloudflare configuration and
bindings. Preserve existing Worker, D1, R2, and Assets resources. -
Produce a current-vs-target gap analysis. - Identify migration/backfill
requirements and risks. - Identify payment provider candidates
separately; do not integrate one yet. - Mark all proposed/unapproved
numeric entitlements.

**Deliverables:** - `docs/redesign-audit.md` - Updated implementation
checklist in this document or a separate phase report.

**Acceptance:** - No code, schema, production data, or Cloudflare
resource changes in this phase. - All existing flows and data
relationships are documented. - Unresolved business decisions are
explicitly listed.

## Phase 1 --- Plan & Entitlement Foundation

**Goal:** Introduce a single server-side source of truth for plans and
feature permissions.

Tasks: - Define normalized plan and entitlement structures. - Separate
plan definitions from user subscription state. - Support configurable
limits for each service. - Support boolean and numeric entitlements
(e.g. edit destination, max items, max text bytes, design feature
flags). - Define effective entitlement resolution for Guest, Free
Member, and paid subscribers. - Version plan definitions so
price/entitlement changes do not rewrite historical transactions. - Keep
frontend plan metadata for display only; backend is authoritative.

**Acceptance:** - Unit tests cover every plan and entitlement
combination. - A client cannot grant itself a higher plan by changing
request payloads. - Existing users resolve to the correct baseline plan
without data loss. - No payment integration yet.

## Phase 2 --- Unified Quota Ledger & Safe Migration

**Goal:** Implement correct quota consumption and delayed release for
all three services.

Tasks: - Add quota event/ledger schema using additive D1 migrations
only. - Implement service-specific quota buckets for Short URL, Text
Sharing, and Bio Pages. - Implement Guest rolling creation quota for
Short URL and Text Sharing. - Implement Guest Bio Page deletion-based
7-day release. - Implement Free Member deletion-based 7-day release for
all three services. - Implement immediate release for paid plans. -
Treat user-configured expiry as a deletion-equivalent quota event at
expiry time. - Keep moderation/security suspension separate from normal
user deletion. - Add atomic quota checks, idempotent release
jobs/processing, and reconciliation tooling. - Preserve deleted-resource
audit/ledger data for pending release calculation. - Plan a safe
transition for already-deleted records and existing quota usage. Do not
invent timestamps where none exist; use a documented conservative
fallback requiring owner approval.

**Acceptance:** - Tests cover deletion, expiry, repeated deletion,
retries, concurrent creates, delayed release, and plan changes. - A
deleted Guest URL does not restore its creation quota early. - Free
quota returns exactly 7 days after each deletion event. - Paid deletion
restores capacity immediately. - No quota can be released twice. -
Foreign-key checks and migration tests pass. - Existing content and
ownership remain unchanged.

## Phase 3 --- Integrate Quotas Across Existing Services

**Goal:** Apply the shared quota engine to all create and delete paths.

Tasks: - Integrate Short URL create/delete/edit. - Integrate Text
Sharing create/delete/edit and visibility/password updates. - Integrate
Bio Page create/delete/edit/publish/unpublish. - Ensure editing existing
resources does not consume create quota. - Ensure Bio link operations
never consume Bio Page quota. - Keep each service's quota independent. -
Return clear API errors containing current usage, plan limit, and next
release time where appropriate. - Update dashboard and create forms to
show accurate usage and pending releases. - Keep existing routes and API
contracts compatible where possible.

**Acceptance:** - All API paths enforce identical backend rules. -
Frontend and API usage numbers agree. - Guest, Free, and Paid cases pass
integration tests. - No regressions in guest claiming, ownership,
password grants, visibility, or redirects.

## Phase 4 --- Plan Comparison & Subscription Lifecycle

**Goal:** Introduce subscription state and plan presentation without
prematurely coupling the system to an unapproved payment provider.

Tasks: - Build plan comparison and upgrade/downgrade UX. - Build account
subscription page and subscription status display. - Implement
subscription state model and lifecycle transitions. - Implement annual
discount configuration. - Implement safe downgrade behavior and
over-limit handling. - Add payment-provider adapter interface, but do
not activate a provider until approved. - Add immutable
transaction/invoice records only when provider and legal requirements
are confirmed. - Do not simulate successful payments in production.

**Acceptance:** - Plan comparison values come from configured
entitlements. - Downgrade never deletes or silently expires user
resources. - Pending, active, past-due, canceled, and expired states are
handled deterministically. - No real payment is accepted until an
approved provider integration is complete.

## Phase 5 --- Bio Design & Visual Editor

**Goal:** Make Bio premium value come from design and branding.

Tasks: - Preserve the 10-link-per-page limit for all plans. - Build the
visual Bio Editor and live preview. - Implement capability-aware theme,
color, gradient, typography, button, layout, cover, and background
controls. - Implement Pro/Pro Plus effects only where performance and
accessibility are acceptable. - Store assets in existing R2 with strict
validation and ownership checks. - Preserve locked settings and uploaded
assets on downgrade. - Implement safe fallbacks when a plan no longer
includes a feature. - Add responsive/mobile preview and reduced-motion
behavior.

**Acceptance:** - Free users can create attractive pages with basic
themes. - Starter unlocks custom colors and gradient styling. - Pro
unlocks cover/background image and advanced layout/typography. - Pro
Plus unlocks advanced customization and approved branding/effect
options. - All plan checks are enforced server-side. - Existing Bio
pages, avatars, usernames, and links remain intact.

## Phase 6 --- Text Sharing Enhancements

**Goal:** Improve paid value without destabilizing current content
storage.

Tasks: - Apply plan-based content-size limits only after D1 impact
review and approval. - Improve language detection and syntax
highlighting where already supported. - Add advanced search/management
capabilities according to plan. - Treat revision history as a separate
future feature requiring storage and retention design. - Add bulk
operations/export only for approved tiers and safe data scopes. -
Preserve existing content formats, visibility, passwords, and rendering
security.

**Acceptance:** - No content is truncated or silently converted. - Size
limits are enforced server-side. - Unsafe content remains sanitized. -
Bulk/export operations respect ownership and privacy. - D1 usage and
query performance are measured.

## Phase 7 --- Admin Console & Operational Controls

**Goal:** Allow authorized administrators to manage plans and quotas
safely.

Tasks: - Build Plan & Entitlement management. - Build quota usage and
pending-release views. - Build subscription and payment status views
after provider approval. - Add audit logs and guarded manual
adjustments. - Add plan preview and validation before publishing
changes. - Add safeguards against reducing limits below current usage
without a defined over-limit policy.

**Acceptance:** - Only verified admin roles can access and execute admin
operations. - Every mutation is audited. - Invalid plan configurations
are rejected. - Public APIs reveal no private billing or user data.

## Phase 8 --- Security, Performance, Migration & Release Readiness

**Goal:** Prove correctness before any production rollout.

Tasks: - Run full typecheck, unit tests, integration tests, and
production build. - Test quota race conditions and idempotency. - Test
Guest-to-Member claim and plan changes. - Test downgrade with users
above Free limits. - Test R2 upload validation and image delivery. -
Review CSP, XSS, CSRF, authentication, authorization, rate limits, and
webhook security. - Review D1 query plans, indexes, storage growth, and
cleanup/retention policies. - Prepare backup and rollback plan. - Test
migrations against a production-like copy. - Run read-only production
preflight and compare expected schema/data. - Deploy only after explicit
owner approval.

**Acceptance:** - All automated tests pass. - No unresolved
critical/high security issue. - Backup is verified and stored outside
temporary directories. - Migration is additive, reversible where
practical, and data-preserving. - Production deployment and remote
migrations are not performed without explicit approval.

# 9. Cross-Cutting Non-Goals

Unless separately approved: - Do not rebuild the application from
scratch. - Do not replace the existing React/TypeScript/Vite/Cloudflare
Worker architecture. - Do not replace D1 or R2. - Do not create a new
paid Cloudflare resource or external service. - Do not change existing
public URL formats or API routes unnecessarily. - Do not delete, reset,
truncate, or reseed production data. - Do not change
authentication/session/CSRF behavior except where required and
reviewed. - Do not remove threat intelligence, report/takedown, appeals,
or safety interstitial behavior. - Do not add a payment gateway without
explicit provider approval. - Do not deploy, run remote migrations,
commit, or push without explicit instruction.

# 10. Open Decisions Before Implementation

The following must be confirmed or explicitly left configurable before
the relevant phase:

1.  Paid Bio Page limits (10 / 25 / 50 are proposals).
2.  Paid Text Sharing size limits (256 KiB / 512 KiB / 1 MiB are
    proposals).
3.  Whether Starter includes basic analytics; the current matrix marks
    this as proposed.
4.  Exact Guest Bio Page quota behavior on deletion is specified as 7
    days after deletion; confirm whether Guest may create a new page
    while a deleted page is pending release (default: no).
5.  Treatment of legacy deleted resources with no reliable deletion
    timestamp.
6.  Payment provider, fees, settlement, refund, tax, and receipt
    requirements for Thailand.
7.  Grace period after failed renewal.
8.  Whether Pro Plus platform-branding removal and scheduled visibility
    are approved.
9.  Upload limits and storage budgets for Bio cover/background assets.
10. Whether optional user-defined expiry is available for each resource
    type and plan.

# 11. Implementation Instructions for OpenCode

When implementation is authorized: - Read this document fully and
inspect the existing codebase before editing. - Work phase by phase; do
not implement every phase in one pass. - Before each phase, list
affected files, schema changes, compatibility risks, and tests. - Do not
silently resolve open business decisions. Ask before implementing any
unresolved item that materially changes cost, limits, payment behavior,
or user data. - Use additive D1 migrations. Never reset or recreate
production databases. - Preserve current data, resource IDs, public
URLs, ownership, and security behavior. - Keep plan and entitlement
enforcement server-side. - Add tests with each behavior change. - After
each phase, report changed files, migrations, tests, results, unresolved
risks, and the next phase recommendation. - Do not deploy, run remote
migrations, commit, or push unless explicitly instructed.
