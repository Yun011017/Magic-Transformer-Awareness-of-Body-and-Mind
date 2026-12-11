// 原本的「貝殼小精靈」：GSR 變化越大，貝殼開得越大
import * as THREE from 'three';
import { Surface } from './chibi.js';

export class ShellSpirit {
  constructor(spec) {
    this.spec = spec;
    this.id = spec.id;
    this.name = spec.name;
    this.lines = spec.lines;
    this.group = new THREE.Group();
    this.jumpHeight = 0;
    this.buildShell();
    this.buildCreature();
  }

  // 扇貝外形：u 為角度、v 為半徑，加上放射狀稜線與向上彎曲
  shellGeometry(flip) {
    const U = 96, V = 24, ribs = 11;
    const pos = [], idx = [];
    for (let j = 0; j <= V; j++) {
      const v = j / V;
      for (let i = 0; i <= U; i++) {
        const u = (i / U - 0.5) * Math.PI * 0.95;
        const rr = 1.6 * v * (0.9 + 0.1 * Math.cos(u * 2));
        const rib = 0.07 * Math.abs(Math.sin(((i / U) * ribs) * Math.PI)) * v;
        pos.push(Math.sin(u) * rr, (0.45 * v * v + rib) * (flip ? -1 : 1), Math.cos(u) * rr);
      }
    }
    for (let j = 0; j < V; j++) {
      for (let i = 0; i < U; i++) {
        const a = j * (U + 1) + i, b = a + U + 1;
        if (flip) idx.push(a, b, a + 1, b, b + 1, a + 1);
        else idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  buildShell() {
    const mat = new THREE.MeshStandardMaterial({
      color: '#ffd9ec', roughness: 0.35, metalness: 0.15, side: THREE.DoubleSide,
      emissive: '#3a1d3a', emissiveIntensity: 0.4,
    });
    const hingeZ = -1.05, baseY = 0.05;
    const bottom = new THREE.Mesh(this.shellGeometry(false), mat);
    bottom.position.set(0, baseY, hingeZ);
    this.group.add(bottom);
    this.lidPivot = new THREE.Group();
    this.lidPivot.position.set(0, baseY + 0.9, hingeZ);
    this.lidPivot.add(new THREE.Mesh(this.shellGeometry(true), mat));
    this.group.add(this.lidPivot);
    const pearl = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 24, 16),
      new THREE.MeshStandardMaterial({ color: '#fff6e8', roughness: 0.15, metalness: 0.3 })
    );
    pearl.position.set(0, baseY + 0.45, hingeZ - 0.05);
    this.group.add(pearl);
  }

  buildCreature() {
    const c = (this.creature = new THREE.Group());
    c.position.set(0, 0.85, -0.05);
    this.bodyMat = new THREE.MeshStandardMaterial({ color: '#fff3fb', roughness: 0.45, emissive: '#6fe3d4', emissiveIntensity: 0.15 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.55, 48, 32), this.bodyMat);
    body.scale.set(1, 0.92, 0.95);
    c.add(body);
    const earGeo = new THREE.ConeGeometry(0.16, 0.38, 24);
    this.ears = [];
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(earGeo, this.bodyMat);
      this.ears.push(ear);
      ear.position.set(0.3 * s, 0.5, 0);
      ear.rotation.z = -0.4 * s;
      c.add(ear);
    }
    const eyeMat = new THREE.MeshStandardMaterial({ color: '#241a3a', roughness: 0.2 });
    const shineMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    this.eyes = [];
    for (const s of [-1, 1]) {
      const eye = new THREE.Group();
      eye.position.set(0.19 * s, 0.06, 0.47);
      eye.add(new THREE.Mesh(new THREE.SphereGeometry(0.085, 24, 16), eyeMat));
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.025, 12, 8), shineMat);
      shine.position.set(0.025, 0.03, 0.07);
      eye.add(shine);
      c.add(eye);
      this.eyes.push(eye);
    }
    const blushMat = new THREE.MeshBasicMaterial({ color: '#ff9fcf', transparent: true, opacity: 0.6 });
    for (const s of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.CircleGeometry(0.07, 20), blushMat);
      b.position.set(0.32 * s, -0.08, 0.44);
      b.rotation.y = 0.5 * s;
      c.add(b);
    }
    this.gemMat = new THREE.MeshStandardMaterial({
      color: '#6fe3d4', emissive: '#6fe3d4', emissiveIntensity: 0.6, roughness: 0.1, metalness: 0.4, flatShading: true,
    });
    this.gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), this.gemMat);
    this.gem.position.set(0, 0.36, 0.42);
    this.gem.scale.set(1, 1.3, 0.6);
    c.add(this.gem);
    this.accHolder = new THREE.Group();
    c.add(this.accHolder);
    const R = new THREE.Vector3(0.55, 0.506, 0.5225);
    this.accAnchor = { C: new THREE.Vector3(), R, surf: new Surface(new THREE.Vector3(), R), eyeX: 0.19, eyeY: 0.06 };
    this.group.add(c);
  }

  setAccessory(acc) {
    this.accHolder.clear();
    for (const e of this.ears) e.visible = true;
    if (!acc || !acc.build) return;
    this.accHolder.add(acc.build(this.accAnchor));
    if (acc.hidesEars) for (const e of this.ears) e.visible = false;
  }

  update({ t, dt, I, beat, bpm, active, mood }) {
    const open = active ? 0.45 + I * 0.5 + (mood === 'happy' ? 0.3 : 0) : 0.3;
    this.lidPivot.rotation.x += (-open - this.lidPivot.rotation.x) * (1 - Math.exp(-dt * 3));
    const c = this.creature;
    const hop = mood === 'happy' ? Math.abs(Math.sin(t * 8)) * 0.15 : 0;
    const bob = Math.sin(t * (bpm / 60) * Math.PI) * 0.03 * (active ? 1 : 0.4);
    c.position.y = 0.85 + bob + beat * 0.08 + hop;
    this.jumpHeight = hop;
    const sq = 1 + beat * 0.1;
    c.scale.set(sq, 2 - sq, sq);
    c.rotation.y = Math.sin(t * 0.6) * 0.25 * (0.4 + I);
    for (const e of this.eyes) {
      const blink = (t % 4) < 0.12 || mood === 'sleep' ? 0.15 : 1;
      const big = 1 + I * 0.35;
      e.scale.set(big, big * blink, big);
    }
  }

  setGlow(color, beat) {
    this.gemMat.color.copy(color);
    this.gemMat.emissive.copy(color);
    this.gemMat.emissiveIntensity = 0.4 + beat * 2.2;
    this.gem.rotation.y += 0.02;
    this.bodyMat.emissive.copy(color);
    this.bodyMat.emissiveIntensity = 0.08 + beat * 0.25;
  }

  dispose() {
    this.group.traverse((o) => {
      o.geometry?.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
    });
  }
}
