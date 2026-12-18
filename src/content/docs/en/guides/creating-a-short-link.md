## Before you start

Short URLs are available to guests and members from the home workspace **Short URL** tab.

- Guests can create **5 short links per day**.
- Members can create **10 per day (FREE)**, **20 per day (MOD)**, or unlimited links (**ADMIN**).
- The daily quota resets at midnight **Asia/Bangkok** time.
- Deleting a link does not restore today's quota.

## Create the link

1. Open the **Short URL** tab on the home page.
2. Enter a complete destination URL that starts with `http://` or `https://`.
3. Optionally enter a custom alias. Aliases are 3-32 lowercase letters, numbers, hyphens, or underscores, and reserved route names are blocked.
4. Optionally enter a password between 8 and 128 characters. Visitors must unlock the link before the countdown starts.
5. Select **Create short link**.

The form validates locally first, then waits for the server response. Success is shown only after the Worker confirms that the link was stored.

## Share the result

After the server confirms creation, the form collapses and the result replaces it inside the same panel.

- The generated short URL stays visible.
- **Copy** copies the generated URL.
- **Share** opens a compact panel with Facebook, X, LINE, Telegram, WhatsApp, Reddit, Email, and the native Web Share API when the browser supports it.
- Sharing uses only the generated short URL plus the selected interface language text. It never includes your password, destination query secrets, or session cookies.
- If the link is password protected, the interface reminds you that recipients need the password. The password itself is never placed in a share URL.

## Start another creation

From the short-link result you can:

- Select **Shorten Another Link** to reset the fields and show a fresh short-link form in the same panel.
- Select **Share Another Text** to switch the same workspace to a fresh Text Sharing form without reloading the page.

Existing links are not deleted when you start another creation.

## Manage later

- **Guests:** open **Management → Short URL Management** (`/links`). Access is tied to this browser cookie.
- **Members:** open **Dashboard → Short URLs** (`/dashboard/links`) to search, copy, edit destinations, pause or activate, and delete links.

> [!WARNING]
> Clearing browser cookies can permanently hide guest links. Sign in before creating links you need to keep long-term.
