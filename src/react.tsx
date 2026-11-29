'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { createT, type TFunction, type Texts } from './index.js';

const TextsContext = createContext<Texts | null>(null);

/**
 * Makes published texts available to client components. In Next.js, load the texts in
 * a server component (layout) with `loadContent` and pass them here.
 */
export function ContentProvider({ texts, children }: { texts: Texts; children: ReactNode }) {
  return <TextsContext.Provider value={texts}>{children}</TextsContext.Provider>;
}

/**
 * Returns `t` for the nearest ContentProvider. Without a provider every text shows its
 * default, so a component never breaks.
 */
export function useT(): TFunction {
  const texts = useContext(TextsContext);
  return useMemo(() => createT(texts), [texts]);
}
