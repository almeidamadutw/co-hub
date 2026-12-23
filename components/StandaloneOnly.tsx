"use client";

import { useSyncExternalStore, type ReactNode } from "react";

// The browsing context is fixed for the document lifetime. During SSR we
// omit duplicate controls until the client confirms a standalone window.
const subscribe = () => () => {};
const standalone = () => window.parent === window;
const serverSnapshot = () => false;

export function useStandalone() {
  return useSyncExternalStore(subscribe, standalone, serverSnapshot);
}

export function StandaloneOnly({ children }: { children: ReactNode }) {
  return useStandalone() ? children : null;
}
