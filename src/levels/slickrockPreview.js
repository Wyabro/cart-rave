/** Local Solo preview uses the test arena slot so public arena IDs stay stable. */
export function isSlickrockPreview() {
  if (!import.meta.env.DEV || typeof location === "undefined") return false;
  return ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)
    && new URLSearchParams(location.search).get("room") === "soloSlickrock";
}
