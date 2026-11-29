import type { TextType } from './keys.js';

export { keyProblem, TEXT_TYPES } from './keys.js';
export type { TextType } from './keys.js';

/**
 * Extra information about a text, read by `connect-content sync` from the code.
 * It has no effect at runtime. Values must be literals so the build can read them.
 */
export interface TextOptions {
  /** Defaults to `text`. `rich` texts are sanitised HTML. */
  type?: TextType;
  /** Shown to editors instead of the field name. */
  label?: string;
  /** Shown to editors under the field. */
  help?: string;
  /** Maximum characters an editor may enter. */
  max?: number;
}

/** Published texts by key, as served by Evolving Connect. */
export type Texts = Readonly<Record<string, string>>;

/**
 * Returns the published text for `key`, or `defaultText` when nothing is published.
 * `key` and `defaultText` must be string literals: the build reads them from the code.
 */
export type TFunction = (key: string, defaultText: string, options?: TextOptions) => string;

export interface ContentConfig {
  /** Evolving Connect API origin. Defaults to the CONNECT_API_URL environment variable. */
  apiUrl?: string;
  /** The website's site key. Defaults to CONNECT_SITE_KEY. */
  siteKey?: string;
  /** Language to read. Defaults to SITE_LOCALE, then the website's default language. */
  locale?: string;
  /** Give up and use the default texts after this long. Defaults to 5000 ms. */
  timeoutMs?: number;
  /**
   * Extra fetch options. In Next.js pass `{ next: { revalidate: 60 } }` to refresh
   * published texts every minute without a rebuild.
   */
  fetchInit?: RequestInit & { next?: { revalidate?: number | false; tags?: string[] } };
  /** Called when texts could not be loaded. The defaults are used instead. */
  onError?: (error: unknown) => void;
}

export interface Content {
  texts: Texts;
  t: TFunction;
}

const EMPTY: Texts = Object.freeze({});

export function createT(texts: Texts | null | undefined): TFunction {
  const source = texts ?? EMPTY;
  return (key, defaultText) => {
    const value = Object.prototype.hasOwnProperty.call(source, key) ? source[key] : undefined;
    return typeof value === 'string' && value.length > 0 ? value : defaultText;
  };
}

function env(name: string): string | undefined {
  const value = typeof process !== 'undefined' ? process.env?.[name] : undefined;
  return value && value.trim() ? value.trim() : undefined;
}

export function textsUrl(config: Pick<ContentConfig, 'apiUrl' | 'siteKey' | 'locale'> = {}): string {
  const apiUrl = (config.apiUrl ?? env('CONNECT_API_URL'))?.replace(/\/+$/, '');
  const siteKey = config.siteKey ?? env('CONNECT_SITE_KEY');
  if (!apiUrl) throw new Error('Evolving Connect API URL is missing: set CONNECT_API_URL or pass apiUrl.');
  if (!siteKey) throw new Error('Site key is missing: set CONNECT_SITE_KEY or pass siteKey.');
  const locale = config.locale ?? env('SITE_LOCALE');
  const query = locale ? `?locale=${encodeURIComponent(locale)}` : '';
  return `${apiUrl}/api/v1/public/sites/${encodeURIComponent(siteKey)}/content/texts${query}`;
}

/** Fetches published texts. Throws on any failure; most callers want {@link loadTexts}. */
export async function fetchTexts(config: ContentConfig = {}): Promise<Texts> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs ?? 5000);
  try {
    const response = await fetch(textsUrl(config), {
      ...config.fetchInit,
      headers: { Accept: 'application/json', ...(config.fetchInit?.headers ?? {}) },
      credentials: 'omit',
      signal: controller.signal,
    } as RequestInit);
    if (!response.ok) throw new Error(`Evolving Connect returned ${response.status} for website texts.`);
    const body = (await response.json()) as { data?: { texts?: unknown } };
    const texts = body?.data?.texts;
    if (!texts || typeof texts !== 'object') throw new Error('Evolving Connect sent no texts.');
    const clean: Record<string, string> = {};
    for (const [key, value] of Object.entries(texts as Record<string, unknown>)) {
      if (typeof value === 'string') clean[key] = value;
    }
    return Object.freeze(clean);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches published texts, falling back to an empty set on any failure so the website
 * always renders with the default texts from its code.
 */
export async function loadTexts(config: ContentConfig = {}): Promise<Texts> {
  try {
    return await fetchTexts(config);
  } catch (error) {
    (config.onError ?? ((e) => console.warn('[connect-content] Using default texts:', e)))(error);
    return EMPTY;
  }
}

/** Loads published texts and returns them with a ready `t`. Never throws. */
export async function loadContent(config: ContentConfig = {}): Promise<Content> {
  const texts = await loadTexts(config);
  return { texts, t: createT(texts) };
}
