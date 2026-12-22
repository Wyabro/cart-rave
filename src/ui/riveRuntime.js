// Share one lazy WASM instance between the desktop dial and the interface cues.
import Rive from "@rive-app/canvas-advanced";
import wasmUrl from "@rive-app/canvas-advanced/rive.wasm?url";

let runtime;

export async function loadAnimation(url) {
  runtime ??= Rive({ locateFile: () => wasmUrl }).catch(error => {
    runtime = undefined;
    throw error;
  });
  const [rive, response] = await Promise.all([runtime, fetch(url)]);
  if (!response.ok) throw new Error("Rive animation unavailable");
  const file = await rive.load(new Uint8Array(await response.arrayBuffer()));
  return { rive, file };
}
