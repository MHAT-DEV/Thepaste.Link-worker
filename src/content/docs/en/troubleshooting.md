## Sign-in and session problems

- **Login says the credentials are incorrect:** check the username or email and password. Only active accounts can sign in. Repeated failures are rate-limited; wait for the retry window.
- **A form says the security token is invalid:** refresh the page and try again. Write requests need the CSRF cookie and `X-CSRF-Token` header; stale tabs can fail.
- **Dashboard redirects to login:** the Dashboard requires an active member session. Sign in, then open `/dashboard` again.
- **A reviewer endpoint returns forbidden:** only accounts with a `reviewer` or `admin` role in `user_roles` can use reviewer endpoints. Ordinary members receive 403.
- **Password change:** changing your password signs out other sessions. Your current session remains active.

## Missing guest content

Guest short links, text shares, and Bio Pages belong to the browser cookie that created them.

- Use the same browser and keep cookies enabled.
- Clearing cookies, using private browsing, or switching browsers can make guest content unreachable.
- Signing in does not automatically move guest links or text shares. Only a guest Bio Page can be explicitly claimed, and only from the browser that owns it and before cookies are cleared.

## Quota and validation errors

- **Daily quota reached:** guests get 5 links per day; Free Members 10, Moderators 20, Administrators unlimited. Quota resets at midnight Asia/Bangkok. Deleting a link does not restore used quota.
- **Alias rejected:** use 3-32 lowercase letters, numbers, hyphens, or underscores. Reserved route names such as `docs`, `api`, `dashboard`, `appeal`, and `bio` cannot be aliases.
- **Destination URL rejected:** only complete `http://` or `https://` addresses up to 2048 characters are accepted.
- **Text share too large:** guests are limited to 32 KiB. Members get 256 KiB (FREE), 512 KiB (MOD), or up to 1 MiB (ADMIN) per text share.
- **Bio page limit reached:** delete a page before creating another. Guests can have 1; members can have 5 (FREE), 10 (MOD), or unlimited (ADMIN).

## Password and unlock problems

- **Wrong password:** check the exact password set by the owner. Repeated attempts are rate-limited.
- **Unlock expired:** grants last 30 minutes. Enter the password again.
- **Password stopped working:** the owner may have changed or removed it; changing a password invalidates every previous grant.
- **Private text share shows not found:** only the signed-in owner can open a private text share.
- **Expired text share:** expired text shares stop opening immediately. Ask the owner for a new text share.
- **Share links and passwords:** share links never contain passwords. Give the password separately through a safe channel, and note that recipients need it.

## Bio avatar and publishing problems

- **Avatar rejected:** upload PNG, JPEG, or WebP up to 2 MB. The file content is checked, not just the file extension.
- **Custom avatar limit:** a custom Bio avatar can be updated once per day per page, resetting at midnight Asia/Bangkok. Account avatars have no daily update limit.
- **Public Bio URL shows not found:** make sure the page is published, the username is correct, and the page is not password protected without an unlock.
- **Guest page missing after login:** claim it while still using the browser that owns the guest cookie.

## Appeal verification problems

- **DNS TXT record not found:** confirm the record name is `_thepaste-verify.<domain>` and wait for DNS propagation, then verify again.
- **Still unverified:** a reviewer can use the documented manual verification fallback. A domain email address alone never verifies ownership.
- **Appeal status lookup finds nothing:** check the reference carefully. Lookup is privacy-safe and returns the same not-found response for missing or unusable references.

> [!TIP]
> If an error keeps repeating, copy the request ID or error code shown in the response and check that you are on the current deployment before retrying.
