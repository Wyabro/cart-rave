import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = file => readFileSync(file, "utf8").trim();
const licenses = {
  "@dimforge/rapier3d": "LICENSE",
  "@dimforge/rapier3d-simd": "LICENSE",
  animejs: "LICENSE.md",
  "@rive-app/canvas-advanced": null,
  gsap: null,
  "lottie-web": "LICENSE.md",
  howler: "LICENSE.md",
  meshoptimizer: "LICENSE.md",
  nipplejs: null,
  partysocket: "LICENSE.txt",
  "event-target-polyfill": "LICENSE",
  three: "LICENSE",
  "three.quarks": "LICENSE",
  "quarks.core": "LICENSE",
  tweakpane: null,
  zustand: "LICENSE",
};

// Include optional renderers even when the current build removes them.
export function desktopNotices(dist) {
  const manifest = JSON.parse(read(join(dist, ".chunk-manifest.json")));
  for (const id of Object.keys(manifest.moduleToChunk)) {
    const parts = id.replaceAll("\\", "/").split("node_modules/");
    if (parts.length === 1) continue;
    const path = parts.at(-1);
    const name = path.split("/").slice(0, path.startsWith("@") ? 2 : 1).join("/");
    if (!Object.hasOwn(licenses, name)) throw new Error("Review bundled license for " + name);
  }
  const lock = JSON.parse(read("package-lock.json")).packages;
  const sections = [
    "Cart Clash | Third-party notices for the desktop client and optional components",
    "See the accompanying Electron license and LICENSES.chromium.html.",
    "Audio excerpts (CC0)\nCartoon_boing.aif by vrodge, trimmed and leveled\nhttps://freesound.org/people/vrodge/sounds/119518/\nWind light desert day steady eerie with crickets by kyles, excerpted and crossfaded\nhttps://freesound.org/people/kyles/sounds/454361/\nMetal_04.wav by Q.K., converted to Opus\nhttps://freesound.org/people/Q.K./sounds/56254/",
  ];
  function append(label, file) {
    const body = read(file);
    if (!body) throw new Error("Empty notice " + file);
    sections.push(label + "\n\n" + body);
  }
  for (const [name, file] of Object.entries(licenses)) {
    const dir = "node_modules/" + name;
    const { version, license } = JSON.parse(read(dir + "/package.json"));
    if (version !== lock[dir].version || license !== lock[dir].license) {
      throw new Error("Installed package differs from lockfile for " + name);
    }
    append(name + " " + version + " | " + license, file ? join(dir, file) : "docs/notices/" + name + ".txt");
  }
  append("NVIDIA SimReady models", join(dist, "models/simready/ATTRIBUTION.txt"));
  append("NVIDIA SimReady license", join(dist, "models/simready/LICENSE.txt"));
  append("Google Draco decoder", "docs/notices/draco.txt");
  for (const font of ["Barlow Semi Condensed", "Bungee", "Goldman", "Road Rage", "Russo One", "Space Mono"]) {
    append(font, "docs/notices/" + font.toLowerCase().replaceAll(" ", "") + ".txt");
  }
  return sections.join("\n\n============================================================\n\n") + "\n";
}
