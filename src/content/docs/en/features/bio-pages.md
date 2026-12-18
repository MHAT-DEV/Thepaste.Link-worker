## Profile limits

| Item | Guest | Member |
| --- | --- | --- |
| Bio Pages | 1 | FREE 5 · MOD 10 · ADMIN unlimited |
| Links per page | 10 | 10 |
| Active links shown before More | 5 | 5 |
| Public address | `/u/:bioUsername` | `/u/:memberUsername` |

- The page title can be up to 80 characters; the description up to 280 characters.
- Bio usernames are 3-24 lowercase letters, numbers, or underscores and must not conflict with reserved names.
- Link titles are up to 80 characters and destinations must be complete `http://` or `https://` URLs up to 2048 characters.
- Each page has a theme preset plus validated colour choices and curated link icons.

## Multiple profiles and link management

Members can maintain multiple Bio Pages depending on tier: **5** for FREE, **10** for MOD, and unlimited for ADMIN. Each page has its own username, profile details, links, theme, avatar source, password, and publish state. Guests have one page.

Links can be added, edited, reordered, hidden, and deleted from the editor. Hidden links and links beyond the active set never appear on the public profile. The public page shows the first five active links and a **More** toggle for additional active links.

## Account avatar vs Bio Page avatar

- **Account avatar:** uploaded once in **Dashboard → Settings**, stored in R2, and available to every Bio Page that selects **Use account avatar**. It has no daily update limit.
- **Custom Bio avatar:** uploaded for one specific page and selectable as **Custom bio avatar**. It can be updated **once per day per page**, resetting at midnight Asia/Bangkok.
- Both accept PNG, JPEG, or WebP up to **2 MB**. File bytes are checked before storage.
- Switching avatar mode does not delete the other stored image; removing an avatar clears it.

## Publishing and password protection

- New Bio Pages are drafts until **Publish page** is selected.
- Unpublished pages show a not-found page publicly; the owner can still preview and edit them in the editor.
- Publishing requires a valid username and page details; the public profile is served at `/u/:username`.
- Password protection hides the profile, links, and avatar until the visitor unlocks the page.
- Unlock grants last **30 minutes** and are scoped to that page. Changing or removing the password revokes all previous visitor unlocks.
- Password values are 8-128 characters and stored as PBKDF2 hashes.

## Guest Bio claiming

Guest pages are tied to the browser cookie. After registering or signing in from the same browser, use **Claim guest page** in the Bio editor.

- The claim copies the guest page, username, links, avatar, and publish state into the member account.
- If the account already has a conflicting page or username, the claim is rejected without partial changes.
- The claim is explicit; signing in alone never transfers guest content.
- Guest content cannot be recovered after clearing cookies or changing browsers.

> [!TIP]
> Before clearing browser data, sign in and claim any guest Bio Page you want to keep.
