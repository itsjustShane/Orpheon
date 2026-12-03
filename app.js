/* ==========================================================================
   ORPHEON — Maison Volumétrique
   Realistic Three.js WebGL Volumetric 3D Sculptures, Fresnel Shaders & UI
   ========================================================================== */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const DPR = Math.min(window.devicePixelRatio || 1, 2);

function isLightTheme() {
  return document.documentElement.getAttribute('data-theme') === 'light';
}

function onThemeChange(cb) {
  window.addEventListener('orpheon-theme', (e) => cb(e.detail === 'light'));
  cb(isLightTheme());
}

/* ==========================================================================
   1. Custom GLSL Realistic Volumetric Hologram Shader & Spotlight Cones
   ========================================================================== */

function createHoloMaterial({
  primary = 0x72f5ff,
  secondary = 0xff8bdd,
  core = 0x10324a,
  opacity = 0.9,
  scanDensity = 125.0,
} = {}) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    side: THREE.FrontSide,
    uniforms: {
      uTime: { value: 0 },
      uPrimary: { value: new THREE.Color(primary) },
      uSecondary: { value: new THREE.Color(secondary) },
      uCore: { value: new THREE.Color(core) },
      uOpacity: { value: opacity },
      uScanDensity: { value: scanDensity },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vWorldPos;

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vNormal = normalize(normalMatrix * normal);
        vec4 mvPos = viewMatrix * worldPos;
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uPrimary;
      uniform vec3 uSecondary;
      uniform vec3 uCore;
      uniform float uOpacity;
      uniform float uScanDensity;

      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vWorldPos;

      void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(vViewDir);

        // Realistic 3-Point Studio Shading
        vec3 L1 = normalize(vec3(0.55, 0.85, 0.65));
        vec3 L2 = normalize(vec3(-0.75, 0.35, -0.35));
        float diff1 = max(dot(N, L1), 0.0);
        float diff2 = max(dot(N, L2), 0.0);

        vec3 H1 = normalize(L1 + V);
        float spec = pow(max(dot(N, H1), 0.0), 42.0);

        // Optical Fresnel Rim Glow
        float fresnel = pow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 2.15);

        // Ultra-fine Coherent Horizontal Scanlines + Traveling Light Wave
        float scan = 0.88 + 0.12 * sin(vWorldPos.y * uScanDensity - uTime * 3.2);
        float sweep = smoothstep(0.92, 1.0, sin(vWorldPos.y * 2.2 - uTime * 1.4));

        vec3 shaded = uCore * 0.55
          + uPrimary * (diff1 * 0.62 + fresnel * 0.95 + sweep * 0.35)
          + uSecondary * (diff2 * 0.52 + pow(fresnel, 1.6) * 0.55)
          + vec3(1.0) * (spec * 0.58);

        shaded *= scan;

        float alpha = clamp(uOpacity * (0.58 + fresnel * 0.52 + diff1 * 0.22 + spec * 0.3), 0.15, 0.98);
        gl_FragColor = vec4(shaded, alpha);
      }
    `,
  });
}

function createVolumetricBeam(colorHex, topRadius, bottomRadius, height, opacity = 0.14) {
  const geo = new THREE.CylinderGeometry(topRadius, bottomRadius, height, 40, 1, true);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float edgeSoft = pow(abs(dot(normalize(vNormal), normalize(vViewDir))), 1.7);
        float vertFade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.12, 1.0 - vUv.y);
        gl_FragColor = vec4(uColor, uOpacity * edgeSoft * vertFade);
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}

/* ==========================================================================
   2. Realistic 3D Procedural Sculpt Builders
   ========================================================================== */

function buildSculptedHumanBust(holoMat, accentChromeMat, withCurlHair = true) {
  const group = new THREE.Group();

  // Anatomically Vertex-Sculpted Head (Cranium, Jaw, Brow, Nose, Cheekbones)
  const headGeo = new THREE.SphereGeometry(0.32, 64, 64);
  const pos = headGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // Elongate vertical head proportion
    y *= 1.24;

    // Taper lower jaw & chin
    if (y < 0) {
      const jawT = Math.min(1, -y / 0.39);
      x *= 1.0 - jawT * 0.34;
      z *= 1.0 - jawT * 0.18;
      if (z > 0) z += (1 - jawT) * 0.02;
    } else {
      // Cranial fullness
      x *= 1.02;
      z *= 1.05;
    }

    // Brow ridge & eye sockets on front (+z)
    if (z > 0.08) {
      const browFactor = Math.exp(-Math.pow((y - 0.08) / 0.055, 2)) * Math.exp(-Math.pow(x / 0.22, 2));
      z += browFactor * 0.032;

      // Subtle eye sockets
      const eyeSocketL = Math.exp(-Math.pow((x - 0.095) / 0.052, 2) - Math.pow((y - 0.035) / 0.042, 2));
      const eyeSocketR = Math.exp(-Math.pow((x + 0.095) / 0.052, 2) - Math.pow((y - 0.035) / 0.042, 2));
      z -= (eyeSocketL + eyeSocketR) * 0.028;

      // Sculpted Nose Bridge & Tip
      const noseBridge =
        Math.exp(-Math.pow(x / 0.038, 2)) *
        Math.exp(-Math.pow((y + 0.03) / 0.11, 2));
      const noseTip =
        Math.exp(-Math.pow(x / 0.042, 2)) *
        Math.exp(-Math.pow((y + 0.085) / 0.042, 2));
      z += noseBridge * 0.052 + noseTip * 0.038;

      // Subtle Lips & Chin prominence
      const lips = Math.exp(-Math.pow(x / 0.068, 2) - Math.pow((y + 0.175) / 0.028, 2));
      const chin = Math.exp(-Math.pow(x / 0.065, 2) - Math.pow((y + 0.285) / 0.045, 2));
      z += lips * 0.022 + chin * 0.024;
    }

    pos.setXYZ(i, x, y, z);
  }
  headGeo.computeVertexNormals();
  const head = new THREE.Mesh(headGeo, holoMat);
  head.position.set(0, 0.88, 0);
  group.add(head);

  // Expressive Curly / Textured Stage Hair Silhouette
  if (withCurlHair) {
    const hairGroup = new THREE.Group();
    const curlGeo = new THREE.IcosahedronGeometry(0.088, 2);
    for (let i = 0; i < 68; i++) {
      const phi = Math.acos(1 - (i / 68) * 1.38);
      const theta = i * 2.39996;
      // Leave face open in front
      const sx = Math.sin(phi) * Math.cos(theta);
      const sy = Math.cos(phi);
      const sz = Math.sin(phi) * Math.sin(theta);
      if (sz > 0.34 && sy < 0.48) continue;

      const m = new THREE.Mesh(curlGeo, holoMat);
      const scale = 0.75 + ((i * 17) % 10) * 0.045;
      m.scale.setScalar(scale);
      m.position.set(sx * 0.33, 0.92 + sy * 0.36, sz * 0.33 - 0.02);
      hairGroup.add(m);
    }
    group.add(hairGroup);
  }

  // Neck Column
  const neckGeo = new THREE.CylinderGeometry(0.125, 0.155, 0.32, 32);
  const neck = new THREE.Mesh(neckGeo, holoMat);
  neck.position.set(0, 0.44, -0.02);
  group.add(neck);

  // Sculpted Shoulders & Tailored Stage Jacket Torso
  const torsoPts = [
    new THREE.Vector2(0.001, 0.34),
    new THREE.Vector2(0.16, 0.33),
    new THREE.Vector2(0.52, 0.24),
    new THREE.Vector2(0.56, 0.08),
    new THREE.Vector2(0.47, -0.25),
    new THREE.Vector2(0.41, -0.68),
    new THREE.Vector2(0.44, -0.95),
    new THREE.Vector2(0.001, -0.95),
  ];
  const torsoGeo = new THREE.LatheGeometry(torsoPts, 48);
  torsoGeo.scale(1.0, 1.0, 0.56);
  torsoGeo.computeVertexNormals();
  const torso = new THREE.Mesh(torsoGeo, holoMat);
  torso.position.set(0, 0.02, -0.02);
  group.add(torso);

  // Tailored Jacket Lapels
  const lapelGeo = new THREE.BoxGeometry(0.09, 0.52, 0.04);
  const lapelL = new THREE.Mesh(lapelGeo, accentChromeMat || holoMat);
  lapelL.position.set(-0.13, 0.06, 0.24);
  lapelL.rotation.z = -0.24;
  lapelL.rotation.y = -0.2;
  const lapelR = lapelL.clone();
  lapelR.position.x = 0.13;
  lapelR.rotation.z = 0.24;
  lapelR.rotation.y = 0.2;
  group.add(lapelL, lapelR);

  return group;
}

function buildStudioMicrophone(chromeMat, glowMat) {
  const mic = new THREE.Group();

  // Weighted Stage Base
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.05, 40), chromeMat);
  base.position.y = -0.94;
  mic.add(base);

  // Vertical Chrome Stand Shaft
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 1.65, 24), chromeMat);
  shaft.position.y = -0.11;
  mic.add(shaft);

  // Clutch Collar
  const clutch = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.09, 24), chromeMat);
  clutch.position.y = 0.18;
  mic.add(clutch);

  // Classic Ribbed Broadcast / Condenser Capsule Head
  const headGroup = new THREE.Group();
  headGroup.position.y = 0.82;
  headGroup.rotation.z = 0.18;

  // U-Yoke Cradle
  const yoke = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.014, 16, 32, Math.PI), chromeMat);
  yoke.rotation.z = Math.PI;
  headGroup.add(yoke);

  // Capsule Pill Grille
  const capGeo = new THREE.CapsuleGeometry(0.088, 0.14, 16, 32);
  const capsule = new THREE.Mesh(capGeo, chromeMat);
  headGroup.add(capsule);

  // Inner Glowing Condenser Core & Chrome Ribs
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.062, 24, 24), glowMat);
  headGroup.add(core);

  for (let r = -2; r <= 2; r++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.091, 0.006, 12, 32), chromeMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = r * 0.042;
    headGroup.add(ring);
  }

  mic.add(headGroup);
  return mic;
}

function buildRealisticGuitar(holoMat, chromeMat, stringMat) {
  const guitar = new THREE.Group();

  // Authentic Archtop / Double-Bout Guitar Body Contour
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.68);
  shape.bezierCurveTo(0.46, -0.68, 0.54, -0.34, 0.32, -0.06);
  shape.bezierCurveTo(0.22, 0.06, 0.24, 0.18, 0.36, 0.3);
  shape.bezierCurveTo(0.46, 0.42, 0.34, 0.62, 0.12, 0.56);
  shape.lineTo(0.07, 0.52);
  shape.lineTo(-0.07, 0.52);
  shape.lineTo(-0.12, 0.56);
  shape.bezierCurveTo(-0.34, 0.62, -0.46, 0.42, -0.36, 0.3);
  shape.bezierCurveTo(-0.24, 0.18, -0.22, 0.06, -0.32, -0.06);
  shape.bezierCurveTo(-0.54, -0.34, -0.46, -0.68, 0, -0.68);

  const bodyGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.13,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.022,
    bevelSegments: 5,
    curveSegments: 36,
  });
  bodyGeo.center();
  const body = new THREE.Mesh(bodyGeo, holoMat);
  body.position.y = -0.36;
  guitar.add(body);

  // Dual Humbucker Pickups & Bridge in Chrome
  const pickupGeo = new THREE.BoxGeometry(0.24, 0.085, 0.035);
  const neckPickup = new THREE.Mesh(pickupGeo, chromeMat);
  neckPickup.position.set(0, -0.14, 0.095);
  const bridgePickup = new THREE.Mesh(pickupGeo, chromeMat);
  bridgePickup.position.set(0, -0.38, 0.095);
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 0.045), chromeMat);
  bridge.position.set(0, -0.54, 0.1);
  guitar.add(neckPickup, bridgePickup, bridge);

  // Volume / Tone Knobs
  for (let k = 0; k < 4; k++) {
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.03, 20), chromeMat);
    knob.rotation.x = Math.PI / 2;
    knob.position.set(0.2 + (k % 2) * 0.09, -0.58 - Math.floor(k / 2) * 0.09, 0.095);
    guitar.add(knob);
  }

  // Neck & Fretboard with 20 Individual 3D Metallic Frets
  const neck = new THREE.Mesh(new THREE.BoxGeometry(0.13, 1.08, 0.055), holoMat);
  neck.position.set(0, 0.56, 0.045);
  guitar.add(neck);

  for (let f = 0; f < 20; f++) {
    const fy = 0.06 + (1 - Math.pow(0.943, f)) * 1.95;
    if (fy > 1.06) break;
    const fret = new THREE.Mesh(new THREE.BoxGeometry(0.134, 0.007, 0.012), chromeMat);
    fret.position.set(0, fy, 0.078);
    guitar.add(fret);
  }

  // Headstock & 6 Tuning Pegs
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.28, 0.045), holoMat);
  head.position.set(0, 1.22, 0.035);
  head.rotation.x = -0.12;
  guitar.add(head);

  for (let p = 0; p < 6; p++) {
    const side = p < 3 ? -1 : 1;
    const row = p % 3;
    const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.06, 14), chromeMat);
    peg.rotation.z = Math.PI / 2;
    peg.position.set(side * 0.11, 1.14 + row * 0.075, 0.035);
    guitar.add(peg);
  }

  // 6 Individual Taut 3D Metallic Strings
  for (let s = 0; s < 6; s++) {
    const sx = -0.048 + (s / 5) * 0.096;
    const str = new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0032, 1.66, 8), stringMat);
    str.position.set(sx, 0.29, 0.098);
    guitar.add(str);
  }

  guitar.rotation.z = -0.32;
  return guitar;
}

function buildPhilosopherSculpt(holoMat, ringMat) {
  const group = new THREE.Group();

  // Classical Sculpted Bust
  const bust = buildSculptedHumanBust(holoMat, null, true);
  bust.scale.setScalar(0.86);
  bust.position.y = 0.2;
  group.add(bust);

  // Classical Beard / Chin Relief
  const beardGeo = new THREE.ConeGeometry(0.16, 0.26, 24);
  const beard = new THREE.Mesh(beardGeo, holoMat);
  beard.rotation.x = Math.PI;
  beard.position.set(0, 0.68, 0.14);
  group.add(beard);

  // Fluted Architectural Pedestal Plinth
  const plinthTop = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 0.12, 36), holoMat);
  plinthTop.position.y = -0.62;
  const plinthCol = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.36, 0.42, 20), holoMat);
  plinthCol.position.y = -0.88;
  const plinthBase = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.1, 0.86), holoMat);
  plinthBase.position.y = -1.12;
  group.add(plinthTop, plinthCol, plinthBase);

  // Orbiting Socratic Rings of Thought
  const r1 = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.011, 16, 80), ringMat);
  r1.rotation.x = 1.15;
  r1.rotation.y = 0.35;
  const r2 = new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.008, 16, 80), ringMat);
  r2.rotation.x = -0.95;
  r2.rotation.y = -0.4;
  r1.name = 'orbitRing1';
  r2.name = 'orbitRing2';
  group.add(r1, r2);

  return group;
}

function buildVisionaryOrrery(holoMat, pinkMat, chromeMat) {
  const group = new THREE.Group();

  // Multi-Gimbaled Celestial Armillary Rings
  const radii = [1.05, 0.88, 0.72];
  radii.forEach((r, idx) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.018 - idx * 0.003, 20, 90), idx % 2 === 0 ? holoMat : pinkMat);
    ring.rotation.set(idx * 0.7, idx * 0.5, idx * 0.3);
    ring.name = `gimbal_${idx}`;
    group.add(ring);
  });

  // Inner 3D Double-Helix Molecular Spire
  const helix = new THREE.Group();
  helix.name = 'helixCore';
  const steps = 30;
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const y = (t - 0.5) * 1.25;
    const ang = t * Math.PI * 3.2;
    const rad = 0.28;

    const p1 = new THREE.Vector3(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
    const p2 = new THREE.Vector3(Math.cos(ang + Math.PI) * rad, y, Math.sin(ang + Math.PI) * rad);

    const s1 = new THREE.Mesh(new THREE.SphereGeometry(0.036, 16, 16), holoMat);
    s1.position.copy(p1);
    const s2 = new THREE.Mesh(new THREE.SphereGeometry(0.036, 16, 16), pinkMat);
    s2.position.copy(p2);
    helix.add(s1, s2);

    if (i % 2 === 0) {
      const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, rad * 2, 10), chromeMat);
      rung.position.set(0, y, 0);
      rung.rotation.z = Math.PI / 2;
      rung.rotation.y = -ang;
      helix.add(rung);
    }
  }
  group.add(helix);
  return group;
}

function buildGrandPiano(holoMat, pinkHoloMat, chromeMat) {
  const piano = new THREE.Group();

  // Authentic Concert Grand S-Curve Rim Contour
  const shape = new THREE.Shape();
  shape.moveTo(-0.85, -0.65);
  shape.lineTo(0.85, -0.65);
  shape.lineTo(0.85, -0.15);
  shape.bezierCurveTo(0.85, 0.32, 0.35, 0.38, 0.18, 0.68);
  shape.bezierCurveTo(0.02, 0.98, -0.65, 1.05, -0.82, 0.55);
  shape.lineTo(-0.85, -0.65);

  const rimGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.28,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 4,
    curveSegments: 36,
  });
  const body = new THREE.Mesh(rimGeo, holoMat);
  body.rotation.x = -Math.PI / 2;
  body.position.y = 0.05;
  piano.add(body);

  // Propped-Open Curved Grand Lid
  const lidGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.025,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
  });
  const lid = new THREE.Mesh(lidGeo, pinkHoloMat);
  lid.rotation.x = -Math.PI / 2;
  // Hinge along left spine (-0.85)
  const lidPivot = new THREE.Group();
  lidPivot.position.set(-0.85, 0.34, 0);
  lid.position.set(0.85, 0, 0);
  lidPivot.rotation.z = 0.52;
  lidPivot.add(lid);
  piano.add(lidPivot);

  // Lid Prop Stick
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.82, 12), chromeMat);
  stick.position.set(0.45, 0.66, 0.25);
  stick.rotation.z = -0.35;
  piano.add(stick);

  // 88-Style White & Raised Black 3D Keyboard Bed along front (+z)
  const keyBed = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.08, 0.24), holoMat);
  keyBed.position.set(0, 0.14, 0.72);
  piano.add(keyBed);

  for (let k = 0; k < 28; k++) {
    const kx = -0.76 + (k / 27) * 1.52;
    const wKey = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.03, 0.19), chromeMat);
    wKey.position.set(kx, 0.195, 0.74);
    piano.add(wKey);

    if (k % 7 !== 2 && k % 7 !== 6 && k < 27) {
      const bKey = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.045, 0.12), pinkHoloMat);
      bKey.position.set(kx + 0.027, 0.215, 0.7);
      piano.add(bKey);
    }
  }

  // 3 Tapered Legs & Pedal Lyre
  const legPositions = [
    [-0.72, -0.42, 0.52],
    [0.72, -0.42, 0.52],
    [-0.35, -0.42, -0.68],
  ];
  legPositions.forEach(([lx, ly, lz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.028, 0.92, 20), holoMat);
    leg.position.set(lx, ly, lz);
    piano.add(leg);
  });

  const lyre = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.78, 0.04), chromeMat);
  lyre.position.set(0, -0.44, 0.55);
  piano.add(lyre);

  return piano;
}

/* ==========================================================================
   3. Scene Initializers (Visibility-Gated 60fps Three.js Renderers)
   ========================================================================== */

function setupRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(DPR);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  return renderer;
}

function syncRendererSize(renderer, camera, canvas) {
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(1, Math.floor(rect.width));
  const h = Math.max(1, Math.floor(rect.height));
  if (canvas.width !== w * DPR || canvas.height !== h * DPR) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
}

function observeVisibility(el, onChange) {
  if (!('IntersectionObserver' in window)) {
    onChange(true);
    return;
  }
  const io = new IntersectionObserver(
    (entries) => entries.forEach((e) => onChange(e.isIntersecting)),
    { rootMargin: '120px' }
  );
  io.observe(el);
}

/* --- HERO 3D STAGE --- */
function initHero3D() {
  const canvas = document.getElementById('hero-stage-canvas');
  if (!canvas) return;

  const renderer = setupRenderer(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1.2, 0.1, 50);
  camera.position.set(0, 0.35, 3.85);

  // Studio Lighting
  scene.add(new THREE.AmbientLight(0x1a384c, 1.2));
  const keyLight = new THREE.DirectionalLight(0x72f5ff, 3.2);
  keyLight.position.set(2.5, 4.0, 3.0);
  const rimLight = new THREE.PointLight(0xff8bdd, 4.5, 10);
  rimLight.position.set(-2.4, 2.2, -1.5);
  const frontFill = new THREE.PointLight(0xe8faff, 1.8, 8);
  frontFill.position.set(0.5, 1.2, 2.8);
  scene.add(keyLight, rimLight, frontFill);

  const holoMat = createHoloMaterial({ primary: 0x72f5ff, secondary: 0xff8bdd, opacity: 0.92 });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xdff8ff,
    metalness: 0.94,
    roughness: 0.14,
    emissive: 0x103445,
    emissiveIntensity: 0.45,
  });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0x72f5ff });

  const stageGroup = new THREE.Group();

  // Sculpted Vocalist + Posed Arm reaching toward Vintage Studio Mic
  const singer = buildSculptedHumanBust(holoMat, chromeMat, true);
  singer.position.set(-0.24, -0.05, 0);
  singer.rotation.y = 0.24;
  stageGroup.add(singer);

  // Sculpted Arm reaching to Microphone Stand
  const armCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.18, 0.12, 0.04),
    new THREE.Vector3(0.32, -0.18, 0.22),
    new THREE.Vector3(0.38, 0.22, 0.32),
  ]);
  const armMesh = new THREE.Mesh(new THREE.TubeGeometry(armCurve, 24, 0.068, 16, false), holoMat);
  stageGroup.add(armMesh);

  // Realistic Studio Ribbon/Condenser Microphone
  const mic = buildStudioMicrophone(chromeMat, glowMat);
  mic.position.set(0.4, -0.06, 0.34);
  mic.rotation.y = -0.35;
  stageGroup.add(mic);

  // Reflective Obsidian Stage Deck + Glowing Trim Rings
  const deck = new THREE.Mesh(
    new THREE.CylinderGeometry(1.55, 1.65, 0.06, 64),
    new THREE.MeshStandardMaterial({ color: 0x06131f, metalness: 0.88, roughness: 0.18 })
  );
  deck.position.y = -1.02;
  stageGroup.add(deck);

  const deckRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.38, 0.012, 16, 90),
    new THREE.MeshBasicMaterial({ color: 0x72f5ff })
  );
  deckRing.rotation.x = Math.PI / 2;
  deckRing.position.y = -0.98;
  stageGroup.add(deckRing);

  // Overhead Volumetric Spotlight Cones
  const beamCyan = createVolumetricBeam(0x72f5ff, 0.18, 1.55, 3.8, 0.14);
  beamCyan.position.set(0.25, 0.85, -0.2);
  beamCyan.rotation.z = 0.14;
  const beamPink = createVolumetricBeam(0xff8bdd, 0.15, 1.35, 3.8, 0.11);
  beamPink.position.set(-0.35, 0.85, -0.3);
  beamPink.rotation.z = -0.16;
  scene.add(beamCyan, beamPink);

  // Floating Photonic Stage Particles
  const pGeo = new THREE.BufferGeometry();
  const pArr = new Float32Array(180 * 3);
  for (let i = 0; i < 180; i++) {
    pArr[i * 3] = (Math.random() - 0.5) * 3.2;
    pArr[i * 3 + 1] = -0.95 + Math.random() * 2.6;
    pArr[i * 3 + 2] = (Math.random() - 0.5) * 2.4;
  }
  pGeo.setAttribute('position', new THREE.BufferAttribute(pArr, 3));
  const particles = new THREE.Points(
    pGeo,
    new THREE.PointsMaterial({ color: 0x72f5ff, size: 0.025, transparent: true, opacity: 0.65 })
  );
  scene.add(particles);
  scene.add(stageGroup);

  let targetX = 0;
  let targetY = 0;
  window.addEventListener(
    'pointermove',
    (e) => {
      targetX = (e.clientX / window.innerWidth - 0.5) * 0.55;
      targetY = (e.clientY / window.innerHeight - 0.5) * 0.22;
    },
    { passive: true }
  );

  onThemeChange((light) => {
    holoMat.uniforms.uPrimary.value.setHex(light ? 0x067d96 : 0x72f5ff);
    holoMat.uniforms.uSecondary.value.setHex(light ? 0xb81c88 : 0xff8bdd);
    holoMat.uniforms.uCore.value.setHex(light ? 0x183c52 : 0x10324a);
    deck.material.color.setHex(light ? 0xcfe0ea : 0x06131f);
    deckRing.material.color.setHex(light ? 0x08849c : 0x72f5ff);
    glowMat.color.setHex(light ? 0x08849c : 0x72f5ff);
    particles.material.color.setHex(light ? 0x08849c : 0x72f5ff);
    beamCyan.material.blending = light ? THREE.NormalBlending : THREE.AdditiveBlending;
    beamPink.material.blending = light ? THREE.NormalBlending : THREE.AdditiveBlending;
    beamCyan.material.uniforms.uColor.value.setHex(light ? 0x08849c : 0x72f5ff);
    beamPink.material.uniforms.uColor.value.setHex(light ? 0xc22591 : 0xff8bdd);
    beamCyan.material.needsUpdate = true;
    beamPink.material.needsUpdate = true;
  });

  let visible = true;
  observeVisibility(canvas, (v) => (visible = v));

  function animate(ms) {
    requestAnimationFrame(animate);
    if (!visible) return;

    const t = ms * 0.001;
    syncRendererSize(renderer, camera, canvas);
    holoMat.uniforms.uTime.value = t;

    stageGroup.rotation.y += (targetX + Math.sin(t * 0.55) * 0.16 - stageGroup.rotation.y) * 0.05;
    stageGroup.rotation.x += (-targetY * 0.35 - stageGroup.rotation.x) * 0.05;
    singer.position.y = -0.05 + Math.sin(t * 1.7) * 0.018;
    particles.rotation.y = t * 0.08;

    renderer.render(scene, camera);
  }
  requestAnimationFrame(animate);
}

/* --- SECTION 01: PANTHEON 360° ORBITABLE 3D SCULPTURES --- */
function initPantheon3D() {
  const canvas = document.getElementById('pantheon-canvas');
  if (!canvas) return;

  const renderer = setupRenderer(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1.2, 0.1, 50);
  camera.position.set(0, 0.25, 3.55);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.enableZoom = false;
  controls.enablePan = false;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 1.1;

  scene.add(new THREE.AmbientLight(0x1b3a4b, 1.4));
  const l1 = new THREE.DirectionalLight(0x72f5ff, 3.0);
  l1.position.set(3, 4, 3);
  const l2 = new THREE.PointLight(0xff8bdd, 4.0, 10);
  l2.position.set(-3, 1.5, -2);
  scene.add(l1, l2);

  const cyanHolo = createHoloMaterial({ primary: 0x72f5ff, secondary: 0xff8bdd, opacity: 0.92 });
  const pinkHolo = createHoloMaterial({ primary: 0xff8bdd, secondary: 0x72f5ff, opacity: 0.9 });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe8faff,
    metalness: 0.95,
    roughness: 0.14,
    emissive: 0x112d3b,
    emissiveIntensity: 0.4,
  });
  const stringMat = new THREE.MeshBasicMaterial({ color: 0xa4faff });

  // Build All 4 Sculpted Models
  const model0 = new THREE.Group();
  const vBust = buildSculptedHumanBust(cyanHolo, chromeMat, true);
  vBust.scale.setScalar(0.85);
  vBust.position.set(-0.22, -0.05, 0);
  const vMic = buildStudioMicrophone(chromeMat, stringMat);
  vMic.scale.setScalar(0.88);
  vMic.position.set(0.42, -0.08, 0.22);
  model0.add(vBust, vMic);

  const model1 = buildRealisticGuitar(pinkHolo, chromeMat, stringMat);
  model1.scale.setScalar(0.95);
  model1.position.y = -0.15;

  const model2 = buildPhilosopherSculpt(cyanHolo, pinkHolo);
  model2.scale.setScalar(0.9);
  model2.position.y = 0.05;

  const model3 = buildVisionaryOrrery(cyanHolo, pinkHolo, chromeMat);
  model3.scale.setScalar(0.96);

  const models = [model0, model1, model2, model3];
  models.forEach((m, idx) => {
    m.visible = idx === 0;
    scene.add(m);
  });

  // Shared Volumetric Pedestal Beam
  const beam = createVolumetricBeam(0x72f5ff, 0.22, 1.35, 3.4, 0.11);
  beam.position.y = 0.5;
  scene.add(beam);

  onThemeChange((light) => {
    cyanHolo.uniforms.uPrimary.value.setHex(light ? 0x067d96 : 0x72f5ff);
    cyanHolo.uniforms.uSecondary.value.setHex(light ? 0xb81c88 : 0xff8bdd);
    pinkHolo.uniforms.uPrimary.value.setHex(light ? 0xb81c88 : 0xff8bdd);
    pinkHolo.uniforms.uSecondary.value.setHex(light ? 0x067d96 : 0x72f5ff);
    stringMat.color.setHex(light ? 0x06677a : 0xa4faff);
    beam.material.blending = light ? THREE.NormalBlending : THREE.AdditiveBlending;
    beam.material.uniforms.uColor.value.setHex(light ? 0x08849c : 0x72f5ff);
    beam.material.needsUpdate = true;
  });

  const metadataByArchetype = [
    {
      code: 'ARCHIVE // VOCALIST · 1968 RIBBON SESSION',
      subject: 'Sculpted Vocalist & Studio Mic',
      proximity: '1.4M EYE-CONTACT LOCK',
    },
    {
      code: 'ARCHIVE // VIRTUOSO · 20-FRET ARCHTOP SCULPT',
      subject: '3D Contoured Guitar & Live Strings',
      proximity: '360° FRETBOARD SPATIAL',
    },
    {
      code: 'CORPUS // LUMINARY · GRECO-ROMAN BUST',
      subject: 'Classical Orator & Socratic Plinth',
      proximity: '1.2M FIRESIDE SALON',
    },
    {
      code: 'MANUSCRIPT // GENIUS · ARMILLARY HELIX',
      subject: 'Celestial Orrery & Double Helix',
      proximity: 'UNSCRIPTED Q&A ACTIVE',
    },
  ];

  const buttons = document.querySelectorAll('.archetype-btn');
  const codeEl = document.getElementById('pantheon-code');
  const subjectEl = document.getElementById('pantheon-subject');
  const proxEl = document.getElementById('pantheon-proximity');

  buttons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.archetype) || 0;
      models.forEach((m, i) => {
        m.visible = i === idx;
      });
      beam.material.uniforms.uColor.value.setHex(idx % 2 === 0 ? 0x72f5ff : 0xff8bdd);
      buttons.forEach((b) => {
        b.classList.toggle('is-active', b === btn);
        b.setAttribute('aria-selected', b === btn ? 'true' : 'false');
      });
      const meta = metadataByArchetype[idx];
      if (codeEl) codeEl.textContent = meta.code;
      if (subjectEl) subjectEl.textContent = meta.subject;
      if (proxEl) proxEl.textContent = meta.proximity;
    });
  });

  let visible = true;
  observeVisibility(canvas, (v) => (visible = v));

  function animate(ms) {
    requestAnimationFrame(animate);
    if (!visible) return;
    const t = ms * 0.001;
    syncRendererSize(renderer, camera, canvas);

    cyanHolo.uniforms.uTime.value = t;
    pinkHolo.uniforms.uTime.value = t;

    if (model2.visible) {
      const r1 = model2.getObjectByName('orbitRing1');
      const r2 = model2.getObjectByName('orbitRing2');
      if (r1) r1.rotation.z = t * 0.5;
      if (r2) r2.rotation.z = -t * 0.38;
    }
    if (model3.visible) {
      for (let g = 0; g < 3; g++) {
        const ring = model3.getObjectByName(`gimbal_${g}`);
        if (ring) {
          ring.rotation.x += 0.005 * (g + 1);
          ring.rotation.y += 0.004 * (3 - g);
        }
      }
      const hc = model3.getObjectByName('helixCore');
      if (hc) hc.rotation.y = -t * 0.7;
    }

    controls.update();
    renderer.render(scene, camera);
  }
  requestAnimationFrame(animate);
}

/* --- SECTION 02: CHRONO-ACOUSTIC DE-AGING 3D STAGE --- */
function initChrono3D() {
  const canvas = document.getElementById('chrono-canvas');
  const slider = document.getElementById('chrono-slider');
  const pills = document.querySelectorAll('.era-pill');
  const yearDisp = document.getElementById('era-year-display');
  const tourDisp = document.getElementById('era-tour-display');
  const ageEl = document.getElementById('chrono-age');
  const vocalEl = document.getElementById('chrono-vocal');
  const opticsEl = document.getElementById('chrono-optics');
  const linkEl = document.getElementById('chrono-link');
  const narrativeEl = document.getElementById('chrono-narrative');
  if (!canvas || !slider) return;

  const renderer = setupRenderer(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1.2, 0.1, 50);
  camera.position.set(0, 0.22, 3.85);

  scene.add(new THREE.AmbientLight(0x1b3042, 1.3));
  const spot1 = new THREE.DirectionalLight(0xff8bdd, 3.2);
  spot1.position.set(2.5, 4, 2.5);
  const spot2 = new THREE.PointLight(0x72f5ff, 3.8, 12);
  spot2.position.set(-2.5, 2, 1.5);
  scene.add(spot1, spot2);

  const holoMat = createHoloMaterial({ primary: 0xff8bdd, secondary: 0x72f5ff, opacity: 0.92 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe8faff, metalness: 0.92, roughness: 0.16 });
  const stringMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

  const performerGroup = new THREE.Group();
  const bust = buildSculptedHumanBust(holoMat, chromeMat, true);
  bust.scale.setScalar(0.84);
  bust.position.set(0, 0.08, -0.06);
  const slungGuitar = buildRealisticGuitar(holoMat, chromeMat, stringMat);
  slungGuitar.scale.setScalar(0.66);
  slungGuitar.position.set(0.08, -0.22, 0.24);
  slungGuitar.rotation.z = -1.05;
  performerGroup.add(bust, slungGuitar);
  scene.add(performerGroup);

  // Horizontal Laser De-Aging Scanner Ring
  const scannerRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.86, 0.015, 16, 80),
    new THREE.MeshBasicMaterial({ color: 0x72f5ff })
  );
  scannerRing.rotation.x = Math.PI / 2;
  scene.add(scannerRing);

  // Fan of 5 Era-Reactive Volumetric Laser Cones
  const beams = [];
  for (let i = -2; i <= 2; i++) {
    const b = createVolumetricBeam(i % 2 === 0 ? 0xff8bdd : 0x72f5ff, 0.08, 0.95, 4.2, 0.11);
    b.position.set(i * 0.28, 0.7, -0.5);
    b.rotation.z = -i * 0.18;
    scene.add(b);
    beams.push(b);
  }

  function getEraProfile(year) {
    const projAge = year - 1951;
    const delta = 2026 - year;
    if (year <= 1979) {
      return {
        tour: `THE ${year} SUNSET STRIP CLUB RESIDENCY`,
        age: `${projAge} Years Old (De-Aged −${delta} Yrs)`,
        vocal: `${year} Analog Ribbon Warmth · Tenor Bloom`,
        optics: 'Warm Amber & Magenta Haze · 250-Cap Club',
        link: 'Live Motion-Rig Link + Master Tape Fusion',
        narrative: `You weren't born yet when they played a rain-soaked club in ${year}—or perhaps it was the night you fell in love. Today the living legend performs live via neural capture while standing before you in the radiant skin, voice, and hunger of age ${projAge}.`,
        c1: 0xff8bdd,
        c2: 0xe6c187,
        spread: 0.14,
      };
    } else if (year <= 1989) {
      return {
        tour: `WORLD STADIUM ZENITH TOUR · ${year}`,
        age: `${projAge} Years Old (De-Aged −${delta} Yrs)`,
        vocal: `${year} Arena Power Projection · Crystalline Highs`,
        optics: 'Electric Cyan & Pink Stadium Laser Array',
        link: 'Full-Stage 3D Choreography + Live Band Sync',
        narrative: `Relive the mythic ${year} stadium tour when every chorus shook the concrete. Orpheon restores peak ${projAge}-year-old stage athleticism and soaring upper-register power.`,
        c1: 0x72f5ff,
        c2: 0xff8bdd,
        spread: 0.3,
      };
    } else if (year <= 2004) {
      return {
        tour: `CANDLELIT UNPLUGGED RECORDING · ${year}`,
        age: `${projAge} Years Old (De-Aged −${delta} Yrs)`,
        vocal: `${year} Intimate Acoustic Grain · Close-Mic Breath`,
        optics: 'Periwinkle & Rose-Gold Halo · In-The-Round Salon',
        link: 'Sub-Millimeter Fingerpicking & Eye-Line Telemetry',
        narrative: `Sit ten feet from their ${year} acoustic renaissance, hearing wooden fretboard resonance and between-song stories restored to age ${projAge}.`,
        c1: 0xa8c9ff,
        c2: 0xff8bdd,
        spread: 0.18,
      };
    } else {
      return {
        tour: `LIVE NEURAL TELEPRESENCE · ${year} EDITION`,
        age: `${projAge} Years Old (${delta === 0 ? 'Real-Time Present' : `De-Aged −${delta} Yrs`})`,
        vocal: 'Pure Master Formant · Wave-Field Spatial',
        optics: 'Crystalline Hyper-Cyan Array · Zero-Latency Stream',
        link: 'Direct Studio-to-Sanctuary Live 3D Broadcast',
        narrative: `Broadcast live into your salon—or seamlessly morphing mid-concert from their wise ${year} presence back into their 1974 debut for the final encore.`,
        c1: 0x72f5ff,
        c2: 0xa8c9ff,
        spread: 0.22,
      };
    }
  }

  function applyYear(yr) {
    const year = Number(yr);
    slider.value = String(year);
    const p = getEraProfile(year);
    if (yearDisp) yearDisp.textContent = String(year);
    if (tourDisp) tourDisp.textContent = p.tour;
    if (ageEl) ageEl.textContent = p.age;
    if (vocalEl) vocalEl.textContent = p.vocal;
    if (opticsEl) opticsEl.textContent = p.optics;
    if (linkEl) linkEl.textContent = p.link;
    if (narrativeEl) narrativeEl.textContent = p.narrative;

    const light = isLightTheme();
    const c1 = light ? (p.c1 === 0x72f5ff ? 0x067d96 : 0xb81c88) : p.c1;
    const c2 = light ? (p.c2 === 0xe6c187 ? 0xb57c28 : 0x067d96) : p.c2;
    holoMat.uniforms.uPrimary.value.setHex(c1);
    holoMat.uniforms.uSecondary.value.setHex(c2);
    scannerRing.material.color.setHex(c1);
    beams.forEach((b, idx) => {
      const i = idx - 2;
      b.rotation.z = -i * p.spread;
      b.material.uniforms.uColor.value.setHex(idx % 2 === 0 ? c1 : c2);
    });

    pills.forEach((pill) => pill.classList.toggle('is-active', Number(pill.dataset.year) === year));
  }

  slider.addEventListener('input', (e) => applyYear(e.target.value));
  pills.forEach((pill) => pill.addEventListener('click', () => applyYear(pill.dataset.year)));
  applyYear(1974);

  onThemeChange((light) => {
    holoMat.uniforms.uCore.value.setHex(light ? 0x1d354a : 0x10324a);
    stringMat.color.setHex(light ? 0x091520 : 0xffffff);
    beams.forEach((b) => {
      b.material.blending = light ? THREE.NormalBlending : THREE.AdditiveBlending;
      b.material.needsUpdate = true;
    });
    applyYear(slider.value);
  });

  let visible = true;
  observeVisibility(canvas, (v) => (visible = v));

  function animate(ms) {
    requestAnimationFrame(animate);
    if (!visible) return;
    const t = ms * 0.001;
    syncRendererSize(renderer, camera, canvas);

    holoMat.uniforms.uTime.value = t;
    performerGroup.rotation.y = Math.sin(t * 0.65) * 0.34;
    scannerRing.position.y = Math.sin(t * 1.35) * 0.85;

    renderer.render(scene, camera);
  }
  requestAnimationFrame(animate);
}

/* --- SECTION 05: PRIVATE SANCTUARY 3D CONCERT GRAND PIANO --- */
function initSanctuary3D() {
  const canvas = document.getElementById('sanctuary-canvas');
  if (!canvas) return;

  const renderer = setupRenderer(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1.8, 0.1, 50);
  camera.position.set(1.2, 1.15, 4.15);
  camera.lookAt(0.35, 0.05, 0);

  scene.add(new THREE.AmbientLight(0x1f1932, 1.5));
  const key = new THREE.DirectionalLight(0x72f5ff, 2.8);
  key.position.set(3, 4, 2);
  const pink = new THREE.PointLight(0xff8bdd, 4.5, 12);
  pink.position.set(0.8, 2.2, 1.8);
  scene.add(key, pink);

  const cyanHolo = createHoloMaterial({ primary: 0x72f5ff, secondary: 0xff8bdd, opacity: 0.88 });
  const pinkHolo = createHoloMaterial({ primary: 0xff8bdd, secondary: 0xe6c187, opacity: 0.85 });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe8faff,
    metalness: 0.92,
    roughness: 0.15,
    emissive: 0x1a1026,
    emissiveIntensity: 0.4,
  });

  const stage = new THREE.Group();
  const piano = buildGrandPiano(cyanHolo, pinkHolo, chromeMat);
  stage.add(piano);

  // Concentric Floor Light Rings (matching Figma Make #private concentric rings)
  const floorRings = [];
  [1.35, 1.75, 2.15].forEach((rad, i) => {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(rad, 0.01, 12, 96),
      new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0x72f5ff : 0xff8bdd,
        transparent: true,
        opacity: 0.35 - i * 0.08,
      })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -0.86;
    stage.add(ring);
    floorRings.push(ring);
  });

  stage.position.set(0.88, -0.08, 0);
  scene.add(stage);

  onThemeChange((light) => {
    cyanHolo.uniforms.uPrimary.value.setHex(light ? 0x045d70 : 0x72f5ff);
    cyanHolo.uniforms.uSecondary.value.setHex(light ? 0x911269 : 0xff8bdd);
    cyanHolo.uniforms.uCore.value.setHex(light ? 0x0b2538 : 0x10324a);
    cyanHolo.uniforms.uOpacity.value = light ? 0.96 : 0.88;

    pinkHolo.uniforms.uPrimary.value.setHex(light ? 0x911269 : 0xff8bdd);
    pinkHolo.uniforms.uSecondary.value.setHex(light ? 0x045d70 : 0xe6c187);
    pinkHolo.uniforms.uCore.value.setHex(light ? 0x260d24 : 0x10324a);
    pinkHolo.uniforms.uOpacity.value = light ? 0.95 : 0.85;

    chromeMat.color.setHex(light ? 0x163244 : 0xe8faff);
    chromeMat.emissive.setHex(light ? 0x06202e : 0x1a1026);

    floorRings.forEach((r, idx) => {
      r.material.color.setHex(
        light ? (idx % 2 === 0 ? 0x056b7f : 0xa8197b) : idx % 2 === 0 ? 0x72f5ff : 0xff8bdd
      );
      r.material.opacity = light ? 0.48 - idx * 0.1 : 0.35 - idx * 0.08;
    });
  });

  let visible = true;
  observeVisibility(canvas, (v) => (visible = v));

  function animate(ms) {
    requestAnimationFrame(animate);
    if (!visible) return;
    const t = ms * 0.001;
    syncRendererSize(renderer, camera, canvas);

    cyanHolo.uniforms.uTime.value = t;
    pinkHolo.uniforms.uTime.value = t;
    stage.rotation.y = -0.45 + Math.sin(t * 0.35) * 0.22;

    renderer.render(scene, camera);
  }
  requestAnimationFrame(animate);
}

/* ==========================================================================
   4. Ambient Photonic Dust, Boundary Test & UI Controllers
   ========================================================================== */

function initPhotonBackdrop() {
  const canvas = document.getElementById('photon-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const motes = Array.from({ length: 48 }, () => ({
    x: Math.random(),
    y: Math.random(),
    vy: -(0.0001 + Math.random() * 0.0002),
    r: 0.8 + Math.random() * 1.5,
    cyan: Math.random() > 0.45,
    phase: Math.random() * Math.PI * 2,
  }));

  function render(t) {
    const w = (canvas.width = window.innerWidth);
    const h = (canvas.height = window.innerHeight);
    const light = isLightTheme();
    ctx.clearRect(0, 0, w, h);
    motes.forEach((m) => {
      m.y += m.vy;
      if (m.y < -0.02) {
        m.y = 1.02;
        m.x = Math.random();
      }
      const a = 0.22 * (0.6 + 0.4 * Math.sin(t * 0.002 + m.phase));
      ctx.beginPath();
      ctx.arc(m.x * w, m.y * h, m.r, 0, Math.PI * 2);
      ctx.fillStyle = m.cyan
        ? light
          ? `rgba(8, 132, 156, ${a})`
          : `rgba(114, 245, 255, ${a})`
        : light
          ? `rgba(194, 37, 145, ${a})`
          : `rgba(255, 139, 221, ${a})`;
      ctx.fill();
    });
    requestAnimationFrame(render);
  }
  requestAnimationFrame(render);
}

function initBoundaryField() {
  const box = document.getElementById('touch-boundary-box');
  const canvas = document.getElementById('boundary-canvas');
  const readout = document.getElementById('cursor-telemetry');
  if (!box || !canvas) return;

  const ctx = canvas.getContext('2d');
  let ptr = { x: -999, y: -999, active: false };

  box.addEventListener('pointermove', (e) => {
    const rect = box.getBoundingClientRect();
    ptr.x = e.clientX - rect.left;
    ptr.y = e.clientY - rect.top;
    ptr.active = true;
    if (readout) {
      readout.textContent = `PASS-THROUGH (${Math.round(ptr.x)}, ${Math.round(ptr.y)}) · 0.00N FORCE`;
    }
  });

  box.addEventListener('pointerleave', () => {
    ptr.active = false;
    if (readout) readout.textContent = 'PASS YOUR HAND / CURSOR THROUGH THE BEAM';
  });

  function render(time) {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    if (canvas.width !== w * DPR || canvas.height !== h * DPR) {
      canvas.width = w * DPR;
      canvas.height = h * DPR;
    }

    const light = isLightTheme();
    ctx.save();
    ctx.scale(DPR, DPR);
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = light ? 'source-over' : 'screen';

    const strands = 20;
    for (let s = 0; s < strands; s++) {
      const baseY = (h / (strands + 1)) * (s + 1);
      ctx.beginPath();
      for (let x = 0; x <= w; x += 10) {
        let y = baseY + Math.sin(x * 0.015 + time * 0.002 + s * 0.45) * 4.5;
        if (ptr.active) {
          const dx = x - ptr.x;
          const dy = y - ptr.y;
          const d = Math.hypot(dx, dy);
          if (d < 95 && d > 0.1) {
            y += (dy / d) * Math.pow(1 - d / 95, 2) * 34;
          }
        }
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle =
        s % 2 === 0
          ? light
            ? 'rgba(8, 132, 156, 0.28)'
            : 'rgba(114, 245, 255, 0.24)'
          : light
            ? 'rgba(194, 37, 145, 0.24)'
            : 'rgba(255, 139, 221, 0.20)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    if (ptr.active) {
      const halo = ctx.createRadialGradient(ptr.x, ptr.y, 2, ptr.x, ptr.y, 82);
      halo.addColorStop(0, light ? 'rgba(8, 132, 156, 0.22)' : 'rgba(114, 245, 255, 0.34)');
      halo.addColorStop(0.5, light ? 'rgba(194, 37, 145, 0.12)' : 'rgba(255, 139, 221, 0.14)');
      halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(ptr.x, ptr.y, 82, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
    requestAnimationFrame(render);
  }
  requestAnimationFrame(render);
}

function initUI() {
  // Header scroll & Segmented Light / Dark Theme Switcher
  const header = document.getElementById('site-header');
  const themeBtn = document.getElementById('theme-toggle-btn');

  window.addEventListener(
    'scroll',
    () => header && header.classList.toggle('is-scrolled', window.scrollY > 36),
    { passive: true }
  );

  function setThemeMode(mode) {
    const normalized = mode === 'light' ? 'light' : 'dark';
    const root = document.documentElement;
    root.setAttribute('data-theme', normalized);
    if (themeBtn) {
      themeBtn.setAttribute('aria-checked', normalized === 'dark' ? 'true' : 'false');
      themeBtn.querySelectorAll('.theme-switch-option').forEach((opt) => {
        opt.classList.toggle('is-active', opt.dataset.mode === normalized);
      });
    }
    window.dispatchEvent(new CustomEvent('orpheon-theme', { detail: normalized }));
    try {
      localStorage.setItem('orpheon-theme', normalized);
    } catch (_) {}
  }

  try {
    const saved = localStorage.getItem('orpheon-theme');
    if (saved === 'light' || saved === 'dual') {
      setThemeMode('light');
    } else {
      setThemeMode('dark');
    }
  } catch (_) {
    setThemeMode('dark');
  }

  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      setThemeMode(isLightTheme() ? 'dark' : 'light');
    });
  }

  // Reveal choreography
  const reveals = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('is-visible');
            io.unobserve(e.target);
          }
        });
      },
      { threshold: 0.1 }
    );
    reveals.forEach((el) => io.observe(el));
  } else {
    reveals.forEach((el) => el.classList.add('is-visible'));
  }

  // Service Accordion
  const rows = document.querySelectorAll('#service-accordion .service-row');
  rows.forEach((row) => {
    const btn = row.querySelector('.service-trigger');
    const drawer = row.querySelector('.service-drawer');
    if (!btn || !drawer) return;
    btn.addEventListener('click', () => {
      const isOpen = row.classList.contains('is-open');
      rows.forEach((other) => {
        other.classList.remove('is-open');
        other.querySelector('.service-trigger')?.setAttribute('aria-expanded', 'false');
        const od = other.querySelector('.service-drawer');
        if (od) od.style.maxHeight = '0px';
      });
      if (!isOpen) {
        row.classList.add('is-open');
        btn.setAttribute('aria-expanded', 'true');
        drawer.style.maxHeight = drawer.scrollHeight + 24 + 'px';
      }
    });
  });

  // Metadata Resonance Engine
  const sourceBtns = document.querySelectorAll('#source-grid .source-toggle');
  const personaBtns = document.querySelectorAll('#persona-tabs .persona-btn');
  const synthBtn = document.getElementById('synthesize-btn');
  const dossierCard = document.getElementById('dossier-card');

  const personas = {
    vinyl: {
      baseSignals: [
        '02:14 AM Repeat Cadence (×43)',
        'Era Affinity: 1971–1976 Analog Live',
        'Saved Reels: Backstage 16mm Footage',
      ],
      resTitle: '1971 Fillmore East Acoustic & Electric Encore',
      resDesc:
        'Decoded from your late-night replays of live B-sides: opens with an extended 9-minute volumetric slide-guitar prelude never performed after 1971.',
      deageTitle: '1975 Laurel Canyon Songbook (Restored to Age 25)',
      deageDesc:
        'Matched to your lossless album loops and saved archival clips—crystallizing pure 1975 vocal formants in an intimate 80-seat stage.',
      salonTitle: 'Post-Show Greenroom & Midnight Stoic Counsel',
      salonDesc:
        'Seeded from your social bookmarks on time and legacy—your luminary opens the conversation referencing the exact passage you saved at midnight.',
    },
    unplugged: {
      baseSignals: [
        'Acoustic Stem Replay Spike (23:45–01:30)',
        'Era Affinity: 1991–1996 Seattle & London',
        'Highlighted Essays: Modernist Poetics',
      ],
      resTitle: '1993 Candlelit Cello & Baritone Resurrection',
      resDesc:
        'Synthesized from your repeat-looped acoustic bridges: every raw breath, knit sweater texture, and between-song dry wit rendered three paces away.',
      deageTitle: '1994 Neo-Soul Debut Tour (Restored to Age 22)',
      deageDesc:
        'Calibrated from your playlist transitions—restoring velvet 1994 vocal agility and Fender Rhodes stage warmth with live artist telemetry.',
      salonTitle: '1-on-1 Lyric Notebook & Literary Salon',
      salonDesc:
        'Your departed poet-musician discusses unfinished verses and the modernist essays in your reading graph—everything short of passing you the pen.',
    },
    velvet: {
      baseSignals: [
        'Mono-to-Spatial Jazz Affinity (1956–1965)',
        'Midnight Horn & Piano Cadence',
        'Social Graph: Rhetoric & Statesmanship',
      ],
      resTitle: '1959 Midnight Village Vanguard Quartet',
      resDesc:
        'Summoned from your nocturnal jazz metadata: coherent brass bell reflections and upright bass resonance projected directly around your table.',
      deageTitle: '1966 Grand Chanson & Orchestra (Restored to Age 28)',
      deageDesc:
        'Living orchestral legend rewound sixty years to their Parisian premiere—conducted live in 360° wave-field acoustics.',
      salonTitle: 'Private Brandy & Statesperson Fireside',
      salonDesc:
        'Two hours of unscripted historical reflection calibrated to the speeches, biographies, and threads in your social metadata.',
    },
  };

  let currentPersona = 'vinyl';
  function renderDossier() {
    const connected = Array.from(sourceBtns).filter((b) => b.classList.contains('is-connected'));
    const streamCount = Math.max(1, connected.length);
    const matchPct = Math.min(99.8, (89.4 + streamCount * 1.6).toFixed(1));
    const code = Math.floor(1000 + Math.random() * 8999);

    if (dossierCard) {
      dossierCard.style.opacity = '0.55';
      setTimeout(() => (dossierCard.style.opacity = '1'), 150);
    }

    document.getElementById('dossier-id').textContent = `RESONANCE DOSSIER // #ORP-${code}`;
    document.getElementById('dossier-sources-count').textContent = `${streamCount} ACTIVE METADATA STREAM${
      streamCount > 1 ? 'S' : ''
    } · ${matchPct}% MATCH`;

    const data = personas[currentPersona];
    const extra = connected.slice(0, 2).map((b) => `${b.dataset.source} Graph Synced`);
    document.getElementById('extracted-signals').innerHTML = [...extra, ...data.baseSignals]
      .map((t) => `<span class="signal-tag">${t}</span>`)
      .join('');

    document.getElementById('res-title').textContent = data.resTitle;
    document.getElementById('res-desc').textContent = data.resDesc;
    document.getElementById('deage-title').textContent = data.deageTitle;
    document.getElementById('deage-desc').textContent = data.deageDesc;
    document.getElementById('salon-title').textContent = data.salonTitle;
    document.getElementById('salon-desc').textContent = data.salonDesc;
  }

  sourceBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const activeCount = document.querySelectorAll('#source-grid .source-toggle.is-connected').length;
      if (btn.classList.contains('is-connected') && activeCount <= 1) return;
      btn.classList.toggle('is-connected');
      renderDossier();
    });
  });

  personaBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      currentPersona = btn.dataset.persona || 'vinyl';
      personaBtns.forEach((b) => b.classList.toggle('is-selected', b === btn));
      renderDossier();
    });
  });

  synthBtn?.addEventListener('click', renderDossier);

  // Private Commission Form
  const form = document.getElementById('commission-form');
  const confirmBox = document.getElementById('commission-confirmation');
  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    const tier = document.getElementById('comm-tier').value;
    const modality = document.getElementById('comm-modality').value;
    const metadata = document.getElementById('comm-metadata').value;
    const city = document.getElementById('comm-city').value.trim();
    const name = document.getElementById('comm-name').value.trim();
    const refId = `SOV-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`;

    document.getElementById('confirm-heading').textContent = `Sovereign Dossier Registered · ${refId}`;
    document.getElementById(
      'confirm-body'
    ).textContent = `Thank you, ${name}. Our Private Sanctuary Optical Architect for ${city} has been briefed on your ${tier} featuring ${modality} (${metadata}). Expect an encrypted dispatch within 4 hours.`;
    confirmBox?.classList.add('is-visible');
  });
}

/* Boot Everything Cleanly */
initUI();
initPhotonBackdrop();
initBoundaryField();
initHero3D();
initPantheon3D();
initChrono3D();
initSanctuary3D();
