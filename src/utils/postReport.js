/**
 * Send a JSON report without waiting. sendBeacon throws on the desktop build's app:// address,
 * so that build uses fetch and electron/reports.cjs passes the report on.
 *
 * @param {string} endpoint
 * @param {string} body
 */
export function postReport(endpoint, body) {
  try {
    if (navigator.sendBeacon?.(endpoint, new Blob([body], { type: "application/json" }))) return;
  } catch {
    /* not an HTTP page */
  }
  fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    keepalive: true,
  }).catch(() => {});
}
