/**
 * The address of a page's favicon in Chrome's own cache (the `favicon` permission). The
 * extension never asks the site itself, so showing a list does not tell sites what is in it.
 * Pages Chrome has no icon for get a generic globe.
 */
export function faviconUrl(pageUrl: string, size = 32): string {
  const url = new URL("/_favicon/", location.origin);
  url.searchParams.set("pageUrl", pageUrl);
  url.searchParams.set("size", String(size));
  return url.href;
}
