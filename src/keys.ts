// Mirrors ContentKeys in the Evolving Connect backend. Keep both in sync.

export const MIN_SEGMENTS = 3;
export const MAX_SEGMENTS = 8;
export const MAX_KEY_LENGTH = 160;
export const MAX_SECTION_LENGTH = 100;
export const MAX_TEXT_LENGTH = 20_000;
export const MAX_LABEL_LENGTH = 120;
export const MAX_HELP_LENGTH = 500;

const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9_-]{0,59}$/;

/** Field types as the website code names them, and the backend type each maps to. */
export const TEXT_TYPES = {
  text: 'TEXT',
  multiline: 'MULTILINE_TEXT',
  rich: 'RICH_TEXT',
  url: 'URL',
  email: 'EMAIL',
  phone: 'PHONE',
} as const;

export type TextType = keyof typeof TEXT_TYPES;

/** What the code can register: a text with t(), or an image with img(). */
export type FieldType = TextType | 'image';

export const FIELD_TYPES: Record<FieldType, string> = { ...TEXT_TYPES, image: 'IMAGE' };

export const MAX_IMAGE_URL_LENGTH = 2_000;
export const MAX_ALT_LENGTH = 250;

/**
 * Returns null when a default image address can be shown to editors, else a short reason.
 * Mirrors isImageAddress in the backend's ContentKeySyncPlanner.
 */
export function imageAddressProblem(url: string): string | null {
  const problem = 'the default image must be an https:// address or a path on the website, like /images/photo.webp';
  if (url.length > MAX_IMAGE_URL_LENGTH) return `the default image address is longer than ${MAX_IMAGE_URL_LENGTH} characters`;
  if (/[\s\\]/.test(url)) return `${problem}, without spaces`;
  if (url.startsWith('/')) return url.startsWith('//') ? problem : null;
  try {
    return new URL(url).protocol === 'https:' && url.toLowerCase().startsWith('https://') ? null : problem;
  } catch {
    return problem;
  }
}

/**
 * Built-in Evolving Connect sections a website can hide from editors once its code shows those
 * texts with t() instead. SEO is edited in its own workspace and can never be hidden.
 */
export const HIDEABLE_SECTIONS = [
  'branding',
  'contact',
  'social',
  'hero',
  'about',
  'businessHours',
  'announcement',
  'footer',
] as const;

/** Returns null when the key is valid, else a short reason. */
export function keyProblem(key: string): string | null {
  if (!key) return 'key is empty';
  if (key.length > MAX_KEY_LENGTH) return `key is longer than ${MAX_KEY_LENGTH} characters`;
  const segments = key.split('.');
  if (segments.length < MIN_SEGMENTS) {
    return `key needs at least ${MIN_SEGMENTS} parts, like page.section.field`;
  }
  if (segments.length > MAX_SEGMENTS) return `key has more than ${MAX_SEGMENTS} parts`;
  if (!segments.every((segment) => SEGMENT.test(segment))) {
    return "each part must start with a letter or digit and use only letters, digits, '_' or '-'";
  }
  if (key.lastIndexOf('.') > MAX_SECTION_LENGTH) {
    return `section part is longer than ${MAX_SECTION_LENGTH} characters`;
  }
  return null;
}
