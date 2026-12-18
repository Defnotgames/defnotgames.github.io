// Geometry helper: merge geometries with mixed index/attribute layouts.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function merge(geos) {
  const prepared = geos.map((g) => {
    let q = g.index ? g.toNonIndexed() : g;
    if (!q.attributes.normal) q.computeVertexNormals();
    if (!q.attributes.uv) q.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(q.attributes.position.count * 2), 2));
    for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') q.deleteAttribute(k);
    q.morphAttributes = {};
    return q;
  });
  const out = mergeGeometries(prepared, false);
  if (!out) throw new Error('merge failed');
  return out;
}
