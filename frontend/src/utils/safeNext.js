/** Address to open after signing in (`?next=`). Anything outside this app becomes the home page. */
export function safeNext(next) {
  if (!next?.startsWith('/')) return '/';
  try {
    const url = new URL(next, window.location.origin);
    return url.origin === window.location.origin ? url.pathname + url.search + url.hash : '/';
  } catch {
    return '/';
  }
}
