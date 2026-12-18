## Create a page

1. Open the **Link-in-Bio** tab on the home page or **Dashboard → Link-in-Bio** for members.
2. Select **Create Bio Page** to open the accessible creation dialog.
3. Enter a display title (up to 80 characters), an optional description (up to 280 characters), and a Bio username (3-24 lowercase letters, numbers, or underscores).
4. Optionally set a page password between 8 and 128 characters.
5. Confirm creation.

Guest limits are **1 Bio Page**. Member limits are **5** (FREE), **10** (MOD), and unlimited (ADMIN). If you already reached your limit, delete a page before creating another.

The public address is `/u/:username`. Member pages use the member username; guest pages use the Bio username chosen at creation.

## Add and arrange links

- Each Bio Page supports up to **10 links**.
- Each link needs a title (up to 80 characters) and an `http://` or `https://` destination (up to 2048 characters).
- Choose a curated icon, show or hide a link, and reorder links with the move up and move down controls.
- The public page shows the first **5 active links** and a **More** control for the rest.
- Only active links on a published page are visible publicly.

## Choose an avatar

Each Bio Page can use one of two avatar sources:

| Avatar source | Behaviour |
| --- | --- |
| Account avatar | Shared by every Bio Page that chooses it. Uploaded in Dashboard → Settings. No daily update limit. |
| Custom Bio avatar | Belongs only to that page. Can be changed once per day, resetting at midnight Asia/Bangkok. |

Avatar uploads accept PNG, JPEG, or WebP up to **2 MB**. File contents are checked before storage, and invalid files are rejected. You can remove an avatar at any time.

## Publish and protect

- New pages start as drafts. Select **Publish page** to make `/u/:username` public.
- **Unpublish page** returns the page to draft. Visitors see a not-found page instead of the profile.
- Adding a Bio password requires visitors to unlock the page before seeing its profile, links, or avatar. Unlocks last **30 minutes** and are scoped to that page.
- Changing or removing the password immediately invalidates previous visitor unlocks.

## Claim a guest page after registering

A guest Bio Page belongs to the browser cookie that created it. Signing in does not move it automatically.

1. Use the same browser that owns the guest page.
2. Sign in to a member account.
3. Open the Bio claim area and select **Claim guest page**.

The claim moves the page, its username, links, avatar, and publish state into the account when there is no conflicting page. Conflicting claims are rejected without partially changing either side.

> [!WARNING]
> If you clear cookies or switch browsers before claiming, the guest page can no longer be claimed.
