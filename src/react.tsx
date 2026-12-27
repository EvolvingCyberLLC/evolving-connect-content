'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { createImg, createT, type Images, type ImgFunction, type TFunction, type Texts } from './index.js';

const TextsContext = createContext<Texts | null>(null);
const ImagesContext = createContext<Images | null>(null);

/**
 * Makes published texts, and images when given, available to client components. In Next.js, load the texts in
 * a server component (layout) with `loadContent` and pass them here.
 */
export function ContentProvider({ texts, images, children }: { texts: Texts; images?: Images; children: ReactNode }) {
  return (
    <TextsContext.Provider value={texts}>
      <ImagesContext.Provider value={images ?? null}>{children}</ImagesContext.Provider>
    </TextsContext.Provider>
  );
}

/**
 * Returns `t` for the nearest ContentProvider. Without a provider every text shows its
 * default, so a component never breaks.
 */
export function useT(): TFunction {
  const texts = useContext(TextsContext);
  return useMemo(() => createT(texts), [texts]);
}

/**
 * Returns `img` for the nearest ContentProvider. Without a provider, or without its `images`,
 * every image shows its default.
 */
export function useImg(): ImgFunction {
  const images = useContext(ImagesContext);
  return useMemo(() => createImg(images), [images]);
}
