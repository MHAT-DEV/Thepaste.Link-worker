## Member Dashboard

Signed-in members use the Dashboard for account-owned resources:

- `/dashboard` — overview with live counts and quick actions.
- `/dashboard/links` — Short URLs.
- `/dashboard/pastes` — Text shares.
- `/dashboard/pages` — Bio Pages.
- `/dashboard/usage` — membership tier and current usage.
- `/dashboard/settings` — account details, account avatar, language, theme, and password change.
- `/dashboard/security` — session, membership, status, and password metadata.
- `/dashboard/feedback` — your feedback submissions.
- `/dashboard/moderation` and `/dashboard/reports` — Moderator/Administrator surfaces; some sections are marked unavailable.
- `/dashboard/system`, `/dashboard/system/users`, `/dashboard/system/audit` — Administrator surfaces for bootstrap status, role management, and the credential-free audit log.

All `/dashboard/*` routes are wrapped in a protected route guard. Guests who open a Dashboard URL are sent to the login flow; hiding navigation is not the only protection. Member APIs also require an authenticated session and CSRF validation for writes.

## Guest Management menu

Guests do not see Dashboard links. Instead, the header shows a **Management** menu:

| Menu item | Route | Purpose |
| --- | --- | --- |
| Short URL Management | `/links` | Manage short links tied to this browser cookie |
| Text Sharing Management | `/pastes` | Manage guest text shares tied to this browser cookie |
| Bio Page Management | `/bio/manage` | Create, edit, publish, or claim a guest Bio Page |

Authenticated members who open `/bio/manage` are redirected to `/dashboard/pages`.

## Permissions and available features

| Feature | Guest | Member |
| --- | --- | --- |
| Create short links | Yes, 5/day | Yes: FREE 10/day · MOD 20/day · ADMIN unlimited |
| Create text shares | Unlisted only, 32 KiB | Public/Unlisted/Private; FREE 256 KiB · MOD 512 KiB · ADMIN up to 1 MiB |
| Create Bio Pages | 1 profile | FREE 5 · MOD 10 · ADMIN unlimited |
| View public links, text shares, and profiles | Yes | Yes |
| Submit service-user appeal | Yes | Yes |
| Submit domain-owner appeal | Requires DNS verification | Requires DNS verification |
| Reviewer moderation | No | Only MOD (reviewer) or ADMIN |

Moderator and Administrator roles are assigned by the service in `user_roles`; there is no self-service role change. Moderator and Administrator sections are permission-gated inside the Dashboard, and several cards are explicitly marked unavailable. Ordinary members receive a forbidden response from reviewer endpoints.

## Account settings

Open **Dashboard → Settings** to manage:

- Account details such as username, email, status, and session expiry.
- **Account avatar:** PNG, JPEG, or WebP up to 2 MB; shared by Bio Pages using the account avatar and has no daily update limit.
- **Language and theme:** saved to the account for signed-in members and kept in local storage as well. Guests store these preferences locally only.
- **Password change:** requires the current password and a new password of 8-128 characters different from the current one. Other sessions are signed out; the current session stays active.

> [!NOTE]
> Email verification and password recovery are not implemented in this release. Moderation and System dashboard sections may be partially available; unavailable cards are labeled in the interface.

## Deleting content

- Delete a short link from its link manager; it stops working immediately and does not restore today's creation quota.
- Delete a text share from the text share manager; its share link stops working immediately.
- Delete a Bio Page from the editor; the page and its links are removed and `/u/:username` stops working immediately.
- Deletions cannot be undone. Deleted records are excluded from public platform statistics.
