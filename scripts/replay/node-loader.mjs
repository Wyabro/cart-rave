import { instrumentBots } from "./bot-hooks.mjs";

export async function resolve(id, context, next) {
  return next(id === "@dimforge/rapier3d" ? id + "/rapier.js" : id, context);
}
export async function load(url, context, next) {
  const result = await next(url, context);
  if (
    url.startsWith(new URL("../../src/", import.meta.url).href) &&
    url.endsWith(".js")
  ) {
    let source = String(result.source);
    if (url.includes("/src/bots/"))
      source = instrumentBots(source, url, {
        checkoutRush: "auto",
        from: new URL("./reads.mjs", import.meta.url).href,
      });
    result.source = "import.meta.env={DEV:false};\n" + source;
  }
  return result;
}
