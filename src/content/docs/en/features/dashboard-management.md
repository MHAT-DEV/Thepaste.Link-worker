## Member Dashboard

Signed-in members use the Dashboard for account-owned resources:

- `/dashboard` — overview with live counts and quick actions.
- `/dashboard/links` — Short URLs.
- `/dashboard/pastes` — Text shares.
- `/dashboard/pages` — Bio Pages.
- `/dashboard/settings` — account details, account avatar, language, and theme.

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
| Create short links | Yes, 5/day | Yes, 10/day |
| Create text shares | Unlisted only, 32 KiB | Public/Unlisted/Private, 256 KiB |
| Create Bio Pages | 1 profile | 5 profiles |
| View public links, text shares, and profiles | Yes | Yes |
| Submit service-user appeal | Yes | Yes |
| Submit domain-owner appeal | Requires DNS verification | Requires DNS verification |
| Reviewer moderation endpoints | No | Only users with reviewer or admin role |

Reviewer and admin roles are assigned out of band in the `user_roles` table; there is no admin dashboard. Reviewer endpoints enforce role checks and block self-review. Ordinary members receive a forbidden response.

## Account settings

Open **Dashboard → Settings** to manage:

- Account details such as username, email, status, and session expiry.
- **Account avatar:** PNG, JPEG, or WebP up to 2 MB; shared by Bio Pages using the account avatar and has no daily update limit.
- **Language and theme:** saved to the account for signed-in members and kept in local storage as well. Guests store these preferences locally only.
- **Password change:** requires the current password and a new password of 8-128 characters different from the current one. Other sessions are signed out; the current session stays active.

> [!NOTE]
> Email verification, password recovery, and a full admin dashboard are not implemented in this release.

## Deleting content

- Delete a short link from its link manager; it stops working immediately and does not restore today's creation quota.
- Delete a text share from the text share manager; its share link stops working immediately.
- Delete a Bio Page from the editor; the page and its links are removed and `/u/:username` stops working immediately.
- Deletions cannot be undone. Deleted records are excluded from public platform statistics.
