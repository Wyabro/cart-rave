export async function resolve(id, context, next) {
  return next(id === "@dimforge/rapier3d" ? id + "/rapier.js" : id, context);
}
export async function load(url, context, next) {
  const result = await next(url, context);
  if (
    url.startsWith(new URL("../../src/", import.meta.url).href) &&
    url.endsWith(".js")
  ) {
    result.source = "import.meta.env={DEV:false};\n" + result.source;
  }
  return result;
}
