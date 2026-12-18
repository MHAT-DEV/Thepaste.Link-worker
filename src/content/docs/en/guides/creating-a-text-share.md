## Before you start

Text Sharing lives on the home Smart Create Workspace **Text Sharing** tab (แชร์ข้อความ) and in the Text Sharing management screens.

- Guests can create **Unlisted** text shares up to **32 KiB** each.
- Members can create **Public**, **Unlisted**, or **Private** text shares: **256 KiB** each for FREE, **512 KiB** for MOD, and up to **1 MiB** for ADMIN.
- Guests cannot create Private text shares.
- On the home workspace, switching between **Short URL**, **Text Sharing**, and **Link-in-Bio** keeps your entered form data until you submit or explicitly choose to create another resource.

## Create a text share

1. Select the **Text Sharing** tab in the Smart Create Workspace.
2. Optionally add a title (up to 120 characters).
3. Enter or drop your UTF-8 content. Indentation and whitespace are preserved.
4. Choose a content format: Plain Text, Formatted Text, Source Code, Configuration Files, JSON, XML, YAML, Markdown, Logs, Terminal Output, SQL, or Other UTF-8 Text.
5. For Source Code, choose a syntax language or let auto-detection suggest one. Highlighting never executes code.
6. Choose visibility. Guests can choose **Unlisted** only; members can also choose **Public** or **Private**.
7. Optionally choose an expiration: 10 minutes, 1 hour, 1 day, 7 days, 30 days, a custom future date up to 365 days ahead, or **Never**.
8. Optionally set a password between 8 and 128 characters.
9. Select **Share text**.

Success appears only after the server validates UTF-8 content, content type, and limits, then stores the text share.

## Share the result

When creation succeeds, the active form collapses and the result appears in the same workspace panel.

- The generated text share URL remains visible and can be copied with **Copy link**.
- The result explains when the text share is private or password protected.
- **Share** offers Facebook, X, LINE, Telegram, WhatsApp, Reddit, Email, and native sharing when supported.
- Sharing uses only the generated URL, optional non-private title, and translated interface text. Shared text content, passwords, session cookies, and access grants are never included.
- A private text share shows a clear private warning. Recipients cannot open it unless they are signed in as the owner.
- A password-protected text share shows a reminder that recipients need the password. The password is never shared automatically.

## Start another creation

From the result you can:

- Select **Share Another Text** to reset the fields and show a fresh Text Sharing form in the same workspace.
- Select **Shorten Another Link** to switch to a fresh Short URL form in the same workspace without reloading the page.

Existing text shares are never deleted when you switch creation types.

## Manage later

- **Guests:** open **Management → Text Sharing Management** (`/pastes`). Guest text shares and their passwords stay tied to this browser cookie.
- **Members:** open **Dashboard → Text Sharing** (`/dashboard/pastes`) to search, view, edit, change visibility or expiry, remove passwords, or delete text shares.

> [!NOTE]
> Expired text shares stop opening immediately. A custom expiry date must be in the future and within 365 days.
