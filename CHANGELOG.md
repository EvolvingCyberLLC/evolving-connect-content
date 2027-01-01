# Changelog

All notable changes to this package. Websites pin a version tag, so read this before updating.

## 0.6.0 (2027-01-01)

- New `tHtml(key, default)`: like `t()`, but returns HTML with the editor's styling (bold, italic,
  underline, strikethrough, new lines, font, size, color). In React use `useTHtml()` with
  `<StyledText>`, after passing `formatted` to `ContentProvider`. `pull --formatted-out <file>` saves it.
- New live preview: the dashboard shows unpublished texts and photos on the real website.
  `ContentProvider` starts it by itself; Astro websites call `startPreview()` from
  `@evolving-connect/content/preview`. Visitors are not affected.
- New `@evolving-connect/content/fonts.css` with the fonts editors can choose.
- `img()` also returns `key`, for `data-connect-photo`.
- `scan` and `sync` now read calls to `tHtml(...)`. A website with its own function of that name sets
  `htmlFunctions` in the config file, for example `[]`.
- New [license](LICENSE): the package may be used only to connect a website or app to Evolving Connect.
- Websites that change nothing else keep working as before.

## 0.5.0 (2026-12-27)

- New `img(key, defaultUrl, { alt })`: makes an image editable in the dashboard. `loadContent`
  returns it next to `t`; client components use `useImg()` after passing `images` to
  `ContentProvider`. `pull --images-out <file>` saves published images for static builds.
- `scan` and `sync` now read calls to `img(...)`. A website with its own function of that name sets
  `imageFunctions` in the config file, for example `[]`.
- `img()` needs an Evolving Connect backend that supports images; an older one refuses the sync.
  Websites that only use `t()` need no changes.

## 0.4.0 (2026-12-01)

- New `renamedKeys` setting: old key to new key. When code renames or moves a text, the sync
  copies the wording editors gave the old key into the new key as a draft, so it is not lost.
- `sync` warns when keys leave the code while they still have published wording, the usual sign
  of a rename, and shows the `renamedKeys` entry to add.
- New `rebuildOnPublish` setting. Websites that show texts without a rebuild (Next.js, browser
  loading) set it to `false`, so publishing texts does not use one of their daily rebuilds.
- `scan` and `sync` warn about list callbacks that hide the text function, such as
  `items.map((t) => ...)`, in files that call `t()`.
- `pull` no longer ends its "API URL is missing" warning with two periods.
- `renamedKeys` and `rebuildOnPublish` need an Evolving Connect backend from 2026-12-01 or later;
  older backends ignore them.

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
