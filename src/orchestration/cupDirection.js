// Presentation may hold the handoff, but never owns a round or a reward.
let current = null;
export const cupSceneActive = () => current !== null;
export const cancelCupScene = () => current?.abort();

export async function showCupScene(cue, context = {}) {
  if (current) return;
  const controller = new AbortController();
  current = controller;
  try {
    const { playCupScene } = await import("../ui/cupScene.js");
    if (!controller.signal.aborted) await playCupScene(cue, { ...context, signal: controller.signal });
  } catch (error) {
    console.warn("[Shift Cups] Skipped a scene that could not play", error);
  } finally {
    current = null;
  }
}
