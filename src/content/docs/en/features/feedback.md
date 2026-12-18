## Overview

The Feedback Centre at `/feedback` is where guests and members report bugs, request features, propose services, and share general feedback.

- `/feedback` lists public submissions and supports search, filters, sorting, and pagination.
- `/feedback/new` submits new feedback.
- `/feedback/:reference` shows details, status history, comments, and voting.
- `/feedback/mine` shows submissions owned by your member account or guest browser cookie.

Guests can submit feedback without registering. Guest ownership is verified server-side with the hashed guest cookie; client-supplied ownership fields are ignored. Members use their active session.

## Categories and statuses

Choose one of four categories:

- **Bug Report** — errors, broken features, and unexpected behavior. Shows optional reproduction steps, expected behavior, actual behavior, and technical details.
- **Feature Request** — new functionality or improvements.
- **Service Request** — new services, integrations, or capabilities.
- **General Feedback** — general suggestions and comments.

Every submission starts with status **OPEN** and priority **NORMAL**. Authorized reviewers may move status through **UNDER_REVIEW**, **PLANNED**, **IN_PROGRESS**, **NEED_MORE_INFO**, **COMPLETED**, **REJECTED**, **DUPLICATE**, or **CLOSED**, and set priority to **LOW**, **NORMAL**, **HIGH**, or **CRITICAL**.

Owners may edit permitted content fields and visibility, but status, priority, labels, and resolution summaries are reviewer-managed only. Every edit preserves the original submission in revision history, and status/priority changes append to status history. Duplicate submissions by the same identity with the same category and title within 24 hours are rejected, and submissions are rate-limited.

## Public and private submissions

- **Public** submissions may appear in the public Feedback Centre and are readable by anyone with the reference.
- **Private** submissions are visible only to their submitter and authorized reviewers. Other visitors receive the same not-found response as a missing reference.
- Public API responses never include contact email, evidence URLs, browser/OS/device details, or submitter identity. Evidence URLs are validated as `http://` or `https://` addresses and never fetched automatically.
- Never include passwords, access tokens, personal information, or confidential content in titles, descriptions, comments, or evidence URLs. Choosing Private does not make sensitive content safe to submit.

## Commenting and voting

- Public submissions support comments and threaded replies. Guests use the browser cookie; members use their session. Private submissions allow comments from the submitter and authorized reviewers only.
- Comment authors are shown only as Guest or Member, with a local "You" marker for your own items.
- Markdown in descriptions and comments is rendered with raw HTML disabled and unsafe link schemes rejected.
- Guests and members can mark a public submission as Helpful. One identity can vote once per submission; the vote can be removed. Duplicate votes do not add another count, and voting never changes official status or priority.

## Moderation and limitations

Reviewer endpoints live under `/api/feedback/reviewer/*` and require an active session with a `reviewer` or `admin` role in `user_roles`, plus CSRF validation on writes. Roles are assigned by the service in D1; there are no seeded admin accounts, fake staff roles, or public moderation endpoints. Moderators and Administrators can reach moderation and system surfaces from the unified Dashboard.

Moderation and system sections are permission-gated and may be partially available; unavailable cards are labeled in the interface. If no authorized reviewer exists in your deployment, submission, public search/detail, editing your own feedback, comments, and voting continue to work, while official status/priority changes remain unavailable until an authorized role is assigned.

> [!WARNING]
> Appeals and Feedback are separate workflows. Feedback is not an enforcement appeal; use the appeals pages for security classification or enforcement disputes.
