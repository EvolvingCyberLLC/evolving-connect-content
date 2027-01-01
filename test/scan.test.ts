import { describe, expect, it } from 'vitest';
import { mergeResults, scanSource } from '../src/scan.js';

const scan = (source: string, functions?: string[]) => scanSource(source, 'page.tsx', { functions });

describe('scanSource', () => {
  it('reads key, default and line from JSX', () => {
    const result = scan(`
export function Hero() {
  return <h1>{t("home.hero.title", "Premium Door Security")}</h1>;
}`);
    expect(result.errors).toEqual([]);
    expect(result.texts).toEqual([
      { key: 'home.hero.title', defaultValue: 'Premium Door Security', type: 'text', file: 'page.tsx', line: 3 },
    ]);
  });

  it('reads single quotes, templates, escapes and joined strings', () => {
    const result = scan(`
t('home.hero.a', 'Don\\'t wait')
t("home.hero.b", \`Line one
line two\`)
t("home.hero.c", "Protecting homes " +
  "since 2010")
t("home.hero.d", "Caf\\u00e9 \\u{1F600}")`);
    expect(result.errors).toEqual([]);
    expect(result.texts.map((text) => text.defaultValue)).toEqual([
      "Don't wait",
      'Line one\nline two',
      'Protecting homes since 2010',
      'Café 😀',
    ]);
  });

  it('reads options, trailing commas and comments between arguments', () => {
    const result = scan(`
t(
  "home.seo.description", // shown in Google
  "Top-rated security doors",
  { type: "multiline", label: "Meta description", help: 'Keep it short', max: 160, },
)`);
    expect(result.errors).toEqual([]);
    expect(result.texts[0]).toMatchObject({
      key: 'home.seo.description',
      type: 'multiline',
      label: 'Meta description',
      help: 'Keep it short',
      max: 160,
    });
  });

  it('ignores method calls, other identifiers and the definition', () => {
    const result = scan(`
i18n.t("home.hero.title", "x");
const at = format("home.hero.title", "x");
export function t(key: string, fallback: string) { return fallback; }
cat("a.b.c", "x");`);
    expect(result.texts).toEqual([]);
    expect(result.errors).toEqual([]);
  });

  it('warns about keys that are not literals', () => {
    const result = scan('t(keyFor(page), "Welcome")');
    expect(result.texts).toEqual([]);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].message).toContain('not a string literal');
  });

  it('reports texts the backend would refuse', () => {
    const result = scan(`
t("seo.title", "Two parts")
t("home.hero.title")
t("home.hero.subtitle", \`Hello \${name}\`)
t("home.hero.badge", "x", { colour: "red" })
t("home.hero.tag", "Too long", { max: 3 })
t("home.hero.logo", "x", { type: "image" })
t("home.hero.cta", label)`);
    expect(result.texts).toEqual([]);
    expect(result.errors.map((error) => error.message)).toEqual([
      "'seo.title': key needs at least 3 parts, like page.section.field",
      "'home.hero.title' needs a default text",
      "default text of 'home.hero.subtitle' cannot contain ${...}; use a fixed text",
      "'home.hero.badge': unknown option 'colour' (use type, label, help or max)",
      "'home.hero.tag': default text has 8 characters, more than its max of 3",
      "'home.hero.logo': type must be one of text, multiline, rich, url, email, phone",
      "default text of 'home.hero.cta' must be a string literal",
    ]);
  });

  it('reads Astro frontmatter and template expressions', () => {
    const result = scanSource(`---
const { t } = await loadContent();
const title = t("about.hero.title", "About us");
---
<h1>{title}</h1>
<p>{t("about.hero.body", "We have protected homes since 2010.", { type: "multiline" })}</p>
`, 'about.astro');
    expect(result.texts.map((text) => text.key)).toEqual(['about.hero.title', 'about.hero.body']);
  });

  it('ignores examples and old code in comments', () => {
    const result = scan(`
/**
 * Usage: t("docs.example.title", "Example")
 */
// t("old.hero.title", "Commented out")
  /* t("old.hero.subtitle", "Also commented out") */
export const Hero = () => (
  <section>
    {/* t("old.jsx.comment", "Hidden") */}
    <h1>{t("home.hero.title", "Kept")}</h1>
  </section>
);`);
    expect(result.texts.map((text) => [text.key, text.line])).toEqual([['home.hero.title', 10]]);
    expect(result.warnings).toEqual([]);
  });

  it('ignores HTML comments in Astro and Vue files', () => {
    const result = scanSource('<!-- {t("old.astro.title", "Hidden")} -->\n<h1>{t("about.hero.title", "About")}</h1>', 'about.astro');
    expect(result.texts.map((text) => text.key)).toEqual(['about.hero.title']);
  });

  it('keeps texts that contain comment-like characters', () => {
    const result = scan(`
<a href={t("home.cta.link", "https://example.com/path", { type: "url" })}>
  {t("home.cta.note", "Files in src/**/*.js // not a comment")}
</a>`);
    expect(result.texts.map((text) => text.defaultValue)).toEqual([
      'https://example.com/path',
      'Files in src/**/*.js // not a comment',
    ]);
  });

  it('supports custom function names', () => {
    const result = scan('ct("home.hero.title", "Hi"); t("home.hero.other", "No")', ['ct']);
    expect(result.texts.map((text) => text.key)).toEqual(['home.hero.title']);
  });
});

describe('mergeResults', () => {
  it('allows the same text in several files', () => {
    const a = scanSource('t("shared.footer.copyright", "© Acme")', 'a.tsx');
    const b = scanSource('t("shared.footer.copyright", "© Acme")', 'b.tsx');
    const merged = mergeResults([a, b]);
    expect(merged.texts).toHaveLength(1);
    expect(merged.errors).toEqual([]);
  });

  it('refuses one key with two different defaults', () => {
    const a = scanSource('t("shared.footer.copyright", "© Acme")', 'a.tsx');
    const b = scanSource('\nt("shared.footer.copyright", "© Acme LLC")', 'b.tsx');
    const merged = mergeResults([a, b]);
    expect(merged.errors).toEqual([{
      file: 'b.tsx',
      line: 2,
      message: "'shared.footer.copyright' is also used in a.tsx:1 with a different default text or options",
    }]);
  });
});

describe('a list callback that hides t', () => {
  it('warns for the usual shapes', () => {
    const result = scan(`t("home.list.title", "List");
const a = items.map((t) => <li>{t.title}</li>);
const b = items.forEach(t => console.log(t));
const c = items.filter((t, index) => index > 0);
const d = items.reduce((sum, t) => sum + t.count, 0);
const e = items.map(function (t) { return t; });
const f = items.map((t: Item) => t.id);`);
    expect(result.warnings.map((warning) => warning.line)).toEqual([2, 3, 4, 5, 6, 7]);
    expect(result.warnings[0].message).toContain('"t is not a function"');
  });

  it('leaves other names and the text function alone', () => {
    const result = scan(`
const t = useT();
const a = items.map((item) => <li>{t("home.list.item", "Item")}</li>);
const b = items.map((text) => text);
const helper = (t) => t("home.hero.title", "Welcome");`);
    expect(result.warnings).toEqual([]);
    expect(result.texts.map((text) => text.key)).toEqual(['home.list.item', 'home.hero.title']);
  });

  it('checks custom function names', () => {
    const result = scan('tr("home.list.title", "List"); rows.map((tr) => tr)', ['tr']);
    expect(result.warnings).toHaveLength(1);
  });

  it('ignores files that never call the text function', () => {
    expect(scan('const found = treatments.find(t => t.id === id);').warnings).toEqual([]);
  });
});

describe('img()', () => {
  it('reads the key, default address and options', () => {
    const result = scan(`<img {...photo(img("services.weddings.photo", "/images/w.webp", { alt: "Bouquet", help: "Portrait" }))} />`);
    expect(result.errors).toEqual([]);
    expect(result.texts).toEqual([{
      key: 'services.weddings.photo', defaultValue: '/images/w.webp', type: 'image', alt: 'Bouquet', help: 'Portrait',
      file: 'page.tsx', line: 1,
    }]);
  });

  it('asks for alt text, but accepts an empty one', () => {
    expect(scan('img("a.b.c", "/x.webp")').errors[0].message).toContain('needs { alt');
    expect(scan('img("a.b.c", "/x.webp", { alt: "" })').errors).toEqual([]);
  });

  it('refuses addresses the dashboard could not show', () => {
    for (const url of ['images/x.webp', '//cdn.example.com/x.webp', 'http://example.com/x.webp', 'data:image/png,x', '/my photo.webp', '']) {
      expect(scan(`img("a.b.c", "${url}", { alt: "" })`).errors, url).toHaveLength(1);
    }
    expect(scan('img("a.b.c", "https://cdn.example.com/x.webp", { alt: "" })').errors).toEqual([]);
  });

  it('can be renamed or turned off for websites with their own img()', () => {
    expect(scanSource('img("photo.jpg")', 'a.tsx', { imageFunctions: [] })).toEqual({ texts: [], errors: [], warnings: [] });
    expect(scanSource('cimg("a.b.c", "/x.webp", { alt: "" })', 'a.tsx', { imageFunctions: ['cimg'] }).texts).toHaveLength(1);
  });

  it('refuses one key used as both text and image', () => {
    const merged = mergeResults([scan('t("a.b.c", "/x.webp")'), scan('img("a.b.c", "/x.webp", { alt: "" })')]);
    expect(merged.errors).toHaveLength(1);
  });

  it('reads tHtml() like t(), unless the website turns it off', () => {
    const source = 'tHtml("home.hero.title", "Welcome", { max: 60 }); t("home.hero.title", "Welcome", { max: 60 });';
    expect(scanSource(source, 'a.tsx').texts.map((text) => text.key)).toEqual(['home.hero.title', 'home.hero.title']);
    expect(scanSource(source, 'a.tsx', { htmlFunctions: [] }).texts).toHaveLength(1);
  });
});
