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

/** An image to show: pass `url` to `src` and `alt` to `alt`. */
export interface ContentImage {
  url: string;
  /** Empty when the image has no description. */
  alt: string;
}

/** Published images by key, as served by Evolving Connect. */
export type Images = Readonly<Record<string, ContentImage>>;

export interface ImageOptions {
  /** Describes the default image. Use '' for a purely decorative one. */
  alt: string;
  /** Shown to editors instead of the field name. */
  label?: string;
  /** Shown to editors under the field, such as the best size or shape. */
  help?: string;
}

/**
 * Returns the published image for `key`, or the default when nothing is published. The key,
 * address and options must be literals: the build reads them from the code.
 */
export type ImgFunction = (key: string, defaultUrl: string, options: ImageOptions) => ContentImage;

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
  images: Images;
  img: ImgFunction;
}

/** Everything a website reads: texts and images from one request. */
export interface Published {
  texts: Texts;
  images: Images;
}

const EMPTY: Texts = Object.freeze({});
const NO_IMAGES: Images = Object.freeze({});

export function createT(texts: Texts | null | undefined): TFunction {
  const source = texts ?? EMPTY;
  return (key, defaultText) => {
    const value = Object.prototype.hasOwnProperty.call(source, key) ? source[key] : undefined;
    return typeof value === 'string' && value.length > 0 ? value : defaultText;
  };
}

/**
 * A published image never borrows the default's description: that describes another photo, and a
 * wrong description is worse for screen readers than none.
 */
export function createImg(images: Images | null | undefined): ImgFunction {
  const source = images ?? NO_IMAGES;
  return (key, defaultUrl, options) => {
    const image = Object.prototype.hasOwnProperty.call(source, key) ? source[key] : undefined;
    return image && typeof image.url === 'string' && image.url
      ? { url: image.url, alt: typeof image.alt === 'string' ? image.alt : '' }
      : { url: defaultUrl, alt: options?.alt ?? '' };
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

/** Fetches published texts and images. Throws on any failure; most callers want {@link loadContent}. */
export async function fetchPublished(config: ContentConfig = {}): Promise<Published> {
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
    const body = (await response.json()) as { data?: { texts?: unknown; images?: unknown } };
    const texts = body?.data?.texts;
    if (!texts || typeof texts !== 'object') throw new Error('Evolving Connect sent no texts.');
    const clean: Record<string, string> = {};
    for (const [key, value] of Object.entries(texts as Record<string, unknown>)) {
      if (typeof value === 'string') clean[key] = value;
    }
    // Older Evolving Connect servers send no images: the website then shows its defaults.
    return { texts: Object.freeze(clean), images: cleanImages(body.data?.images) };
  } finally {
    clearTimeout(timer);
  }
}

function cleanImages(value: unknown): Images {
  if (!value || typeof value !== 'object') return NO_IMAGES;
  const images: Record<string, ContentImage> = {};
  for (const [key, image] of Object.entries(value as Record<string, unknown>)) {
    const { url, alt } = (image ?? {}) as { url?: unknown; alt?: unknown };
    if (typeof url === 'string' && url) images[key] = { url, alt: typeof alt === 'string' ? alt : '' };
  }
  return Object.freeze(images);
}

/** Fetches published texts. Throws on any failure; most callers want {@link loadTexts}. */
export async function fetchTexts(config: ContentConfig = {}): Promise<Texts> {
  return (await fetchPublished(config)).texts;
}

/**
 * Fetches published texts, falling back to an empty set on any failure so the website
 * always renders with the default texts from its code.
 */
export async function loadTexts(config: ContentConfig = {}): Promise<Texts> {
  return (await loadPublished(config)).texts;
}

/** Fetches texts and images in one request. Never throws: both are empty on any failure. */
export async function loadPublished(config: ContentConfig = {}): Promise<Published> {
  try {
    return await fetchPublished(config);
  } catch (error) {
    (config.onError ?? ((e) => console.warn('[connect-content] Using default texts:', e)))(error);
    return { texts: EMPTY, images: NO_IMAGES };
  }
}

/** Loads published texts and images and returns them with a ready `t` and `img`. Never throws. */
export async function loadContent(config: ContentConfig = {}): Promise<Content> {
  const { texts, images } = await loadPublished(config);
  return { texts, t: createT(texts), images, img: createImg(images) };
}
