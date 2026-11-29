# @evolving-connect/content

Makes every text on a website editable from Evolving Connect, without giving editors access to the code.

```tsx
<h1>{t("home.hero.title", "Premium Door Security Solutions")}</h1>
```

- The **key** (`home.hero.title`) names the text. The dashboard shows it as Home › Hero › Title.
- The **default** is what the website shows until an editor publishes a change. If Evolving
  Connect is unreachable, the website still shows the defaults and never breaks.
- On every build, `connect-content sync` reads all `t()` calls and registers them, so new texts
  appear in the dashboard automatically.

## Writing texts

```ts
t("home.hero.title", "Premium Door Security Solutions")
t("home.hero.subtitle", "Protecting homes since 2010", { type: "multiline" })
t("home.seo.description", "Top-rated locks and doors in Springfield", {
  label: "Meta description",
  help: "Shown in Google results",
  max: 160,
})
```

Rules:

- Keys have at least three parts: `page.section.field`. Use `shared.` for texts on every page,
  such as `shared.footer.copyright`.
- Key, default and options must be **written out literally**. `t(someVariable, ...)` and
  `` `Hello ${name}` `` cannot be read by the build. `scan` warns about them.
- The same key can be used in several places, but always with the same default and options.
- `type`: `text` (default), `multiline`, `rich` (sanitised HTML), `url`, `email`, `phone`.
- `max` limits what editors can type. Without it: text 1,000, multiline 5,000, rich 20,000.
- Never rename a key once editors changed its text: the edited text stays with the old key.
  Changing the `type` of an edited key is refused by the sync.

## Environment

| Variable | Used by | Notes |
| --- | --- | --- |
| `CONNECT_API_URL` | website, CLI | Evolving Connect API origin. The CLI also reads `VITE_EVOLVING_API_URL`. |
| `CONNECT_SITE_KEY` | website, CLI | Site key of the website in the dashboard. The CLI also reads `VITE_EVOLVING_SITE_KEY`. |
| `SITE_LOCALE` | website, `pull` | Optional language, such as `en` or `ar` |
| `CONNECT_CONTENT_SYNC_TOKEN` | `sync` only | Created by an organization admin (`POST /api/v1/admin/site-content/sync-token?sourceId=`; a dashboard screen is coming). A **build secret**: never expose it to the browser, never commit it. |

## Next.js (App Router)

Texts refresh every 60 seconds without a rebuild.

```ts
// src/lib/content.ts
import { loadContent } from '@evolving-connect/content';

export const getContent = () => loadContent({ fetchInit: { next: { revalidate: 60 } } });
```

Server components:

```tsx
import { getContent } from '@/lib/content';

export default async function Home() {
  const { t } = await getContent();
  return <h1>{t("home.hero.title", "Premium Door Security Solutions")}</h1>;
}
```

Client components get the texts from a provider in the layout:

```tsx
// src/app/layout.tsx
import { ContentProvider } from '@evolving-connect/content/react';
import { getContent } from '@/lib/content';

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { texts } = await getContent();
  return (
    <html lang="en">
      <body>
        <ContentProvider texts={texts}>{children}</ContentProvider>
      </body>
    </html>
  );
}
```

```tsx
'use client';
import { useT } from '@evolving-connect/content/react';

export function ContactButton() {
  const t = useT();
  return <button>{t("shared.contact.button", "Get a free quote")}</button>;
}
```

Page metadata:

```ts
export async function generateMetadata() {
  const { t } = await getContent();
  return {
    title: t("home.seo.title", "Acme Locks | Springfield", { max: 60 }),
    description: t("home.seo.description", "Top-rated security doors", { type: "multiline", max: 160 }),
  };
}
```

`package.json`:

```json
"build": "connect-content sync && next build"
```

## Astro

Static builds read texts once, at build time. Publishing in the dashboard triggers the
website's deploy hook, which rebuilds the site. Hooks are capped at 5 rebuilds per website per
day; publishes after that go live with the next day's rebuild.

```astro
---
import { loadContent } from '@evolving-connect/content';
const { t } = await loadContent();
---
<h1>{t("about.hero.title", "About us")}</h1>
<p>{t("about.hero.body", "We have protected homes since 2010.", { type: "multiline" })}</p>
```

Astro reads `CONNECT_API_URL` and the other variables from `process.env` at build time.

```json
"build": "connect-content sync && astro build"
```

In server (SSR) mode, call `loadContent()` per request. Responses are cached for 60 seconds.

## React (Vite)

Do not fetch texts in the browser: visitors would see the defaults flash, and search engines
may index them. Save the published texts at build time instead:

```json
"build": "connect-content sync && connect-content pull --out src/connect-texts.json && vite build"
```

```tsx
// src/main.tsx
import texts from './connect-texts.json';
import { ContentProvider } from '@evolving-connect/content/react';

createRoot(document.getElementById('root')!).render(
  <ContentProvider texts={texts}>
    <App />
  </ContentProvider>,
);
```

```tsx
import { useT } from '@evolving-connect/content/react';

export function Hero() {
  const t = useT();
  return <h1>{t("home.hero.title", "Premium Door Security Solutions")}</h1>;
}
```

Add `src/connect-texts.json` to `.gitignore`. If Evolving Connect is down during a build, `pull`
keeps the previous file, or writes an empty one so the defaults show.

## CLI

```
connect-content scan                 List every t() text in the code and check it
connect-content sync [--required]    Register the texts with Evolving Connect
connect-content pull --out <file>    Save published texts as JSON for static builds
```

- `sync` refuses to send anything while the code has a problem, and fails the build if Evolving
  Connect rejects the texts (bad token, invalid key).
- If the token is missing (local builds) or Evolving Connect is unreachable, `sync` and `pull`
  only warn. Add `--required` in CI to make that a failure.
- `sync --dry-run` prints what would be sent.

Optional `connect-content.config.json` in the website folder:

```json
{
  "apiUrl": "https://api.example.com",
  "siteKey": "main-website",
  "include": ["src"],
  "exclude": ["stories"],
  "functions": ["t"]
}
```

`apiUrl` and `siteKey` are used when no environment variable sets them. They are not secret, so the
file can be committed. Never put the sync token in it.

`include` defaults to `src`, `app`, `pages`, `components`, `layouts` and `lib`. Change `functions`
if the site already uses a `t()` from another library, for example `["ct"]`.

## Installing

```json
"dependencies": {
  "@evolving-connect/content": "github:EvolvingCyberLLC/evolving-connect-content#v0.1.0"
}
```

Pin a version tag. Update a website by changing the tag.

## Development

```
npm install
npm test
npm run build
```

The key rules in `src/keys.ts` mirror `ContentKeys` in the backend. Change both together.
