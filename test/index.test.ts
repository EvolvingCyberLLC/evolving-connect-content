import { afterEach, describe, expect, it, vi } from 'vitest';
import { createT, keyProblem, loadContent, textsUrl } from '../src/index.js';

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
