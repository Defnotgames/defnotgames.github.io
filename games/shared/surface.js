// Surface helpers: turn painted textures into relief, and break up visible tiling on large areas.
import * as THREE from 'three';

const cache = new WeakMap();
// Normal map derived from a tiling canvas texture's brightness.
export function normalMapFrom(texture, strength = 2) {
  const img = texture.image;
  if (cache.has(img)) return share(cache.get(img), texture);
  const w = img.width, h = img.height, src = img.getContext('2d').getImageData(0, 0, w, h).data;
  const H = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) H[i] = (src[i * 4] * 0.35 + src[i * 4 + 1] * 0.5 + src[i * 4 + 2] * 0.15) / 255;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), out = g.createImageData(w, h), d = out.data;
  const at = (x, y) => H[((y + h) % h) * w + ((x + w) % w)];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y) + 0.5 * (at(x + 2, y) - at(x - 2, y))) * strength;
    const dy = (at(x, y + 1) - at(x, y - 1) + 0.5 * (at(x, y + 2) - at(x, y - 2))) * strength;
    const l = Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
    d[i] = (-dx / l * 0.5 + 0.5) * 255; d[i + 1] = (dy / l * 0.5 + 0.5) * 255; d[i + 2] = (1 / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  g.putImageData(out, 0, 0);
  const t = new THREE.CanvasTexture(c);
  cache.set(img, t);
  return share(t, texture);
}
function share(t, like) {
  const n = t.clone();
  n.wrapS = like.wrapS; n.wrapT = like.wrapT; n.repeat.copy(like.repeat); n.offset.copy(like.offset); n.anisotropy = like.anisotropy; n.needsUpdate = true;
  return n;
}

const NOISE = `
float sfHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float sfNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(sfHash(i), sfHash(i+vec2(1,0)), f.x), mix(sfHash(i+vec2(0,1)), sfHash(i+vec2(1,1)), f.x), f.y); }
float sfFbm(vec2 p){ return sfNoise(p)*0.55 + sfNoise(p*2.13+7.1)*0.3 + sfNoise(p*4.31+3.7)*0.15; }`;
// Tint a material by world position. `glsl` may use vec3 wp (world position), sfFbm(), and edits diffuseColor.
export function worldTint(mat, glsl) {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSfW;')
      .replace('#include <project_vertex>', `#include <project_vertex>
      vec4 sfW = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        sfW = instanceMatrix * sfW;
      #endif
      vSfW = (modelMatrix * sfW).xyz;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSfW;' + NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>\n{ vec3 wp = vSfW; ${glsl} }`);
  };
  mat.customProgramCacheKey = () => glsl;
  return mat;
}
