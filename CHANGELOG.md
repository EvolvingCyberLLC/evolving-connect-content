# Changelog

All notable changes to this package. Websites pin a version tag, so read this before updating.

## 0.1.1 (2026-11-29)

- `scan` and `sync` ignore `t()` calls inside comments, so usage examples and commented-out
  code are no longer registered. Skipped: JSX `{/* */}` and HTML `<!-- -->` comments, and
  `//` or `/* */` comments that start a line.

## 0.1.0 (2026-11-29)

First release.

- `t(key, default, options?)` shows the published text from Evolving Connect, or the default.
- `loadContent`, `loadTexts`, `fetchTexts`, `createT` and `textsUrl` for servers, build scripts
  and browsers.
- `ContentProvider` and `useT` for React client components (`@evolving-connect/content/react`).
- `connect-content scan`, `sync` and `pull`.
- The CLI also reads `VITE_EVOLVING_API_URL` and `VITE_EVOLVING_SITE_KEY`, and `apiUrl`,
  `siteKey` and `locale` from `connect-content.config.json`.
