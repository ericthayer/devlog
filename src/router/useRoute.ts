import { useSyncExternalStore } from 'react';
import { matchRoute, Route } from './routes';

const NAVIGATE_EVENT = 'devlog:navigate';

const subscribe = (onChange: () => void): (() => void) => {
  window.addEventListener('popstate', onChange);
  window.addEventListener(NAVIGATE_EVENT, onChange);
  return () => {
    window.removeEventListener('popstate', onChange);
    window.removeEventListener(NAVIGATE_EVENT, onChange);
  };
};

const getPathname = (): string => window.location.pathname;

/** Client-side navigation through the History API. */
export const navigate = (to: string, options: { replace?: boolean } = {}): void => {
  if (to === window.location.pathname + window.location.search) return;
  if (options.replace) {
    window.history.replaceState(null, '', to);
  } else {
    window.history.pushState(null, '', to);
  }
  window.scrollTo(0, 0);
  window.dispatchEvent(new Event(NAVIGATE_EVENT));
};

/** Current route, re-rendering on back/forward and on `navigate()`. */
export const useRoute = (): Route => {
  const pathname = useSyncExternalStore(subscribe, getPathname, () => '/');
  return matchRoute(pathname);
};
