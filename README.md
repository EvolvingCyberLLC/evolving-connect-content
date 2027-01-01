# @evolving-connect/content

Makes the texts of a website editable from the **Evolving Connect** dashboard, so SEO and content
people can change wording without access to the website's code.

```jsx
<h1>{t("home.hero.title", "Premium Security Doors")}</h1>
```

The developer wraps each text in `t()` once. From then on, editors change it in the dashboard, a
publisher approves it, and the website shows the new text. No code change, no repository access.

**Contents:**
[How it works](#how-it-works) ·
[Before you start](#before-you-start) ·
[Quick start](#quick-start) ·
[Installing and updating](#installing-and-updating) ·
[Writing texts](#writing-texts) ·
[Images](#images) ·
[Styling](#styling) ·
[Live preview](#live-preview) ·
[Choosing keys](#choosing-keys) ·
[Next.js](#nextjs-app-router) ·
[Astro](#astro) ·
[React (Vite)](#react-vite) ·
[Hosting and deploys](#hosting-and-deploys) ·
[When the code changes](#when-the-code-changes) ·
[Editing in the dashboard](#editing-in-the-dashboard) ·
[CLI reference](#cli-reference) ·
[API reference](#api-reference) ·
[Troubleshooting](#troubleshooting) ·
[Limits](#limits) ·
[Security](#security) ·
[Maintaining this package](#maintaining-this-package) ·
[License](#license)

---

## How it works

```
 website code            build (Cloudflare, Vercel, CI)        Evolving Connect          website
 ────────────            ──────────────────────────────        ────────────────          ───────
 t("home.hero.title",    connect-content sync      ───────►    Home › Hero › Title
   "Premium Security       reads every t() call                  editor changes it,
    Doors")                and registers it                      publisher publishes
                                                                         │
                                                                         ▼
                                                               published texts  ───────►  shows the
                                                                                          published text
```

1. **Key and default.** `t("home.hero.title", "Premium Security Doors")` names the text
   (`home.hero.title`) and gives the text the website shows until someone publishes a change.
2. **Sync on every build.** `connect-content sync` scans the code and sends every key and default
   to Evolving Connect. New texts appear in the dashboard automatically, grouped by page: the key
   `home.hero.title` shows as **Home › Hero › Title**.
3. **Edit, review, publish.** Editors save drafts. A publisher compares old and new text and
   publishes. Nothing changes on the live website before that.
4. **The website reads published texts.** `t()` returns the published text, or the default when
   nothing is published. If Evolving Connect is unreachable, the website shows the defaults and
   keeps working.

**Who does what**

| Person | Does | Needs |
| --- | --- | --- |
| Developer | Wraps texts in `t()`, sets up the build once | This README |
| Organization admin | Creates the website's sync token | `ORG_ADMIN` role in Evolving Connect |
| Editor (for example a new SEO hire) | Changes texts, saves drafts | `CONTENT_EDITOR` role (cannot publish) |
| Publisher | Reviews and publishes drafts | A role with `site-content:publish` |

Editors only change **words**. Pages, sections and texts are created by developers in the code:
a new `t()` call is what makes a new field appear in the dashboard.

---

## Before you start

- [ ] The website exists in Evolving Connect (a **website source**) and you know its **site key**,
      for example `main-website`.
- [ ] The organization has the **Website content** module enabled.
- [ ] The website's **domain** is set on that website source in Evolving Connect. This is only
      needed if the website loads texts in the browser (see [React (Vite)](#react-vite)).
- [ ] Node.js 18.17 or newer for the build.
- [ ] You know the Evolving Connect API address, for example `https://api.example.com`.

---

## Quick start

These steps take a website from zero to editable texts. Framework details follow in later
sections.

**1. Install** (see [Installing and updating](#installing-and-updating)):

```json
"dependencies": {
  "@evolving-connect/content": "github:EvolvingCyberLLC/evolving-connect-content#v0.6.0"
}
```

Then run `npm install`.

**2. Wrap a text.** Keep the current wording as the default:

```jsx
// before
<h1>Premium Security Doors</h1>

// after
<h1>{t("home.hero.title", "Premium Security Doors")}</h1>
```

How you get `t` depends on the framework: [Next.js](#nextjs-app-router), [Astro](#astro),
[React (Vite)](#react-vite).

**3. Check it locally:**

```
npx connect-content scan
```

This lists every text and reports mistakes, such as a key with too few parts or one key used with
two different defaults. Nothing is sent.

**4. Add the sync to the build command** in `package.json`:

```json
"build": "connect-content sync && <your existing build>"
```

**5. Create the sync token.** An organization admin opens **Website content** in Evolving Connect,
selects the website, clicks **Website code sync**, then **Create token**, and copies the token. It
is shown only once.

**6. Give the build the settings.** In the host's environment variables (see
[Hosting and deploys](#hosting-and-deploys)):

| Variable | Value | Secret? |
| --- | --- | --- |
| `CONNECT_CONTENT_SYNC_TOKEN` | The token from step 5 | **Yes**, mark it secret or encrypted |
| `CONNECT_API_URL` | Evolving Connect API address | No |
| `CONNECT_SITE_KEY` | The website's site key | No |

Instead of the last two, websites built from the Evolving Connect website template can keep
using `VITE_EVOLVING_API_URL` and `VITE_EVOLVING_SITE_KEY`, or put `apiUrl` and `siteKey` in
[`connect-content.config.json`](#config-file).

**7. Deploy.** The build log shows a line like:

```
Synced 24 text(s): 24 added, 0 updated, 0 back in use, 0 no longer used.
```

The texts are now in the dashboard under **Website content**.

---

## Installing and updating

The package is installed straight from GitHub. It is not on the npm registry.

```json
"dependencies": {
  "@evolving-connect/content": "github:EvolvingCyberLLC/evolving-connect-content#v0.6.0"
}
```

or

```
npm install github:EvolvingCyberLLC/evolving-connect-content#v0.6.0
```

- **Always pin a version tag** (`#v0.6.0`). Without one, every build takes the latest code on
  `main`, and a change there could break the website unannounced.
- **To update**, change the tag, run `npm install`, run `npx connect-content scan`, and deploy.
  See [CHANGELOG.md](CHANGELOG.md) for what changed.
- The package builds itself when installed, so no extra build step is needed.
- No access token is needed: the repository is public. It contains no secrets and no client data.

---

## Writing texts

```js
t(key, defaultText)
t(key, defaultText, options)
```

```js
t("home.hero.title", "Premium Security Doors")

t("home.hero.subtitle", "Protecting homes since 2010", { type: "multiline" })

t("home.seo.description", "Top-rated security doors and window guards.", {
  type: "multiline",
  label: "Meta description",
  help: "Shown under the title in Google results",
  max: 160,
})
```

**Options.** All are optional and are read only by the build. They have no effect at runtime.

| Option | Meaning | Default |
| --- | --- | --- |
| `type` | What kind of text the editor sees (below) | `"text"` |
| `label` | Field name shown to editors | The last part of the key, made readable (`buttonText` → "Button text") |
| `help` | Hint shown under the field | None |
| `max` | Maximum characters an editor may type (1 to 20,000) | Per type, below |

**Types**

| `type` | Editor gets | Default `max` | Notes |
| --- | --- | --- | --- |
| `text` | One-line input | 1,000 | Headings, buttons, labels |
| `multiline` | Text area, keeps line breaks | 5,000 | Paragraphs, addresses |
| `rich` | Rich text editor | 20,000 | Returns HTML. Evolving Connect removes scripts and unsafe tags before saving. Render it with `dangerouslySetInnerHTML`. |
| `url` | Link input | 2,000 | Only `https://`, `http://`, `/path` or `#anchor` |
| `email` | Email input | 254 | |
| `phone` | Phone input | 40 | |

Editors style `text` and `multiline` fields with buttons (see [Styling](#styling)). They cannot type HTML into `text` or `multiline` fields: any tags are removed.

**Rules.** The build checks these and refuses to sync when one is broken.

1. **Write the key, default and options as plain literals.** The build reads the source code; it
   does not run it.
   ```js
   t("home.hero.title", "Welcome")           // ✔
   t(`home.${page}.title`, "Welcome")        // ✘ key built at runtime: cannot be edited
   t("home.hero.title", `Hello ${name}`)     // ✘ default contains ${...}
   t("home.hero.title", "Long text " +
     "split over two lines")                 // ✔ joined string literals are fine
   ```
   `scan` warns about calls it cannot read.
2. **A default is required.** It is what visitors see until a change is published.
3. **One key, one meaning.** The same key may be used in several places (for example a phone
   number in the header and footer), but always with the same default and options.
4. **The default must fit its `max`.**

Calls inside comments are ignored, so usage examples and commented-out code are not registered.
This covers JSX `{/* */}` and HTML `<!-- -->` comments and `//` or `/* */` comments that start a
line. A comment after code on the same line (`foo(); // t("a.b.c", "x")`) is still read.

---

## Images

`img()` makes a photo editable, the way `t()` does for a text. Editors choose or upload the photo
and write its alternative text in the dashboard.

```jsx
const photo = img("services.weddings.photo", "/images/weddings.webp", {
  alt: "Bridal bouquet in ivory and wine",
  help: "Portrait photos work best",
});

<img src={photo.url} alt={photo.alt} />
```

| Part | Meaning |
| --- | --- |
| Key | Same rules as texts: `page.section.field` |
| Default address | Shown until an image is published. A path on the website (`/images/x.webp`, so the file belongs in `public/`) or an `https://` address. An imported file (`import photo from "./x.webp"`) cannot be read by the build. |
| `alt` | Required: describes the default image. Use `alt: ""` for a decorative one. |
| `label`, `help` | Optional, as for texts |

Get `img` where you get `t`:

- **Next.js, Astro:** `const { t, img } = await loadContent();`
- **Client components:** pass the images to the provider, `<ContentProvider texts={texts} images={images}>`,
  then `const img = useImg();`. `loadContent` and `loadPublished` return both in one request.
- **Vite, read during the build:** `connect-content pull --out src/connect-texts.json --images-out src/connect-images.json`

Good to know:

- When an editor publishes an image without alternative text, `alt` is empty. The default's
  description is not reused, because it describes another photo.
- Published images come from the Evolving Connect address. Allow it in the website's
  Content-Security-Policy (`img-src`) and, with `next/image`, in `images.remotePatterns`.
- Each `img()` is one fixed place on the page. Galleries that editors can add to are not supported yet.
- The website already has its own `img()` function? Set `imageFunctions` in the
  [config file](#config-file).
- Images need an Evolving Connect backend that supports them; an older one refuses the sync.
- Add `data-connect-photo={photo.key}` to the `<img>` so the [live preview](#live-preview) can show a
  newly chosen photo.

---

## Styling

Editors can make words bold, italic, underlined or struck through, add new lines, and choose a font,
size and color. `t()` returns the words only. `tHtml()` takes the same arguments and returns HTML with
the styling:

```astro
---
import { loadContent } from '@evolving-connect/content';
import '@evolving-connect/content/fonts.css';
const { t, tHtml } = await loadContent();
---
<h1 set:html={tHtml("home.hero.title", "Premium Security Doors")} />
```

```jsx
import { StyledText, useTHtml } from '@evolving-connect/content/react';
import '@evolving-connect/content/fonts.css';

export function Hero() {
  const tHtml = useTHtml();
  return <h1><StyledText html={tHtml("home.hero.title", "Premium Security Doors")} /></h1>;
}
```

- **Use `tHtml()` for words people read on the page.** Keep `t()` for page titles, `alt`,
  `placeholder`, `aria-label`, links and dropdown choices: those cannot hold HTML.
- Pass the styling to the provider: `<ContentProvider texts={texts} formatted={formatted} images={images}>`.
  `loadContent` and `loadPublished` return `formatted`; `pull --formatted-out <file>` saves it.
- Import `fonts.css` once. It holds the fonts editors can choose; browsers download only those a page uses.
- Sizes of 40 pixels and more shrink on phones.
- Evolving Connect makes the styling safe before saving it, and plain texts are escaped, so
  `tHtml()` can be used as HTML. Never pass it text from anywhere else.
- The website already has its own `tHtml()`? Set `htmlFunctions` in the [config file](#config-file).

---

## Live preview

The dashboard can show the real website while an editor types, before anything is published.

| Website | What to do |
| --- | --- |
| React, Next.js | Nothing: `<ContentProvider>` starts it. Texts from `useT`, `useTHtml` and `useImg` update. |
| Astro | Add the script below to the layout. Texts from `tHtml()` and photos with `data-connect-photo` update. |
| Next.js server components | As for Astro, but `<ContentProvider>` in the layout is enough to start it. |

```astro
<script>
  import { startPreview } from '@evolving-connect/content/preview';
  startPreview();
</script>
```

Good to know:

- Visitors are not affected. It only starts inside a frame, only accepts messages from the
  Evolving Connect dashboard, and never saves anything. Dashboards on another address: pass
  `startPreview({ dashboards: ["https://dashboard.example.com"] })` or
  `<ContentProvider preview={["https://dashboard.example.com"]}>`. `preview={false}` turns it off.
- The website's domain must be set in Evolving Connect and use `https`.
- The website must allow the dashboard to frame it. If it sends `X-Frame-Options`, remove that header
  and send `Content-Security-Policy: frame-ancestors 'self' https://evolvingconnect.com https://www.evolvingconnect.com`.
- The dashboard opens the page named by the first part of the key: `services.intro.title` opens
  `/services`; `home.` and `shared.` open `/`. When the address differs, editors can click
  through to the page inside the preview.
- Words shown with plain `t()` in Astro and server components do not update. Use `tHtml()`.
- A website that never answers gets the dashboard's simple preview instead.

---

## Choosing keys

A key has **at least three parts**, `page.section.field`, and at most eight. Each part uses
letters, digits, `_` or `-` and starts with a letter or digit. The whole key is at most 160
characters.

| Part | Becomes in the dashboard | Examples |
| --- | --- | --- |
| page | A group in the side menu | `home`, `about`, `services`, `contact`, `shared` |
| section (one or more parts) | An entry under that page | `hero`, `faq`, `door-repair.hero` |
| field | One field in the form | `title`, `subtitle`, `buttonText`, `buttonLink` |

Good keys:

```
home.hero.title                  Home › Hero › Title
home.hero.buttonText             Home › Hero › Button text
services.door-repair.hero.title  Services › Door repair › Hero › Title
shared.footer.copyright          Shared › Footer › Copyright
home.seo.description             Home › Seo › Description
```

Guidelines:

- **Name keys after where the text is, not what it says.** `home.hero.title`, not
  `home.hero.premiumSecurityDoors`. The wording will change; the key must not.
- **Use `shared.` for texts on every page**: header, footer, contact details.
- **Put page titles and meta descriptions in `<page>.seo.*`**, with `max: 60` for titles and
  `max: 160` for descriptions.
- **Keep one section to roughly 3 to 10 fields**, as they appear together on the page. Editors
  publish a whole section at once.
- **Choose carefully: renaming a key later loses its edited text** (see
  [When the code changes](#when-the-code-changes)).

Two-part keys such as `seo.title` are refused, so they can never clash with Evolving Connect's
built-in sections.

---

## Next.js (App Router)

Texts are read on the server and refreshed every 60 seconds, so published changes go live within
about a minute without a rebuild.

Create a helper:

```js
// src/lib/content.js
import { loadContent } from '@evolving-connect/content';

export const getContent = () => loadContent({ fetchInit: { next: { revalidate: 60 } } });
```

**Server components:**

```jsx
import { getContent } from '@/lib/content';

export default async function Home() {
  const { t } = await getContent();
  return <h1>{t("home.hero.title", "Premium Security Doors")}</h1>;
}
```

**Client components** (`'use client'`) cannot await, so load the texts once in the layout and pass
them down:

```jsx
// src/app/layout.jsx
import { ContentProvider } from '@evolving-connect/content/react';
import { getContent } from '@/lib/content';

export default async function RootLayout({ children }) {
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

```jsx
'use client';
import { useT } from '@evolving-connect/content/react';

export function ContactButton() {
  const t = useT();
  return <button>{t("shared.contact.button", "Get a free quote")}</button>;
}
```

**Page titles and descriptions:**

```js
export async function generateMetadata() {
  const { t } = await getContent();
  return {
    title: t("home.seo.title", "Acme Security | Security Doors", { max: 60 }),
    description: t("home.seo.description", "Top-rated security doors.", { type: "multiline", max: 160 }),
  };
}
```

**Build:**

```json
"build": "connect-content sync && next build"
```

`loadContent` reads `CONNECT_API_URL`, `CONNECT_SITE_KEY` and `SITE_LOCALE` from the environment.

---

## Astro

Static Astro sites read texts once, during the build.

```astro
---
import { loadContent } from '@evolving-connect/content';
const { t } = await loadContent();
---
<h1>{t("about.hero.title", "About us")}</h1>
<p>{t("about.hero.body", "We have protected homes since 2010.", { type: "multiline" })}</p>
```

```json
"build": "connect-content sync && astro build"
```

Because texts are baked into the pages, **publishing must trigger a rebuild**. Add the host's
deploy hook in Evolving Connect under **Blog › Deploys** (see
[Hosting and deploys](#hosting-and-deploys)). Deploy hooks
are capped at 10 rebuilds per website per day; publishes after that go live with the next day's
first rebuild.

In server mode (SSR), call `loadContent()` in each page. Texts are then live within about a
minute, with no rebuild.

---

## React (Vite)

A Vite app runs in the browser, so pick one of two ways to get the texts.

### Option A: read texts during the build (best for SEO)

The texts are in the HTML and JavaScript from the first moment. Publishing needs a rebuild, as
for [Astro](#astro).

```json
"build": "connect-content sync && connect-content pull --out src/connect-texts.json && vite build"
```

```jsx
// src/main.jsx
import { createRoot } from 'react-dom/client';
import { ContentProvider } from '@evolving-connect/content/react';
import texts from './connect-texts.json';
import App from './App';

createRoot(document.getElementById('root')).render(
  <ContentProvider texts={texts}>
    <App />
  </ContentProvider>,
);
```

Add `src/connect-texts.json` to `.gitignore`. If Evolving Connect is down during a build, `pull`
keeps the previous file, or writes an empty one so the defaults show.

### Option B: read texts in the browser (live within a minute)

Published texts appear within about a minute, with no rebuild and no daily limit. The page first
renders with the defaults and switches to the published texts a moment later. Search engines
that run JavaScript (Google does) index the published texts.

```jsx
// src/main.jsx
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ContentProvider } from '@evolving-connect/content/react';
import { loadTexts } from '@evolving-connect/content';
import App from './App';

function Root() {
  const [texts, setTexts] = useState({});
  useEffect(() => {
    loadTexts({
      apiUrl: import.meta.env.VITE_EVOLVING_API_URL,
      siteKey: import.meta.env.VITE_EVOLVING_SITE_KEY,
    }).then(setTexts);
  }, []);
  return (
    <ContentProvider texts={texts}>
      <App />
    </ContentProvider>
  );
}

createRoot(document.getElementById('root')).render(<Root />);
```

In the browser, `process.env` does not exist, so pass `apiUrl` and `siteKey` from
`import.meta.env` as shown. The website's domain must be set on its website source in Evolving
Connect, or the browser blocks the request (see [Troubleshooting](#troubleshooting)).

The build still needs the sync:

```json
"build": "connect-content sync && vite build"
```

**In either option, components use `useT`:**

```jsx
import { useT } from '@evolving-connect/content/react';

export function Hero() {
  const t = useT();
  return <h1>{t("home.hero.title", "Premium Security Doors")}</h1>;
}
```

Websites built from the Evolving Connect website template already load website content in the
browser. They use Option B through the template's own provider; see the template's README.

---

## Hosting and deploys

The sync runs inside the website's normal build, so nothing extra is deployed. Wherever the build
runs, it needs the [variables from the quick start](#quick-start).

### Cloudflare Pages

1. **Settings › Build › Build command:** `npm run build`, with `connect-content sync` at the start
   of the `build` script in `package.json`.
2. **Settings › Variables and secrets:** add `CONNECT_CONTENT_SYNC_TOKEN` as a **Secret**, and
   `CONNECT_API_URL` / `CONNECT_SITE_KEY` (or the template's `VITE_EVOLVING_*` names) as plain
   text. Add them to both **Production** and **Preview** if previews should sync. Preview builds
   register texts too, so if a preview branch removes texts, they become "no longer used" until
   the next production build brings them back.
3. **Static sites only** (Astro static, Vite Option A): **Settings › Builds › Deploy hooks**, create
   a hook and paste it into Evolving Connect under **Blog › Deploys** for that website. Publishing
   website texts uses the same hook, so the site rebuilds after every publish.

   A website that shows its texts without a rebuild (Next.js, Vite Option B, the website template)
   sets `"rebuildOnPublish": false` in `connect-content.config.json`. Publishing texts then keeps
   the website's daily rebuilds (5 per day, shared with the blog) for the changes that need them.
   Built-in sections and SEO still rebuild.

### Vercel and Netlify

Same as Cloudflare: put `connect-content sync` in the build script, add the token as a sensitive
environment variable, and add the deploy hook for static sites.

### GitHub Actions or other CI

```yaml
- run: npm ci
- run: npx connect-content sync --required
  env:
    CONNECT_API_URL: ${{ vars.CONNECT_API_URL }}
    CONNECT_SITE_KEY: ${{ vars.CONNECT_SITE_KEY }}
    CONNECT_CONTENT_SYNC_TOKEN: ${{ secrets.CONNECT_CONTENT_SYNC_TOKEN }}
- run: npm run build
```

`--required` makes the step fail if the token is missing or Evolving Connect is unreachable.
Without it, those cases only print a warning so the website still deploys.

### Local builds

Developers do not need the token. Without it, `sync` checks the texts locally, prints
`Skipping sync: CONNECT_CONTENT_SYNC_TOKEN not set.` and the build continues.

---

## When the code changes

| You change in the code | What happens in Evolving Connect |
| --- | --- |
| Add a `t()` call | The next sync adds it. It appears in the dashboard with its default. |
| Change a default text | The dashboard shows the new default. Edited texts are kept: an edit always wins over the default. |
| Change `label`, `help` or `max` | Updated on the next sync. |
| Remove a `t()` call | The key becomes **no longer used**: hidden from editors, but its edited text is kept. If the key comes back, its text comes back with it. |
| **Rename or move a key** | Treated as removing the old key and adding a new one. **The edited text stays on the old key**, and the new key starts from its default. List the rename in `renamedKeys` (`{ "home.contact.email": "shared.contact.email" }`) and the next sync copies the old wording into the new key as a draft for editors to publish. Without it, the build log warns about every removed key that still has published wording. |
| Change `type` of a key that was never edited | Allowed. |
| Change `type` of a key that was edited | **Refused** with an error, because the edited text might not fit the new type. Use a new key instead. |
| A mistake (bad key, duplicate with different default, ...) | The sync sends **nothing** and fails the build, listing every problem. The website keeps its previous texts. |

The sync never changes or deletes what editors wrote.

---

## Editing in the dashboard

For reference when explaining the workflow to editors:

1. Open **Website content** in Evolving Connect and select the website.
2. The side menu lists the website's pages and sections, built from the keys. The search box
   finds a section by the words on the website.
3. An empty field shows the website's default. **Start from default** copies it in to edit it;
   **Use website default** clears an edit.
4. **Save draft** stores the change without touching the live website.
5. A publisher clicks **Review & publish**, compares the live text with the new text, and
   publishes.
6. **History** lists earlier published versions. **Restore to draft** brings one back as a draft,
   which is then published as usual.

The built-in sections (branding, contact, footer, SEO and so on) remain under
**Website settings**, except those the website lists in `hideBuiltInSections`.

---

## CLI reference

```
connect-content scan                 List every t() text and img() image in the code and check them
connect-content sync [--required]    Register them with Evolving Connect
connect-content pull --out <file>    Save published texts as JSON for static builds
```

| Flag | Commands | Meaning |
| --- | --- | --- |
| `--root <dir>` | all | Website folder. Default: current folder |
| `--api-url <url>` | sync, pull | Overrides the API address |
| `--site-key <key>` | sync, pull | Overrides the site key |
| `--locale <tag>` | pull | Language to save, such as `en` or `ar` |
| `--out <file>` | pull | Where to write the JSON |
| `--images-out <file>` | pull | Also write the published images to this file |
| `--formatted-out <file>` | pull | Also write the styling of the texts to this file |
| `--required` | sync, pull | Fail instead of warning when the token is missing or the API is unreachable |
| `--dry-run` | sync | Print what would be sent, send nothing |

**Exit codes:** `0` success (or a warning-only skip), `1` problem to fix, `2` wrong usage.

### Environment variables

| Variable | Read by | Also accepted |
| --- | --- | --- |
| `CONNECT_API_URL` | CLI, `loadContent` on servers | `VITE_EVOLVING_API_URL`, `VITE_API_BASE_URL` (CLI) |
| `CONNECT_SITE_KEY` | CLI, `loadContent` on servers | `VITE_EVOLVING_SITE_KEY` (CLI) |
| `SITE_LOCALE` | `pull`, `loadContent` on servers | |
| `CONNECT_CONTENT_SYNC_TOKEN` | `sync` only | |

Order of precedence: command-line flag, then environment variable, then config file.

### Moving a built-in section into the code

Websites that first used Evolving Connect's built-in sections (for example **Homepage hero**) can
move those texts into `t()` without losing what editors published:

1. Wrap the texts with `t()`. Until the new text is published, show the built-in value, then the
   default, so the live site does not change.
2. Add the section to `hideBuiltInSections` and map its fields in `copyBuiltInValues`.
3. Deploy. Editors stop seeing the old section, and its published wording is waiting for them as
   drafts in the new texts. They review and publish.

Only hide a section once no page reads it any more.

### Config file

Optional `connect-content.config.json` in the website folder:

```json
{
  "apiUrl": "https://api.example.com",
  "siteKey": "main-website",
  "locale": "en",
  "include": ["src"],
  "exclude": ["stories"],
  "functions": ["t"],
  "sectionOrder": ["home.hero", "home.about", "home.contact"],
  "hideBuiltInSections": ["hero"],
  "copyBuiltInValues": {
    "hero.title": "home.hero.title",
    "hero.subtitle": "home.hero.subtitle"
  },
  "renamedKeys": { "home.contact.email": "shared.contact.email" },
  "rebuildOnPublish": false
}
```

| Field | Meaning | Default |
| --- | --- | --- |
| `apiUrl`, `siteKey`, `locale` | Used when no flag or variable sets them. Not secret, so the file can be committed. | None |
| `include` | Folders to scan | `src`, `app`, `pages`, `components`, `layouts`, `lib` (those that exist) |
| `exclude` | Folder or file names to skip anywhere | Always skips `node_modules`, `dist`, `build`, `.next`, `.astro` and other build folders |
| `hideBuiltInSections` | Built-in sections this website's code replaced with `t()` texts, such as `["hero"]`. Editors stop seeing them; their published content is still served, so the site can fall back to it. Any of `branding`, `contact`, `social`, `hero`, `about`, `businessHours`, `announcement`, `footer` (never `seo`). Leave a section out while any page still reads it. | None: nothing is hidden. Removing the setting leaves the last list in place; use `[]` to show everything again. |
| `copyBuiltInValues` | For sections in `hideBuiltInSections`: which built-in field each `t()` text replaces, such as `{ "hero.subtitle": "home.hero.subtitle" }`. In the build that first hides a section, everything it has published is copied into those texts **as drafts**, so editors see the live wording where they now edit it. Nothing changes on the website until they publish. Texts that already have a value are never overwritten; values that do not fit (too long, invalid link) are skipped and listed in the build log. | None: nothing is copied. |
| `renamedKeys` | Keys the code renamed or moved, old key to new key, such as `{ "home.contact.email": "shared.contact.email" }`. The old key's wording (published, else draft) is copied into the new key **as a draft**, once: a new key that already has a value is never overwritten, so the entry can stay in the file. The old key must no longer be in the code and the new one must be. | None: nothing is copied. |
| `rebuildOnPublish` | `false` when the website shows published texts without a rebuild (Next.js, browser loading). Publishing texts then does not fire the deploy hook. Built-in sections and SEO still do. | Unchanged; a website that never set it rebuilds on every publish. |
| `sectionOrder` | Sections in the order editors should see them, such as `["home.hero", "home.about", "home.contact"]`. An entry also matches the sections below it (`"home"` matches `home.hero`). Unlisted sections follow in code order. | Code order: where each section's first `t()` appears. |
| `functions` | Names of the text function | `["t"]`. Change it if the website already uses a `t()` from a translation library, for example `["ct"]`, and import ours under that name. |
| `htmlFunctions` | Names of the function that returns styled HTML | `["tHtml"]`. Use `[]` to read none. |
| `imageFunctions` | Names of the image function | `["img"]`. Use `[]` to read no images. |

**Never put the sync token in this file.**

Scanned file types: `.js`, `.jsx`, `.ts`, `.tsx`, `.mjs`, `.cjs`, `.astro`, `.vue`, `.svelte`,
`.mdx`. Calls written as `something.t(...)` are ignored.

---

## API reference

From `@evolving-connect/content`:

| Function | Returns | Use |
| --- | --- | --- |
| `loadContent(config?)` | `Promise<{ texts, t, formatted, tHtml, images, img }>` | Load published texts, styling and images and get a ready `t`, `tHtml` and `img`. Never throws: on failure, both return the defaults. |
| `loadPublished(config?)` | `Promise<{ texts, formatted, images }>` | All maps from one request. Never throws. |
| `loadTexts(config?)` | `Promise<Texts>` | The texts only. Never throws; returns `{}` on failure. |
| `fetchTexts(config?)` | `Promise<Texts>` | Like `loadTexts`, but throws on failure, for code that wants to handle errors itself. |
| `createT(texts)` | `t` | Builds `t` from texts you already have. |
| `createTHtml(texts, formatted)` | `tHtml` | Builds `tHtml` from texts and styling you already have. |
| `createImg(images)` | `img` | Builds `img` from images you already have. |
| `textsUrl(config?)` | `string` | The public URL the texts are read from. |
| `keyProblem(key)` | `string \| null` | Why a key is invalid, or `null`. |

`config` (all optional):

| Field | Meaning |
| --- | --- |
| `apiUrl` | API address. Default: `CONNECT_API_URL` |
| `siteKey` | Site key. Default: `CONNECT_SITE_KEY` |
| `locale` | Language. Default: `SITE_LOCALE`, then the website's default language |
| `timeoutMs` | Give up after this long and use defaults. Default: 5000 |
| `fetchInit` | Extra `fetch` options, such as Next.js `{ next: { revalidate: 60 } }` |
| `onError` | Called when texts could not be loaded. Default: a console warning |

From `@evolving-connect/content/react`:

| Export | Use |
| --- | --- |
| `<ContentProvider texts={texts} images={images}>` | Makes texts, and images when given, available to the components inside it. |
| `useT()` | Returns `t` for the nearest provider. Without a provider, every text shows its default. |
| `useTHtml()` | Returns `tHtml` for the nearest provider. |
| `useImg()` | Returns `img` for the nearest provider. |
| `<StyledText html={tHtml(...)} />` | Shows the HTML from `tHtml()` inside an element. |

From `@evolving-connect/content/preview`: `startPreview(options?)`, see [Live preview](#live-preview).

Behaviour of `t`: it returns the published text when there is one and it is not empty, otherwise
the default.

---

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| Build log: `Skipping sync: CONNECT_CONTENT_SYNC_TOKEN not set.` | The token variable is missing in the host, or not available to this environment (Production vs Preview). Add it as a secret. |
| `Sync failed (401): Invalid website content sync token.` | Wrong token, a revoked or replaced token, or a token from another website. Create a new one under **Website code sync** and update the host's secret. Older Evolving Connect servers word it `Invalid email or password`; it means the same. The build stops here until the secret is fixed. |
| `warning N text(s) removed from the code still have published wording` | Keys left the code while editors had published wording for them, usually a rename. Add them to `renamedKeys` and build again to copy the wording into the new keys. |
| `Sync rejected, nothing was changed. N problem(s): ...` | Evolving Connect refused some keys. The message lists each one; fix them and build again. Run `npx connect-content scan` locally to see the same checks. |
| `... is also used in file:line with a different default text or options` | The same key appears twice with different defaults. Make them identical, or give one a different key. |
| `warning ... key is not a string literal` | `t()` was called with a variable or template. That text cannot be edited; write the key out. |
| A text is not in the dashboard | Its file is outside the scanned folders (set `include`), the build did not run the sync, or the sync was skipped (check the build log). |
| A published change does not show | Next.js and browser loading: wait about a minute (texts are cached for 60 seconds), then reload. Static builds: the deploy hook must be set, and the daily limit of 10 rebuilds may be reached. |
| The browser console shows a CORS error for `/content/texts` | The website's domain is not set on its website source in Evolving Connect, or the site runs on another domain (for example a `*.pages.dev` preview). Add the domain or an extra allowed origin. |
| Everything shows the defaults | Wrong API address or site key, the website source is disabled, or the API is down. `loadContent` logs a warning with the reason. |
| `t is not a function` | Another variable named `t` hides the text function, often a loop such as `items.map((t) => ...)`. Rename that variable. `scan` and `sync` warn about list callbacks like this in files that use `t()`. |
| A rich text shows HTML tags | Render rich texts with `dangerouslySetInnerHTML`, not as plain text. |

---

## Limits

Not supported yet:

- **Lists** that editors can add to, remove from or reorder, such as FAQ items or testimonials.
  Each item currently needs its own keys in the code.
- **Galleries.** Each image is one fixed place, written in the code with `img()`.
- **New pages or sections from the dashboard.** These come from the code.

Other limits: 5,000 texts per website, 160 characters per key, 20,000 characters per text.

---

## Security

- The **sync token** lets a build change which texts a website has. Treat it like a password:
  store it only as a secret in the host or CI, never in the code, the config file or browser
  code. If it leaks, replace it under **Website code sync**; the old one stops working at once.
- The token cannot read drafts, publish, or change texts editors wrote.
- Published texts are public, the same as the website itself. Drafts are never served publicly.
- Evolving Connect strips HTML from plain texts and removes scripts and unsafe tags from rich
  texts before saving.

---

## Maintaining this package

```
npm install
npm test          # scanner, runtime, CLI against a fake server
npm run build     # compiles src/ to dist/
```

- `src/keys.ts` mirrors `ContentKeys` in the Evolving Connect backend. **Change both together**,
  or the CLI will accept keys the backend refuses (or the reverse).
- The CLI's request body must match the backend's sync endpoint
  (`PUT /api/v1/integrations/sites/{siteKey}/content/keys`).
- Keep this repository free of client names and data: it is public.

**Releasing a version**

1. Update `version` in `package.json` and add an entry to [CHANGELOG.md](CHANGELOG.md).
2. Run `npm test`.
3. Commit, then tag and push: `git tag -a v0.2.0 -m "v0.2.0" && git push origin main v0.2.0`.
4. Websites update by changing their tag.

Use a new minor version (0.2.0) for new features and a patch (0.1.1) for fixes. Note any change
that needs website code changes under a **Breaking** heading in the changelog.

---

## License

You may use this package only to connect a website or app to Evolving Connect. See [LICENSE](LICENSE).
The fonts have their own license: [fonts/LICENSE.txt](fonts/LICENSE.txt).
