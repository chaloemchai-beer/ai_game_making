import * as THREE from 'three';

/** Turns an open cylinder into a shaft of light: brightest through its middle, gone at the silhouette, with slow dust
 *  drifting up inside. Keeps the material's own colour, opacity and alphaMap. */
export const beamTime = { value: 0 };
export function softBeam<T extends THREE.MeshBasicMaterial>(m: T): T {
  m.side = THREE.FrontSide;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uBT = beamTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBN; varying vec3 vBV; varying vec3 vBP;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvBN = normalize(normalMatrix * normal); vBV = normalize(-mvPosition.xyz); vBP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vBN; varying vec3 vBV; varying vec3 vBP; uniform float uBT;
        float bh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float bn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(bh(i), bh(i + vec2(1, 0)), f.x), mix(bh(i + vec2(0, 1)), bh(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <opaque_fragment>', `
        vec3 bN = normalize(vec3(vBN.x, 0.0, vBN.z) + 1e-4), bV = normalize(vec3(vBV.x, 0.0, vBV.z) + 1e-4); float face = max(0.0, dot(bN, bV));
        float dust = 0.62 + 0.5 * bn(vec2((vBP.x + vBP.z) * 2.2, vBP.y * 0.22 - uBT * 0.35)) + 0.22 * bn(vec2((vBP.x - vBP.z) * 6.0, vBP.y * 0.7 - uBT * 0.8));
        diffuseColor.a *= pow(face, 2.6) * dust * 1.25;
        #include <opaque_fragment>`);
  };
  return m;
}
