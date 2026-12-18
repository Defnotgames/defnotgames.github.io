// Strike Zone — planar reflection for the glossy lane (mirror across y = 0).
import * as THREE from 'three';

export class PlanarReflection {
  constructor(scale = 0.5) {
    this.scale = scale;
    this.rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType });
    this.cam = new THREE.PerspectiveCamera();
    this.uniforms = {
      reflTex: { value: this.rt.texture },
      reflMatrix: { value: new THREE.Matrix4() },
      reflStrength: { value: 1.0 },
    };
    this._n = new THREE.Vector3(0, 1, 0);
    this._p = new THREE.Vector3();
    this._camPos = new THREE.Vector3();
    this._rot = new THREE.Matrix4();
    this._look = new THREE.Vector3();
    this._target = new THREE.Vector3();
    this._view = new THREE.Vector3();
    this._plane = new THREE.Plane();
    this._clip = new THREE.Vector4();
    this._q = new THREE.Vector4();
    this.enabled = true;
  }
  setSize(w, h) { this.rt.setSize(Math.max(16, Math.floor(w * this.scale)), Math.max(16, Math.floor(h * this.scale))); }

  update(renderer, scene, camera, hide) {
    if (!this.enabled) return;
    const n = this._n, p = this._p.set(0, 0, 0), cam = this.cam;
    this._camPos.setFromMatrixPosition(camera.matrixWorld);
    if (this._camPos.y <= 0.001) return;
    this._view.subVectors(p, this._camPos).reflect(n).negate().add(p);
    this._rot.extractRotation(camera.matrixWorld);
    this._look.set(0, 0, -1).applyMatrix4(this._rot).add(this._camPos);
    this._target.subVectors(p, this._look).reflect(n).negate().add(p);
    cam.position.copy(this._view);
    cam.up.set(0, 1, 0).applyMatrix4(this._rot).reflect(n);
    cam.lookAt(this._target);
    cam.far = camera.far;
    cam.updateMatrixWorld();
    cam.projectionMatrix.copy(camera.projectionMatrix);
    const tm = this.uniforms.reflMatrix.value;
    tm.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    tm.multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    // Oblique near plane so nothing below the lane renders into the reflection.
    this._plane.setFromNormalAndCoplanarPoint(n, p).applyMatrix4(cam.matrixWorldInverse);
    const c = this._clip.set(this._plane.normal.x, this._plane.normal.y, this._plane.normal.z, this._plane.constant);
    const pm = cam.projectionMatrix, q = this._q;
    q.x = (Math.sign(c.x) + pm.elements[8]) / pm.elements[0];
    q.y = (Math.sign(c.y) + pm.elements[9]) / pm.elements[5];
    q.z = -1.0;
    q.w = (1.0 + pm.elements[10]) / pm.elements[14];
    c.multiplyScalar(2.0 / c.dot(q));
    pm.elements[2] = c.x; pm.elements[6] = c.y; pm.elements[10] = c.z + 1.0 - 0.003; pm.elements[14] = c.w;
    cam.projectionMatrixInverse.copy(pm).invert();

    const vis = hide.map(o => o.visible);
    for (const o of hide) o.visible = false;
    const prevRT = renderer.getRenderTarget();
    const prevShadow = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.rt);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.setRenderTarget(prevRT);
    renderer.shadowMap.autoUpdate = prevShadow;
    hide.forEach((o, i) => { o.visible = vis[i]; });
  }
}
