import { afterEach, describe, expect, it, vi } from 'vitest';
import { createImg, createT, createTHtml, keyProblem, loadContent, textsUrl } from '../src/index.js';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('createT', () => {
  it('prefers published text and falls back to the default', () => {
    const t = createT({ 'home.hero.title': 'Published' });
    expect(t('home.hero.title', 'Default')).toBe('Published');
    expect(t('home.hero.subtitle', 'Default subtitle')).toBe('Default subtitle');
  });

  it('treats an empty published text as missing', () => {
    expect(createT({ 'home.hero.title': '' })('home.hero.title', 'Default')).toBe('Default');
  });

  it('does not read inherited properties', () => {
    expect(createT({})('constructor', 'Default')).toBe('Default');
    expect(createT(undefined)('home.hero.title', 'Default')).toBe('Default');
  });
});

describe('createTHtml', () => {
  const words = (html: string) => html.replace(/<!--.*?-->/g, '');

  it('returns the styling, or the plain text made safe', () => {
    const tHtml = createTHtml({ 'a.b.c': 'Bold', 'a.b.d': '<script>x</script>\nNew & "line"' }, { 'a.b.c': '<strong>Bold</strong>' });
    expect(tHtml('a.b.c', 'Default')).toBe('<!--connect:a.b.c--><strong>Bold</strong><!--/connect-->');
    expect(words(tHtml('a.b.d', 'Default'))).toBe('&lt;script&gt;x&lt;/script&gt;<br>New &amp; &quot;line&quot;');
    expect(words(tHtml('a.b.e', 'Q & A'))).toBe('Q &amp; A');
    expect(words(tHtml('a.b.f', '<p>Rich</p>', { type: 'rich' }))).toBe('<p>Rich</p>');
  });

  it('shrinks large sizes on phones and keeps small ones', () => {
    const style = (size: string) => words(createTHtml({ 'a.b.c': 'x' }, { 'a.b.c': `<span style="font-size:${size}">x</span>` })('a.b.c', ''));
    expect(style('72px')).toContain('font-size:min(72px, 12vw)');
    expect(style('24px')).toContain('font-size:24px');
  });
});

describe('createImg', () => {
  const published = { 'home.hero.photo': { url: 'https://api.example.com/media/a.webp', alt: 'Roses' } };

  it('prefers the published image and falls back to the default', () => {
    const img = createImg(published);
    expect(img('home.hero.photo', '/a.webp', { alt: 'Old' })).toEqual({ ...published['home.hero.photo'], key: 'home.hero.photo' });
    expect(img('home.about.photo', '/b.webp', { alt: 'Studio' })).toEqual({ url: '/b.webp', alt: 'Studio', key: 'home.about.photo' });
    expect(createImg(undefined)('constructor', '/b.webp', { alt: '' })).toEqual({ url: '/b.webp', alt: '', key: 'constructor' });
  });

  it("never describes a published image with the default's words", () => {
    const img = createImg({ 'home.hero.photo': { url: '/new.webp', alt: '' } });
    expect(img('home.hero.photo', '/a.webp', { alt: 'Old photo' }).alt).toBe('');
  });
});

describe('textsUrl', () => {
  it('builds the public URL from config or environment', () => {
    expect(textsUrl({ apiUrl: 'https://api.example.com/', siteKey: 'acme shop', locale: 'en-US' }))
      .toBe('https://api.example.com/api/v1/public/sites/acme%20shop/content/texts?locale=en-US');
    vi.stubEnv('CONNECT_API_URL', 'http://localhost:8081');
    vi.stubEnv('CONNECT_SITE_KEY', 'acme');
    vi.stubEnv('SITE_LOCALE', '');
    expect(textsUrl()).toBe('http://localhost:8081/api/v1/public/sites/acme/content/texts');
  });
});

describe('loadContent', () => {
  it('returns published texts', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({
      data: { texts: { 'home.hero.title': 'Published', 'home.hero.bad': 5 } },
    })));
    vi.stubGlobal('fetch', fetchMock);

    const { t, texts } = await loadContent({
      apiUrl: 'https://api.example.com',
      siteKey: 'acme',
      fetchInit: { next: { revalidate: 60 } },
    });

    expect(t('home.hero.title', 'Default')).toBe('Published');
    expect(texts).toEqual({ 'home.hero.title': 'Published' });
    const init = fetchMock.mock.calls[0][1] as RequestInit & { next?: unknown };
    expect(init.next).toEqual({ revalidate: 60 });
    expect(init.credentials).toBe('omit');
  });

  it('returns published images from the same request and skips broken ones', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      data: { texts: {}, images: { 'a.b.c': { url: '/x.webp', alt: null }, 'a.b.d': null, 'a.b.e': { url: 5 } } },
    })));
    vi.stubGlobal('fetch', fetchMock);

    const { img, images } = await loadContent({ apiUrl: 'https://api.example.com', siteKey: 'acme' });

    expect(images).toEqual({ 'a.b.c': { url: '/x.webp', alt: '' } });
    expect(img('a.b.d', '/d.webp', { alt: 'D' })).toEqual({ url: '/d.webp', alt: 'D', key: 'a.b.d' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('falls back to defaults when the API fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 503 })));
    const onError = vi.fn();

    const { t } = await loadContent({ apiUrl: 'https://api.example.com', siteKey: 'acme', onError });

    expect(t('home.hero.title', 'Default')).toBe('Default');
    expect(onError).toHaveBeenCalledOnce();
  });

  it('falls back to defaults when nothing is configured', async () => {
    vi.stubEnv('CONNECT_API_URL', '');
    const { t } = await loadContent({ onError: () => {} });
    expect(t('home.hero.title', 'Default')).toBe('Default');
  });
});

describe('keyProblem', () => {
  // Same cases as ContentKeysTest in the backend, so the two stay in step.
  it('matches the backend rules', () => {
    expect(keyProblem('services.door-repair.hero.title')).toBeNull();
    expect(keyProblem('home.hero.buttonText')).toBeNull();
    expect(keyProblem('home.faq_2.answer')).toBeNull();
    expect(keyProblem('seo.title')).toContain('at least 3 parts');
    expect(keyProblem('home..title')).not.toBeNull();
    expect(keyProblem('home._hero.title')).not.toBeNull();
    expect(keyProblem('home.hero.<b>')).not.toBeNull();
    expect(keyProblem('a.b.c.d.e.f.g.h.i')).toContain('more than 8');
  });
});
