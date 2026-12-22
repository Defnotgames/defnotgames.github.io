// Backdrops, starfield/dust, lighting per biome, scrolling scenery and hazards with colliders.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { normalMapFrom, worldTint } from '../../shared/surface.js';
import { nebulaSky, groundTexture, windowTexture, stationTexture, rockTexture } from './textures.js';
import { asteroidGeos, rockMat, glowMat, stdMat, optimizeModel } from './models.js';
import { rand, pick, fbm3, clamp } from './util.js';

export const SPAWN_Z = -420;

const BIOMES = {
  space: {
    fog: 0x070814, fogNear: 180, fogFar: 430, sun: 0xfff0dc, sunI: 2.1, hemiSky: 0x7088ff, hemiGround: 0x301830, hemiI: 0.7,
    sunDir: [0.6, 0.7, 0.35], exposure: 1.05,
  },
  canyon: {
    fog: 0xd8784a, fogNear: 120, fogFar: 420, sun: 0xffd0a0, sunI: 3.0, hemiSky: 0xffb080, hemiGround: 0x5a2a18, hemiI: 0.9,
    sunDir: [-0.5, 0.55, -0.65], exposure: 1.0,
  },
  station: {
    fog: 0x05070d, fogNear: 160, fogFar: 430, sun: 0xd0e4ff, sunI: 2.4, hemiSky: 0x5070a0, hemiGround: 0x201810, hemiI: 0.6,
    sunDir: [0.4, 0.8, 0.3], exposure: 1.1,
  },
};

export class World {
  constructor(scene, renderer, quality) {
    this.scene = scene; this.renderer = renderer; this.quality = quality;
    this.root = new THREE.Group(); scene.add(this.root);
    this.objs = [];
    this.biome = null;
    this.hazard = 0.5;
    this.time = 0;
    this.bounds = { x: 15, yMin: -8, yMax: 9 };
    this.groundY = null;
    this.skies = {};

    // lights
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x222222, 0.7); scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.5);
    this.sun.castShadow = true;
    const sm = quality.mobile ? 1024 : 2048;
    this.sun.shadow.mapSize.set(sm, sm);
    const sc = this.sun.shadow.camera;
    sc.left = -38; sc.right = 38; sc.top = 30; sc.bottom = -30; sc.near = 1; sc.far = 220;
    this.sun.shadow.bias = -0.0005; this.sun.shadow.normalBias = 0.04;
    scene.add(this.sun); scene.add(this.sun.target);
    this.sun.target.position.set(0, -4, -30);

    // sky dome
    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), new THREE.MeshBasicMaterial({ side: THREE.BackSide, depthWrite: false, fog: false }));
    this.skyMesh.renderOrder = -10;
    scene.add(this.skyMesh);
    this.gradSky = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uSun: { value: new THREE.Vector3(-0.5, 0.25, -0.8).normalize() } },
      vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
      fragmentShader: `uniform vec3 uSun; varying vec3 vD;
        void main(){ float h = vD.y;
          vec3 zen = vec3(0.10,0.07,0.22); vec3 mid = vec3(0.55,0.22,0.25); vec3 hor = vec3(1.0,0.52,0.28);
          vec3 c = mix(hor, mid, smoothstep(0.0, 0.25, h)); c = mix(c, zen, smoothstep(0.2, 0.75, h));
          c = mix(c, vec3(0.5,0.22,0.12), smoothstep(0.0,-0.2,h));
          float s = max(0.0, dot(normalize(vD), uSun));
          c += vec3(1.6,1.1,0.6) * pow(s, 400.0) * 3.0 + vec3(1.0,0.5,0.2) * pow(s, 12.0) * 0.6;
          // distant moon
          vec3 md = normalize(vec3(0.5,0.45,-0.75)); float m = dot(vD, md);
          c = mix(c, vec3(0.95,0.85,0.8), smoothstep(0.9993, 0.9996, m) * 0.85);
          gl_FragColor = vec4(c, 1.0); }`,
    });

    // dust streaks (near parallax layer)
    const N = quality.mobile ? 260 : 520;
    this.dustN = N;
    this.dustPos = new Float32Array(N * 6);
    this.dustCol = new Float32Array(N * 6);
    this.dustZ = new Float32Array(N);
    for (let i = 0; i < N; i++) this._resetDust(i, rand(SPAWN_Z, 30));
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(this.dustPos, 3).setUsage(THREE.DynamicDrawUsage));
    dg.setAttribute('color', new THREE.BufferAttribute(this.dustCol, 3));
    dg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.dust = new THREE.LineSegments(dg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
    this.dust.frustumCulled = false;
    scene.add(this.dust);
    // mid parallax stars
    const M = 700;
    const sp = new Float32Array(M * 3);
    for (let i = 0; i < M; i++) { sp[i * 3] = rand(-500, 500); sp[i * 3 + 1] = rand(-300, 300); sp[i * 3 + 2] = rand(-800, -200); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, color: 0xcfd8ff, fog: false, transparent: true, opacity: 0.8 }));
    scene.add(this.stars);

    this._mats();
    this._tmpBox = new THREE.Box3();
  }

  _mats() {
    const gt = groundTexture();
    gt.repeat.set(6, 3);
    const STRATA = `float w = sfFbm(wp.xz * 0.045) * 5.0; float y = wp.y + w; float cl = smoothstep(-8.0, -3.0, wp.y);
      float b = sfNoise(vec2(y * 0.55, 3.0)) * 0.6 + sfNoise(vec2(y * 1.9, 9.0)) * 0.4;
      vec3 band = mix(vec3(0.62, 0.42, 0.36), vec3(1.25, 1.02, 0.82), b); band = mix(band, vec3(1.45, 1.3, 1.1), smoothstep(0.8, 0.86, sfNoise(vec2(y * 0.8, 21.0))));
      diffuseColor.rgb *= mix(vec3(0.82 + 0.4 * sfFbm(wp.xz * 0.12)), band, cl);`;
    this.groundMat = worldTint(new THREE.MeshStandardMaterial({ map: gt, normalMap: normalMapFrom(gt, 3), normalScale: new THREE.Vector2(1.6, 1.6), roughness: 0.95, metalness: 0.0, vertexColors: true }), STRATA);
    const rt = rockTexture(8, [170, 100, 70]); rt.repeat.set(2, 2);
    this.canyonRockMat = worldTint(new THREE.MeshStandardMaterial({ map: rt, normalMap: normalMapFrom(rt, 3), normalScale: new THREE.Vector2(1.5, 1.5), roughness: 0.9, metalness: 0.02 }), STRATA);
    const w = windowTexture();
    w.map.repeat.set(2, 3); w.emissive.repeat.set(2, 3);
    this.buildingMat = new THREE.MeshStandardMaterial({ map: w.map, emissiveMap: w.emissive, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.7, metalness: 0.2, color: 0x8a8890 });
    const st = stationTexture();
    st.map.repeat.set(2, 1); st.rough.repeat.set(2, 1); st.emissive.repeat.set(2, 1);
    this.stationMat = new THREE.MeshStandardMaterial({ map: st.map, roughnessMap: st.rough, emissiveMap: st.emissive, emissive: 0xffffff, emissiveIntensity: 1.5, metalness: 0.7, roughness: 0.6 });
    const st2 = stationTexture(33);
    st2.map.repeat.set(3, 3);
    this.floorMat = new THREE.MeshStandardMaterial({ map: st2.map, roughnessMap: st2.rough, metalness: 0.6, roughness: 0.65, color: 0x9aa0aa });
    this.gateMat = new THREE.MeshStandardMaterial({ map: st.map, color: 0xb0a080, metalness: 0.7, roughness: 0.45 });
    this.hazardMat = stdMat('hazardYellow', 0xffb020, 0.3, 0.5, { emissive: 0x402000 });
    this.darkMetal = stdMat('darkMetal', 0x2c3038, 0.85, 0.35);
    this.laserMat = glowMat(0xff2a40, 5, { transparent: true });
    this.cyanLight = glowMat(0x50d8ff, 4);
    this.amberLight = glowMat(0xffa030, 4);
  }

  _resetDust(i, z) {
    const a = rand(0, Math.PI * 2), r = rand(6, 90);
    const x = Math.cos(a) * r, y = Math.sin(a) * r * 0.7;
    const i6 = i * 6;
    this.dustPos[i6] = x; this.dustPos[i6 + 1] = y; this.dustPos[i6 + 2] = z;
    this.dustPos[i6 + 3] = x; this.dustPos[i6 + 4] = y; this.dustPos[i6 + 5] = z - 1;
    this.dustZ[i] = z;
    const b = rand(0.4, 1.2);
    const tint = this.biome === 'canyon' ? [1.0, 0.7, 0.45] : [0.75, 0.85, 1.2];
    this.dustCol[i6] = tint[0] * b; this.dustCol[i6 + 1] = tint[1] * b; this.dustCol[i6 + 2] = tint[2] * b;
    this.dustCol[i6 + 3] = 0; this.dustCol[i6 + 4] = 0; this.dustCol[i6 + 5] = 0;
  }

  sky(name) {
    if (this.skies[name]) return this.skies[name];
    let t;
    if (name === 'space') t = nebulaSky({ seed: 7, colors: [[110, 40, 170], [20, 90, 190], [210, 60, 120]] });
    else if (name === 'station') t = nebulaSky({ seed: 23, colors: [[30, 70, 140], [80, 30, 90]], density: 0.4, planet: { x: 0.25, y: 0.42, r: 110, c1: '#7ab8ff', c2: '#1d3c78', ring: true } });
    else if (name === 'menu') t = nebulaSky({ seed: 41, colors: [[150, 40, 120], [30, 80, 180], [40, 140, 160]] });
    this.skies[name] = t;
    return t;
  }

  clear() {
    for (const o of this.objs) { this.root.remove(o.obj); }
    this.objs.length = 0;
  }

  setBiome(name, hazard = 0.5) {
    this.clear();
    this.biome = name; this.hazard = hazard;
    const B = BIOMES[name === 'menu' ? 'space' : name];
    this.scene.fog = new THREE.Fog(B.fog, B.fogNear, B.fogFar);
    this.scene.background = new THREE.Color(B.fog);
    this.sun.color.set(B.sun); this.sun.intensity = B.sunI;
    this.sunDir = new THREE.Vector3(...B.sunDir).normalize();
    this.hemi.color.set(B.hemiSky); this.hemi.groundColor.set(B.hemiGround); this.hemi.intensity = B.hemiI;
    this.renderer.toneMappingExposure = B.exposure;
    if (name === 'canyon') {
      this.skyMesh.material = this.gradSky;
      this.gradSky.uniforms.uSun.value.copy(this.sunDir).setY(0.12).normalize();
    } else {
      if (this.skyMesh.material === this.gradSky) this.skyMesh.material = new THREE.MeshBasicMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
      this.skyMesh.material.map = this.sky(name);
      this.skyMesh.material.needsUpdate = true;
    }
    this.stars.visible = name !== 'canyon';
    for (let i = 0; i < this.dustN; i++) this._resetDust(i, rand(SPAWN_Z, 30));
    this.dust.geometry.attributes.color.needsUpdate = true;

    this.chunkZ = 40; // next chunk placement (front edge)
    this.obsDist = 0; this.nextObs = 60;
    this.special = [];
    if (name === 'space' || name === 'menu') {
      this.bounds = { x: 15, yMin: -9, yMax: 9 }; this.groundY = null;
      this.chunkLen = 1e9;
      // populate field and distant giants
      for (let z = 20; z > SPAWN_Z; z -= 12) this._spawnAsteroid(z, true);
      for (let i = 0; i < 4; i++) this._spawnGiant(rand(SPAWN_Z, -100));
    } else if (name === 'canyon') {
      this.bounds = { x: 15, yMin: -7.2, yMax: 10 }; this.groundY = -10;
      this.chunkLen = 120;
      this._initCanyonChunks();
    } else if (name === 'station') {
      this.bounds = { x: 13.5, yMin: -8, yMax: 9 }; this.groundY = -11;
      this.chunkLen = 40;
    }
    this.travel = 0;
    // fill chunks
    this._fillChunks(0);
  }

  // ---------- canyon ----------
  _initCanyonChunks() {
    if (!this.canyonChunks) {
      this.canyonChunks = [];
      for (let i = 0; i < 5; i++) {
        const geo = new THREE.PlaneGeometry(260, 120, 104, 40);
        geo.rotateX(-Math.PI / 2);
        geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3));
        const m = new THREE.Mesh(geo, this.groundMat);
        m.receiveShadow = true;
        this.canyonChunks.push(m);
      }
    }
    this.chunkIndex = 0;
    this.chunkPool = [...this.canyonChunks];
  }
  _displaceCanyon(mesh, k) {
    const geo = mesh.geometry, p = geo.attributes.position, c = geo.attributes.color;
    if (!mesh.userData.base) mesh.userData.base = Float32Array.from(p.array);
    const base = mesh.userData.base;
    for (let i = 0; i < p.count; i++) {
      const x = base[i * 3], zl = base[i * 3 + 2];
      const za = -(k * 120) + zl; // absolute
      const wobble = fbm3(za * 0.008, 3.1, 0, 3, 5) * 10;
      const ax = Math.abs(x - wobble * 0.4);
      const wallStart = 21 + fbm3(za * 0.02, x > 0 ? 1 : 2, 0, 3, 9) * 4;
      const wt = clamp((ax - wallStart) / 14, 0, 1);
      let cliff = wt * wt * (3 - 2 * wt) * (34 + fbm3(za * 0.03, x * 0.05, 1, 4, 12) * 24);
      // stepped benches and vertical gullies, like eroded sandstone
      const step = 6.5, q = cliff / step, fr = q - Math.floor(q); cliff = (Math.floor(q) + fr * fr * fr * (fr * (fr * 6 - 15) + 10)) * step * 0.7 + cliff * 0.3;
      cliff += wt * (Math.abs(fbm3(za * 0.09, 5.5, x > 0 ? 4 : 7, 3, 17)) * -9);
      const bumps = fbm3(x * 0.08, za * 0.08, 2, 3, 3) * (0.6 + wt * 6);
      const strata = wt > 0.2 ? Math.sin((cliff) * 0.9) * 0.6 : 0;
      const y = -10 + cliff + bumps + strata;
      p.setY(i, y);
      const shade = 0.75 + bumps * 0.12 + (wt > 0.1 ? Math.sin(y * 0.6) * 0.12 : 0);
      c.setXYZ(i, shade * (1 + wt * 0.1), shade * (0.95 - wt * 0.1), shade * (0.9 - wt * 0.15));
    }
    p.needsUpdate = true; c.needsUpdate = true;
    geo.computeVertexNormals();
  }

  _fillChunks(dz) {
    if (this.biome === 'canyon') {
      this.chunkZ += dz;
      while (this.chunkZ > SPAWN_Z - 60) {
        const m = this.chunkPool.shift();
        if (!m) break;
        this._displaceCanyon(m, this.chunkIndex++);
        m.position.set(0, 0, this.chunkZ - 60);
        this.root.add(m);
        this.objs.push({ obj: m, chunk: true, len: 120, colliders: [] });
        this.chunkZ -= 120;
      }
    } else if (this.biome === 'station') {
      this.chunkZ += dz;
      while (this.chunkZ > SPAWN_Z - 20) {
        const seg = this._trenchSegment();
        seg.position.z = this.chunkZ - 20;
        this.root.add(seg);
        this.objs.push({ obj: seg, chunk: true, len: 40, colliders: [] });
        this.chunkZ -= 40;
      }
    }
  }

  // ---------- trench ----------
  _trenchGeos() {
    if (this._tg) return this._tg;
    const wall = new THREE.BoxGeometry(4, 26, 40);
    const floor = new THREE.BoxGeometry(40, 2, 40);
    const rib = new RoundedBoxGeometry(2.2, 26, 3, 2, 0.4);
    const pipe = new THREE.CylinderGeometry(0.6, 0.6, 40, 10).rotateX(Math.PI / 2);
    const greebles = [];
    for (let i = 0; i < 18; i++) {
      const b = new THREE.BoxGeometry(rand(0.6, 1.6), rand(0.8, 4), rand(1, 7));
      b.translate(0, rand(-11, 11), rand(-18, 18));
      greebles.push(b);
    }
    const gre = mergeGeometries(greebles);
    const light = new THREE.BoxGeometry(0.15, 0.5, 6);
    const upper = new THREE.BoxGeometry(10, 5, 40);
    this._tg = { wall, floor, rib, pipe, gre, light, upper };
    return this._tg;
  }
  _trenchSegment() {
    if (!this._segTpl) this._segTpl = optimizeModel(this._buildTrenchSegment());
    return this._segTpl.clone();
  }
  _buildTrenchSegment() {
    const G = this._trenchGeos();
    const g = new THREE.Group();
    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(G.wall, this.stationMat); w.position.set(s * 19, 2, 0); w.receiveShadow = true; g.add(w);
      const gr = new THREE.Mesh(G.gre, this.darkMetal); gr.position.set(s * 16.7, 2, 0); gr.receiveShadow = true; gr.castShadow = true; g.add(gr);
      const rib = new THREE.Mesh(G.rib, this.darkMetal); rib.position.set(s * 16.4, 2, -18); rib.castShadow = true; g.add(rib);
      const pipe = new THREE.Mesh(G.pipe, this.darkMetal); pipe.position.set(s * 16.2, -7.5, 0); g.add(pipe);
      const pipe2 = new THREE.Mesh(G.pipe, this.hazardMat); pipe2.position.set(s * 16.2, 10, 0); pipe2.scale.set(0.6, 1, 0.6); g.add(pipe2);
      for (const y of [-4, 4]) {
        const l = new THREE.Mesh(G.light, s > 0 ? this.cyanLight : this.amberLight); l.position.set(s * 16.05, y, -8); g.add(l);
      }
      const up = new THREE.Mesh(G.upper, this.stationMat); up.position.set(s * 26, 17, 0); g.add(up);
    }
    const f = new THREE.Mesh(G.floor, this.floorMat); f.position.set(0, -12, 0); f.receiveShadow = true; g.add(f);
    const strip = new THREE.Mesh(G.light, this.cyanLight); strip.rotation.y = Math.PI / 2; strip.position.set(0, -10.95, 0); strip.scale.set(1, 0.3, 2); g.add(strip);
    return g;
  }

  // ---------- obstacles ----------
  _add(obj, data) {
    this.root.add(obj);
    const o = { obj, colliders: [], ...data };
    this.objs.push(o);
    return o;
  }

  _spawnAsteroid(z, initial = false) {
    const geos = asteroidGeos();
    const inLane = Math.random() < (this.hazard < 0.05 ? 0 : 0.35 + this.hazard * 0.45);
    let x, y, s;
    if (inLane) { x = rand(-17, 17); y = rand(-10, 10); s = Math.random() < 0.6 ? rand(1.2, 2.4) : rand(2.6, 4.6); }
    else { const a = rand(0, Math.PI * 2), r = rand(24, 70); x = Math.cos(a) * r; y = Math.sin(a) * r * 0.7; s = rand(2, 9); }
    if (initial && z > -60 && inLane) return; // keep start clear
    const m = new THREE.Mesh(pick(geos), rockMat());
    m.scale.set(s, s * rand(0.8, 1.1), s * rand(0.85, 1.15));
    m.position.set(x, y, z);
    m.rotation.set(rand(0, 6), rand(0, 6), rand(0, 6));
    m.castShadow = s < 6; m.receiveShadow = true;
    const small = s < 2.5;
    this._add(m, {
      kind: 'asteroid', spin: new THREE.Vector3(rand(-0.8, 0.8), rand(-0.8, 0.8), rand(-0.5, 0.5)),
      drift: new THREE.Vector3(rand(-1.5, 1.5), rand(-1, 1), 0),
      colliders: [{ t: 's', x: 0, y: 0, z: 0, r: s * 0.95 }],
      shootable: small, hp: small ? Math.ceil(s * 2) : 999, blocks: true, radius: s * 0.95, score: 50,
    });
  }
  _spawnGiant(z) {
    const s = rand(25, 55);
    const a = rand(0, Math.PI * 2);
    const m = new THREE.Mesh(pick(asteroidGeos()), rockMat());
    m.scale.setScalar(s);
    m.position.set(Math.cos(a) * rand(90, 160), Math.sin(a) * rand(60, 110), z);
    m.receiveShadow = true;
    this._add(m, { kind: 'giant', spin: new THREE.Vector3(rand(-0.1, 0.1), rand(-0.1, 0.1), 0), drift: new THREE.Vector3(), scrollK: 0.5 });
  }

  // canyon: rock pillar (vertical cylinder collider)
  _spawnPillar(z, x = rand(-14, 14)) {
    const h = rand(8, 24);
    const geo = new THREE.CylinderGeometry(rand(1.6, 2.4), rand(2.8, 3.6), h, 10, 6);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i);
      const n = 1 + fbm3(vx * 0.5, vy * 0.3, vz * 0.5, 3, 4) * 0.35;
      p.setXYZ(i, vx * n, vy, vz * n);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, this.canyonRockMat);
    m.position.set(x, -10 + h / 2, z); m.castShadow = true; m.receiveShadow = true;
    const r = 2.6;
    this._add(m, { kind: 'pillar', colliders: [{ t: 'c', x: 0, z: 0, r, y0: -h / 2 - 2, y1: h / 2 }], blocks: true });
  }
  _spawnArch(z) {
    const R = rand(12, 15), tube = 2.2;
    const geo = new THREE.TorusGeometry(R, tube, 12, 36, Math.PI);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i);
      const n = 1 + fbm3(vx * 0.3, vy * 0.3, vz * 0.3, 3, 8) * 0.12;
      p.setXYZ(i, vx * n, vy * n, vz * n);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, this.canyonRockMat);
    const cx = rand(-4, 4);
    m.position.set(cx, -12, z); m.castShadow = true; m.receiveShadow = true;
    this._add(m, { kind: 'arch', colliders: [{ t: 'a', x: 0, y: 0, R, tube: tube + 0.4 }], blocks: true });
  }
  _spawnBuilding(z, x = rand(-13, 13), h = rand(6, 20)) {
    const w = rand(3, 6), d = rand(3, 6);
    const g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.buildingMat);
    b.position.y = h / 2; b.castShadow = true; b.receiveShadow = true; g.add(b);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.6, 1.2, d * 0.6), this.darkMetal); roof.position.y = h + 0.6; g.add(roof);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 6), glowMat(0xff3030, 5)); beacon.position.y = h + 1.6; g.add(beacon);
    g.position.set(x, -10, z);
    this._add(g, { kind: 'building', colliders: [{ t: 'b', min: [-w / 2, 0, -d / 2], max: [w / 2, h + 1.2, d / 2] }], blocks: true });
  }
  _spawnBridge(z) {
    const y = rand(-4, 5);
    const g = new THREE.Group();
    const beam = new THREE.Mesh(new RoundedBoxGeometry(70, 1.8, 3, 2, 0.3), this.darkMetal);
    beam.castShadow = true; beam.receiveShadow = true; g.add(beam);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(70, 0.25, 0.25), glowMat(0xffa040, 3)); rail.position.set(0, 1.0, 1.6); g.add(rail);
    for (const x of [-30, 30]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(2.4, 30, 2.4), this.darkMetal); pylon.position.set(x, -15 - y * 0.0, 0); g.add(pylon);
    }
    g.position.set(0, y, z);
    this._add(g, { kind: 'bridge', colliders: [{ t: 'b', min: [-40, -0.9, -1.5], max: [40, 0.9, 1.5] }], blocks: true });
  }

  // trench gate with a rectangular opening; moving if `moving`
  spawnGate(z, moving = false) {
    const W = 34, H = 22, hw = 6 + (1 - this.hazard) * 2, hh = 4.5 + (1 - this.hazard) * 1.5;
    const g = new THREE.Group();
    const parts = [];
    const mk = (w, h, x, y) => {
      if (w <= 0 || h <= 0) return;
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 2), this.gateMat);
      m.position.set(x, y, 0); m.castShadow = true; m.receiveShadow = true; g.add(m);
      parts.push(m);
    };
    const hx = rand(-13.5 + hw, 13.5 - hw), hy = rand(-8 + hh, 9 - hh);
    const left = -W / 2, right = W / 2, bot = -11, top = bot + H;
    const build = (hx, hy) => {
      for (const m of parts) g.remove(m);
      parts.length = 0;
      mk(hx - hw - left, H, (left + hx - hw) / 2, (bot + top) / 2);
      mk(right - (hx + hw), H, (hx + hw + right) / 2, (bot + top) / 2);
      mk(hw * 2, (hy - hh) - bot, hx, (bot + hy - hh) / 2);
      mk(hw * 2, top - (hy + hh), hx, (hy + hh + top) / 2);
    };
    build(hx, hy);
    // glowing frame around the hole
    const frame = new THREE.Group();
    const fm = glowMat(0x40e0ff, 3);
    const fg = new THREE.BoxGeometry(1, 1, 0.3);
    const strips = [[hw * 2, 0.25, 0, hh], [hw * 2, 0.25, 0, -hh], [0.25, hh * 2, hw, 0], [0.25, hh * 2, -hw, 0]];
    for (const [w, h, x, y] of strips) { const s = new THREE.Mesh(fg, fm); s.scale.set(w, h, 1); s.position.set(x, y, 1.1); frame.add(s); }
    frame.position.set(hx, hy, 0); g.add(frame);
    g.position.z = z;
    const o = this._add(g, { kind: 'gate', blocks: true, gate: { hx, hy, hw, hh, W, bot, top }, scored: false });
    const updateColl = () => {
      const { hx, hy } = o.gate;
      o.colliders = [
        { t: 'b', min: [left, bot, -1], max: [hx - hw, top, 1] },
        { t: 'b', min: [hx + hw, bot, -1], max: [right, top, 1] },
        { t: 'b', min: [hx - hw, bot, -1], max: [hx + hw, hy - hh, 1] },
        { t: 'b', min: [hx - hw, hy + hh, -1], max: [hx + hw, top, 1] },
      ];
    };
    updateColl();
    if (moving) {
      const ph = rand(0, 6), amp = 13.5 - hw - 0.5;
      o.update = (dt, t) => {
        const nx = Math.sin(t * 0.9 + ph) * amp;
        o.gate.hx = nx; frame.position.x = nx;
        build(nx, o.gate.hy); updateColl();
      };
    }
    return o;
  }
  spawnLaserFence(z) {
    const g = new THREE.Group();
    const beams = [];
    const n = 4;
    const ys = [];
    for (let i = 0; i < n; i++) ys.push(-8 + i * 5 + rand(-0.6, 0.6));
    const gap = Math.floor(rand(0, n));
    const bg = new THREE.CylinderGeometry(0.22, 0.22, 34, 8).rotateZ(Math.PI / 2);
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(bg, this.laserMat);
      m.position.y = ys[i]; g.add(m);
      const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 34, 8).rotateZ(Math.PI / 2), glowMat(0xff2040, 0.8, { transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.add(glow);
      beams.push({ m, y: ys[i], on: i !== gap, phase: i * 0.7 });
    }
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(1.2, 22, 1.2), this.darkMetal); post.position.set(s * 16.6, 0, 0); g.add(post);
    }
    g.position.z = z;
    const o = this._add(g, { kind: 'fence', blocks: false, beams });
    o.update = (dt, t) => {
      o.colliders = [];
      for (const b of beams) {
        const cyc = (t * 0.6 + b.phase) % 3;
        const on = b.on ? cyc < 2.2 : false;
        b.m.visible = on;
        if (on) o.colliders.push({ t: 'b', min: [-17, b.y - 0.5, -0.5], max: [17, b.y + 0.5, 0.5] });
      }
    };
    o.update(0, 0);
    return o;
  }
  _spawnTrenchPipe(z) {
    const y = rand(-8, 8);
    const g = new THREE.Group();
    const p = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 36, 14).rotateZ(Math.PI / 2), this.hazardMat);
    p.castShadow = true; g.add(p);
    for (const x of [-8, 0, 8]) { const r = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.2, 8, 16).rotateY(Math.PI / 2), this.darkMetal); r.position.x = x; g.add(r); }
    g.position.set(0, y, z);
    this._add(g, { kind: 'pipe', colliders: [{ t: 'b', min: [-18, -1.2, -1.2], max: [18, 1.2, 1.2] }], blocks: true });
  }

  _spawnObstacle(z) {
    const h = this.hazard;
    if (this.biome === 'space' || this.biome === 'menu') {
      this._spawnAsteroid(z);
      if (Math.random() < 0.02) this._spawnGiant(z - 100);
    } else if (this.biome === 'canyon') {
      const r = Math.random();
      if (this.special.includes('city')) { this._spawnBuilding(z); if (Math.random() < 0.5) this._spawnBuilding(z - rand(5, 10)); }
      else if (r < 0.45) this._spawnPillar(z);
      else if (r < 0.65) this._spawnArch(z);
      else if (r < 0.8) this._spawnBridge(z);
      else this._spawnBuilding(z);
      // scenery-only mesas outside the lane
      void h;
    } else if (this.biome === 'station') {
      const r = Math.random();
      if (this.special.includes('gates')) { if (r < 0.7) this.spawnGate(z, Math.random() < 0.4); else this.spawnLaserFence(z); }
      else if (r < 0.3) this.spawnGate(z, Math.random() < 0.3);
      else if (r < 0.55) this.spawnLaserFence(z);
      else this._spawnTrenchPipe(z);
    }
  }

  obstacleSpacing() {
    const h = this.hazard;
    if (this.biome === 'space' || this.biome === 'menu') return 28 - h * 18;
    if (this.biome === 'canyon') return this.special.includes('city') ? 26 : 95 - h * 55;
    if (this.biome === 'station') return this.special.includes('gates') ? 70 : 140 - h * 70;
    return 50;
  }

  update(dt, speed, cam) {
    this.time += dt;
    const dz = speed * dt;
    this.travel += dz;
    // sky follows camera
    this.skyMesh.position.copy(cam.position);
    this.stars.position.set(cam.position.x * 0.9, cam.position.y * 0.9, 0);
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDir, 90);

    // dust
    const P = this.dustPos;
    const len = Math.min(26, 0.5 + speed * 0.09);
    for (let i = 0; i < this.dustN; i++) {
      let z = this.dustZ[i] + dz * 1.3;
      if (z > 30) { this._resetDust(i, SPAWN_Z + rand(0, 40)); z = this.dustZ[i]; }
      this.dustZ[i] = z;
      const i6 = i * 6;
      P[i6 + 2] = z; P[i6 + 5] = z - len;
    }
    this.dust.geometry.attributes.position.needsUpdate = true;
    this.dust.geometry.attributes.color.needsUpdate = true;

    // scenery scroll & cull
    for (let i = this.objs.length - 1; i >= 0; i--) {
      const o = this.objs[i];
      o.obj.position.z += dz * (o.scrollK ?? 1);
      if (o.spin) { o.obj.rotation.x += o.spin.x * dt; o.obj.rotation.y += o.spin.y * dt; o.obj.rotation.z += o.spin.z * dt; }
      if (o.drift) { o.obj.position.x += o.drift.x * dt; o.obj.position.y += o.drift.y * dt; }
      if (o.update) o.update(dt, this.time);
      const lim = o.chunk ? 30 + o.len / 2 : 40 + (o.radius || 0);
      if (o.obj.position.z > lim || o.dead) {
        this.root.remove(o.obj);
        if (o.chunk && this.biome === 'canyon') this.chunkPool.push(o.obj);
        this.objs.splice(i, 1);
      }
    }
    this._fillChunks(dz);
    // obstacle generation
    if (this.biome) {
      this.obsDist += dz;
      if (this.obsDist >= this.nextObs && !this.paused) {
        this.obsDist = 0;
        this.nextObs = this.obstacleSpacing() * rand(0.7, 1.3);
        if (this.hazard > 0.01 || this.biome === 'space' || this.biome === 'menu') this._spawnObstacle(SPAWN_Z);
      }
    }
  }

  // ---------- collisions ----------
  // returns obstacle hit or null; p in world, r radius
  collide(p, r) {
    for (const o of this.objs) {
      if (!o.colliders.length) continue;
      const op = o.obj.position;
      if (Math.abs(op.z - p.z) > 40) continue;
      for (const c of o.colliders) {
        if (c.t === 's') {
          const dx = p.x - op.x, dy = p.y - op.y, dz = p.z - op.z;
          if (dx * dx + dy * dy + dz * dz < (c.r + r) * (c.r + r)) return o;
        } else if (c.t === 'b') {
          const x = p.x - op.x, y = p.y - op.y, z = p.z - op.z;
          if (x > c.min[0] - r && x < c.max[0] + r && y > c.min[1] - r * 0.6 && y < c.max[1] + r * 0.6 && z > c.min[2] - r * 0.5 && z < c.max[2] + r * 0.5) return o;
        } else if (c.t === 'c') {
          const dx = p.x - op.x, dz = p.z - op.z, y = p.y - op.y;
          if (dx * dx + dz * dz < (c.r + r) * (c.r + r) && y > c.y0 && y < c.y1 + r * 0.5) return o;
        } else if (c.t === 'a') {
          const dz = p.z - op.z;
          if (Math.abs(dz) > c.tube + r) continue;
          const dx = p.x - op.x, dy = p.y - op.y;
          if (dy < 0) continue;
          const d = Math.abs(Math.hypot(dx, dy) - c.R);
          if (d < c.tube + r * 0.6) return o;
        }
      }
    }
    return null;
  }

  // segment test for lasers: returns {o, t} for nearest blocker within segment a->b
  raycast(a, b) {
    let best = null, bt = 1;
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    for (const o of this.objs) {
      if (!o.blocks || !o.colliders.length) continue;
      const op = o.obj.position;
      if (op.z < Math.min(a.z, b.z) - 30 || op.z > Math.max(a.z, b.z) + 30) continue;
      for (const c of o.colliders) {
        let t = null;
        if (c.t === 's') {
          const fx = a.x - op.x, fy = a.y - op.y, fz = a.z - op.z;
          const A = dx * dx + dy * dy + dz * dz, B = 2 * (fx * dx + fy * dy + fz * dz), C = fx * fx + fy * fy + fz * fz - c.r * c.r;
          const disc = B * B - 4 * A * C;
          if (disc >= 0) { const tt = (-B - Math.sqrt(disc)) / (2 * A); if (tt >= 0 && tt <= 1) t = tt; else if (C < 0) t = 0; }
        } else if (c.t === 'b' || c.t === 'c') {
          const mn = c.t === 'b' ? c.min : [-c.r, c.y0, -c.r], mx = c.t === 'b' ? c.max : [c.r, c.y1, c.r];
          let t0 = 0, t1 = 1, ok = true;
          const o3 = [a.x - op.x, a.y - op.y, a.z - op.z], d3 = [dx, dy, dz];
          for (let k = 0; k < 3 && ok; k++) {
            if (Math.abs(d3[k]) < 1e-6) { if (o3[k] < mn[k] || o3[k] > mx[k]) ok = false; }
            else {
              let ta = (mn[k] - o3[k]) / d3[k], tb = (mx[k] - o3[k]) / d3[k];
              if (ta > tb) [ta, tb] = [tb, ta];
              t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
              if (t0 > t1) ok = false;
            }
          }
          if (ok) t = t0;
        }
        if (t !== null && t < bt) { bt = t; best = o; }
      }
    }
    return best ? { o: best, t: bt } : null;
  }
}
