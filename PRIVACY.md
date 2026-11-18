# Bookmrk Privacy Policy

Last updated: 18 November 2026

Bookmrk is an open-source browser extension that replaces your New Tab page with a bookmark manager. It has no account system, no analytics, no telemetry, no advertising and no sync server.

## What is stored, and where

Your pages, boards, bookmarks, tags and settings are stored only in your browser's local extension storage on your device. They are never uploaded anywhere by Bookmrk. You can export them to a JSON file, or delete them by removing the extension.

If you use "Import Chrome bookmarks", Bookmrk reads your browser bookmarks once, on that click, and copies them into local storage. It never changes or deletes your browser bookmarks.

## The one thing that sends personal data: the Support form

Settings → Support lets you send a help request. **Only when you fill it in and press send**, the email address and message you typed, plus a timestamp, are posted to the notification service [ntfy.sh](https://ntfy.sh) so the developer can read and reply. Nothing is sent if you never use the form.

- Used only to answer your request. Never sold, shared for advertising, or used for anything else.
- ntfy.sh is a third-party public relay with its own [privacy policy](https://ntfy.sh/docs/privacy/). Don't put anything in the message you would not want a third-party service to handle.
- To have a request deleted, open an issue at https://github.com/sarvan-2187/Bookmrk/issues.

## Other network requests

These happen as a direct result of what you do. They carry no personal data beyond what any web request carries (your IP address, as seen by that server):

| Request | When |
|---|---|
| The bookmarked page, and its web app manifest | When you add a bookmark: read once for its description and icon |
| Favicon services (`www.google.com/s2/favicons`, `icons.duckduckgo.com`) | To show a site's icon when the browser's own icon cache has none. Only the site's hostname is sent |
| `images.unsplash.com` | Only if you pick a built-in background preset |
| A background image URL you enter | Only if you set one. Uploaded images stay local |
| Your default search engine (or Google search as a fallback) | Only when you search from Zen mode |

## Permissions

`storage` keeps your data locally. `bookmarks` is used only for import. `tabs`, `contextMenus` and the keyboard shortcut save the current tab when you ask. `search` sends Zen-mode searches to your default search engine. `favicon` reads site icons from the browser's local cache. Access to all sites is used to read a page you bookmark and to show the Quick Save confirmation on the page you are on. The content script reads nothing from pages.

## Changes

Changes to this policy are published in this file; its history is visible on GitHub.

## Contact

https://github.com/sarvan-2187/Bookmrk/issues
