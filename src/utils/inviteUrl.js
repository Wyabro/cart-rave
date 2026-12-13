/**
 * inviteUrl.js — Build player-facing invite links that always work in a browser.
 *
 * Browser sessions keep their current HTTP(S) origin + pathname (cartclash.lol,
 * workers.dev, localhost dev, LAN IP, etc.). Packaged desktop sessions run on
 * `app://cart-clash/index.html`, which browser friends cannot open; those resolve
 * to `PUBLIC_INVITE_ORIGIN` (`https://www.cartclash.lol/?room=CODE`), served by
 * the exact same Cloudflare Worker / Durable Object namespace.
 */

import { PUBLIC_INVITE_ORIGIN } from "../config.js";

/**
 * Build a shareable invite URL for a room code.
 *
 * @param {string} roomCode
 * @param {string} [baseHref] Optional page URL (for tests); defaults to `window.location.href`.
 * @returns {string}
 */
export function buildInviteUrl(roomCode, baseHref) {
  const code = String(roomCode ?? "").trim();
  const rawHref =
    baseHref !== undefined
      ? String(baseHref ?? "")
      : (typeof window !== "undefined" && window.location?.href ? window.location.href : "");

  /** @type {URL} */
  let link;
  try {
    const current = new URL(rawHref);
    if (current.protocol === "http:" || current.protocol === "https:") {
      link = new URL(current.origin + current.pathname);
    } else {
      link = new URL("/", PUBLIC_INVITE_ORIGIN);
    }
  } catch {
    link = new URL("/", PUBLIC_INVITE_ORIGIN);
  }

  if (code) {
    link.searchParams.set("room", code);
  }
  return link.toString();
}
