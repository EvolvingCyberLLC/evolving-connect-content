'use client';

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  createImg, createT, createTHtml,
  type Formatted, type Images, type ImgFunction, type TFunction, type Texts,
} from './index.js';
import { plainText, startPreview, type PreviewContent } from './preview.js';

export { StyledText } from './styled-text.js';

interface Shown {
  texts: Texts | null;
  formatted: Formatted | null;
  images: Images | null;
  /** Texts being edited, as HTML: `rich` texts are HTML in `t` too. */
  edited: Texts | null;
}

const NOTHING: Shown = { texts: null, formatted: null, images: null, edited: null };
const ContentContext = createContext<Shown>(NOTHING);

export interface ContentProviderProps {
  texts: Texts;
  /** Styling of the texts, for `useTHtml`. */
  formatted?: Formatted;
  images?: Images;
  /** Addresses of the dashboard that may show a live preview. `false` turns the preview off. */
  preview?: string[] | false;
  children: ReactNode;
}

/** Published content with the texts and photos being edited on top. */
function withPreview(shown: Shown, preview: PreviewContent | null): Shown {
  if (!preview) return shown;
  const texts: Record<string, string> = { ...shown.texts };
  for (const [key, html] of Object.entries(preview.html)) texts[key] = plainText(html);
  return {
    texts,
    formatted: { ...shown.formatted, ...preview.html },
    images: { ...shown.images, ...preview.images },
    edited: preview.html,
  };
}

/**
 * Makes published texts, and their styling and images when given, available to client components.
 * In Next.js, load them in a server component (layout) with `loadContent` and pass them here.
 * It also lets the Evolving Connect dashboard preview unpublished changes on the page.
 */
export function ContentProvider({ texts, formatted, images, preview, children }: ContentProviderProps) {
  const [edited, setEdited] = useState<PreviewContent | null>(null);
  const dashboards = preview === false ? 'off' : (preview ?? []).join(' ');
  useEffect(() => {
    if (dashboards === 'off') return;
    return startPreview(dashboards ? { dashboards: dashboards.split(' ') } : {}, setEdited);
  }, [dashboards]);
  const shown = useMemo(
    () => withPreview({ texts, formatted: formatted ?? null, images: images ?? null, edited: null }, edited),
    [texts, formatted, images, edited],
  );
  return <ContentContext.Provider value={shown}>{children}</ContentContext.Provider>;
}

/**
 * Returns `t` for the nearest ContentProvider. Without a provider every text shows its
 * default, so a component never breaks.
 */
export function useT(): TFunction {
  const { texts, edited } = useContext(ContentContext);
  return useMemo(() => {
    const t = createT(texts);
    const rich = createT(edited);
    return (key, defaultText, options) =>
      options?.type === 'rich' ? rich(key, t(key, defaultText)) : t(key, defaultText);
  }, [texts, edited]);
}

/** Like `useT`, but returns HTML with the editor's styling. Show it with `<StyledText>`. */
export function useTHtml(): TFunction {
  const { texts, formatted } = useContext(ContentContext);
  return useMemo(() => createTHtml(texts, formatted), [texts, formatted]);
}

/**
 * Returns `img` for the nearest ContentProvider. Without a provider, or without its `images`,
 * every image shows its default.
 */
export function useImg(): ImgFunction {
  const { images } = useContext(ContentContext);
  return useMemo(() => createImg(images), [images]);
}
