# Changelog

All notable changes to this package. Websites pin a version tag, so read this before updating.

## 0.3.0 (2026-11-30)

- New `sectionOrder` setting in `connect-content.config.json`: the order sections appear in the
  dashboard. Without it, sections follow where their first `t()` appears in the code, which can
  put a section read at the top of a component (for example contact details) before the hero.

## 0.2.0 (2026-11-29)

- New `hideBuiltInSections` setting in `connect-content.config.json`. Once a website shows texts
  with `t()` instead of a built-in section (for example the homepage hero), list that section and
  the dashboard stops showing it to editors. Its published content is still served, so a website
  can fall back to it.
- New `copyBuiltInValues` setting: maps built-in fields to the `t()` texts that replace them. In
  the build that first hides a section, its published values are copied into those texts as
  drafts. The build log reports what was copied and what was skipped.
- Both need an Evolving Connect backend from 2026-11-29 or later; older backends ignore them.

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
