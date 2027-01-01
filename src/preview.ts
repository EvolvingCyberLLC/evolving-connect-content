/**
 * Live preview: the Evolving Connect dashboard shows the website in a frame and sends the texts
 * and photos being edited. Nothing is saved here. Visitors are not affected: it only starts
 * inside a frame, and only listens to the dashboard.
 */
import { fitSizes } from './html.js';
import type { ContentImage } from './index.js';

const DASHBOARDS = ['https://evolvingconnect.com', 'https://www.evolvingconnect.com'];

export interface PreviewOptions {
  /** Addresses of the dashboard. Defaults to evolvingconnect.com. */
  dashboards?: string[];
}

/** Texts (as safe HTML) and photos being edited, by key. */
export interface PreviewContent {
  html: Record<string, string>;
  images: Record<string, ContentImage>;
}

const TAGS = new Set([
  'strong', 'b', 'em', 'i', 'u', 's', 'br', 'span', 'p', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'a', 'blockquote',
]);
const STYLES = ['color', 'font-family', 'font-size'];
const PHOTOS = 'img[data-connect-photo]';

const isLocal = (host: string) => host === 'localhost' || host === '127.0.0.1';
const has = (object: object, key: string) => Object.prototype.hasOwnProperty.call(object, key);

/** Copies only plain text markup, so a message can never run code or load anything. */
function safeCopy(from: Node, to: Node): void {
  from.childNodes.forEach((node) => {
    if (node.nodeType === 3) to.appendChild(document.createTextNode(node.textContent ?? ''));
    if (!(node instanceof HTMLElement)) return;
    const tag = node.tagName.toLowerCase();
    if (!TAGS.has(tag)) return;
    const copy = document.createElement(tag);
    for (const name of STYLES) {
      const value = node.style.getPropertyValue(name);
      if (value) copy.style.setProperty(name, value);
    }
    const href = tag === 'a' ? node.getAttribute('href') : null;
    if (href && /^(https?:\/\/|mailto:|tel:|\/(?![/\\])|#)/i.test(href)) copy.setAttribute('href', href);
    safeCopy(node, copy);
    to.appendChild(copy);
  });
}

function safeHtml(html: string): string {
  const safe = document.createElement('div');
  // A document made by DOMParser runs no scripts and loads no images.
  safeCopy(new DOMParser().parseFromString(html, 'text/html').body, safe);
  return fitSizes(safe.innerHTML);
}

/** The words of a text without its styling, for places that cannot show HTML. */
export function plainText(html: string): string {
  const body = new DOMParser().parseFromString(html.replace(/<br\s*\/?>/gi, '\n'), 'text/html').body;
  return body.textContent ?? '';
}

function readContent(data: { texts: Record<string, unknown>; images?: unknown }): PreviewContent {
  const html: Record<string, string> = {};
  for (const [key, value] of Object.entries(data.texts)) if (typeof value === 'string') html[key] = safeHtml(value);
  const images: Record<string, ContentImage> = {};
  const sent = data.images && typeof data.images === 'object' ? data.images : {};
  for (const [key, value] of Object.entries(sent as Record<string, { url?: unknown; alt?: unknown } | null>)) {
    if (typeof value?.url !== 'string' || !/^https?:\/\//i.test(value.url)) continue;
    images[key] = { url: value.url, alt: typeof value.alt === 'string' ? value.alt : '' };
  }
  return { html, images };
}

function markers(): { key: string; start: Comment }[] {
  const found: { key: string; start: Comment }[] = [];
  const walker = document.createTreeWalker(document.body, 128 /* comments */);
  while (walker.nextNode()) {
    const start = walker.currentNode as Comment;
    if (start.data.startsWith('connect:')) found.push({ key: start.data.slice(8), start });
  }
  return found;
}

// What the page showed before the preview changed it, for texts and photos emptied again.
const publishedTexts = new WeakMap<Node, Node[]>();
const publishedPhotos = new WeakMap<Element, Record<string, string | null>>();
const PHOTO_ATTRIBUTES = ['src', 'alt', 'srcset', 'sizes'];

function showTexts(html: Record<string, string>): void {
  for (const { key, start } of markers()) {
    const shown: ChildNode[] = [];
    let node = start.nextSibling;
    while (node && !(node.nodeType === 8 && (node as Comment).data === '/connect')) {
      shown.push(node);
      node = node.nextSibling;
    }
    if (!node) continue; // No end mark: never touch the rest of the page.
    if (!publishedTexts.has(start)) publishedTexts.set(start, shown.map((item) => item.cloneNode(true)));
    const content = document.createElement('template');
    if (has(html, key)) content.innerHTML = html[key];
    else publishedTexts.get(start)!.forEach((item) => content.content.append(item.cloneNode(true)));
    shown.forEach((item) => item.remove());
    start.after(content.content);
  }
}

function setAttribute(element: Element, name: string, value: string | null): void {
  if (element.getAttribute(name) === value) return;
  if (value === null) element.removeAttribute(name);
  else element.setAttribute(name, value);
}

function showPhotos(images: Record<string, ContentImage>): void {
  document.querySelectorAll<HTMLImageElement>(PHOTOS).forEach((element) => {
    const key = element.dataset.connectPhoto!;
    const sources = element.parentElement?.tagName === 'PICTURE'
      ? [...element.parentElement.querySelectorAll('source')]
      : [];
    for (const item of [element, ...sources]) {
      if (!publishedPhotos.has(item)) {
        publishedPhotos.set(item, Object.fromEntries(PHOTO_ATTRIBUTES.map((name) => [name, item.getAttribute(name)])));
      }
    }
    const photo = has(images, key) ? images[key] : undefined;
    const original = publishedPhotos.get(element)!;
    // Other sizes of the published photo would win over the new address.
    sources.forEach((source) => setAttribute(source, 'srcset', photo ? null : publishedPhotos.get(source)!.srcset));
    setAttribute(element, 'srcset', photo ? null : original.srcset);
    setAttribute(element, 'sizes', photo ? null : original.sizes);
    setAttribute(element, 'src', photo ? photo.url : original.src);
    setAttribute(element, 'alt', photo ? photo.alt : original.alt);
  });
}

/** Scrolls to a text or photo ("home.hero.title"), or to the first one of a section ("home.hero"). */
function scrollToContent(focus: string): void {
  const found = [
    ...markers().map(({ key, start }) => ({ key, element: start.parentElement })),
    ...[...document.querySelectorAll<HTMLElement>(PHOTOS)].map((element) => ({
      key: element.dataset.connectPhoto!,
      element: element as HTMLElement | null,
    })),
  ];
  const target = found.find(({ key }) => key === focus) ?? found.find(({ key }) => key.startsWith(`${focus}.`));
  let element = target?.element;
  // An element without a box of its own (display: contents) has no position.
  while (element && !element.getClientRects().length) element = element.parentElement;
  const box = element?.getBoundingClientRect();
  if (box && (box.top < 0 || box.bottom > innerHeight)) {
    scrollTo({ top: Math.max(0, scrollY + box.top - innerHeight / 3), behavior: 'smooth' });
  }
}

const listeners = new Set<(content: PreviewContent) => void>();
let latest: { content: PreviewContent; focus: string } | null = null;
let running: { allowed: string[] } | null = null;

function refresh(scroll: boolean): void {
  if (!latest) return;
  showTexts(latest.content.html);
  showPhotos(latest.content.images);
  if (scroll && latest.focus) scrollToContent(latest.focus);
}

function onMessage(event: MessageEvent): void {
  if (event.source !== window.parent || event.data?.type !== 'connect-preview:texts') return;
  const allowed = running!.allowed.includes(event.origin)
    || (isLocal(location.hostname) && /^https?:/.test(event.origin) && isLocal(new URL(event.origin).hostname));
  if (!allowed || !event.data.texts || typeof event.data.texts !== 'object') return;
  latest = { content: readContent(event.data), focus: String(event.data.focus || '') };
  listeners.forEach((listener) => listener(latest!.content));
  refresh(true);
  // Frameworks draw their own part a moment later, which can move the page.
  requestAnimationFrame(() => refresh(true));
}

/**
 * Lets the Evolving Connect dashboard show unpublished texts and photos on this page. Call it once
 * in the browser. Does nothing for visitors. `onContent` is for frameworks that draw the page
 * themselves; it returns a function that stops calling it.
 */
export function startPreview(
  options: PreviewOptions = {},
  onContent?: (content: PreviewContent) => void,
): () => void {
  if (typeof window === 'undefined' || window.parent === window) return () => {};
  if (onContent) {
    listeners.add(onContent);
    if (latest) onContent(latest.content);
  }
  const dashboards = (options.dashboards ?? DASHBOARDS).map((address) => address.replace(/\/+$/, ''));
  if (running) {
    running.allowed = options.dashboards ? dashboards : running.allowed;
  } else {
    running = { allowed: dashboards };
    window.addEventListener('message', onMessage);
    // Switching between computer and phone size moves everything.
    window.addEventListener('resize', () => refresh(true));
    // Tells the dashboard that this page can show a preview. It carries no content.
    window.parent.postMessage({ type: 'connect-preview:ready' }, '*');
  }
  return () => {
    if (onContent) listeners.delete(onContent);
  };
}
