import { describe, it, expect, vi } from "vitest";
import * as THREE from "three";
import { finishStation, createStationWind } from "../../src/levels/sundialFinish.js";

vi.mock("../../src/utils/qualityMode.js", () => ({ getQualityTier: () => "high" }));

describe("Sundial Station finishes", () => {
  it("shares one live sun and mist field between sky, water, gate and land", () => {
    const sunDir = new THREE.Vector3(1,0,0);
    const group = new THREE.Group();
    const sky = new THREE.Mesh(undefined,new THREE.MeshBasicMaterial({fog:false}));
    const waterMat = new THREE.MeshPhysicalMaterial();
    const ripple = vi.fn();
    waterMat.onBeforeCompile = ripple;
    const gate = new THREE.MeshBasicMaterial({transparent:true, fog:false});
    gate.userData.stationCoast = true;
    const land = new THREE.MeshBasicMaterial();
    const halo = new THREE.MeshBasicMaterial({transparent:true,fog:false});
    const original = halo.onBeforeCompile;
    group.add(sky,...[waterMat,gate,land,halo].map(m=>new THREE.Mesh(undefined,m)));
    const metal = new THREE.MeshStandardMaterial();
    const deck = {group:new THREE.Group()};
    deck.group.add(new THREE.Mesh(undefined,[metal,metal]));
    finishStation({seascape:{group,sky,waterMat,sunDir},deck,booths:{group:new THREE.Group()},tsl:null});
    const compile = m => {
      const shader={uniforms:{},vertexShader:"#include <project_vertex>",
        fragmentShader:"#include <metalnessmap_fragment>\n#include <opaque_fragment>\n#include <fog_fragment>"};
      m.onBeforeCompile(shader);
      expect(shader.uniforms.stationSun.value).toBe(sunDir);
      return shader.fragmentShader;
    };
    for(const mat of [sky.material,waterMat,gate,land]){
      const source=compile(mat);
      expect(source).toContain("float waterline=");
      expect(source).toContain("float seaAlt=max(0.,stationWorldPosition.y+6.);");
      expect(source).toMatch(/#ifdef TONE_MAPPING\s+veil=toneMapping\(veil\);\s+#endif\s+veil=linearToOutputTexel/);
    }
    expect(ripple).toHaveBeenCalledTimes(1);
    expect(halo.onBeforeCompile).toBe(original);
    const deckShader=compile(metal);
    expect(deckShader).not.toContain("float waterline=");
    expect(deckShader.match(/float stationOxide=/g)).toHaveLength(1);
    expect(deckShader).toContain("stationGleam");
  });

  it("bounds wind, respects motion and quality changes, and releases both batches", () => {
    const media={matches:false};
    vi.stubGlobal("window",{location:{search:""}, matchMedia:()=>media});
    try {
      const fx=createStationWind(new THREE.Vector3(1,0,0),null);
      const [dust,scraps]=fx.air.children;
      const release=vi.fn();
      for(const mesh of fx.air.children){
        mesh.material.addEventListener("dispose",release);
        mesh.geometry.addEventListener("dispose",release);
      }
      new THREE.Scene().add(fx.air);
      fx.update(1000);
      expect(dust.geometry.drawRange.count).toBe(3200);
      expect(scraps.count).toBe(64);
      expect(dust.material.uniforms.windTime.value).toBeCloseTo(1+.85*Math.sin(.63));
      const first=scraps.instanceMatrix.array.slice();
      fx.update(150000);
      expect(scraps.instanceMatrix.array).not.toEqual(first);
      expect(scraps.instanceMatrix.array.every(Number.isFinite)).toBe(true);
      fx.applyQualityTier({dustMul:.5});
      expect(dust.geometry.drawRange.count).toBe(1600);
      expect(scraps.count).toBe(32);
      fx.update(150000);
      expect(dust.material.uniforms.windTime.value).toBe(150);
      media.matches=true;
      fx.update(151000);
      expect(fx.air.visible).toBe(false);
      media.matches=false;
      fx.applyQualityTier({skyExtras:false});
      fx.update(152000);
      expect(fx.air.visible).toBe(false);
      expect(scraps.count).toBe(0);
      fx.dispose();
      expect(fx.air.parent).toBeNull();
      expect(release).toHaveBeenCalledTimes(4);
    } finally {vi.unstubAllGlobals();}
  });
});
