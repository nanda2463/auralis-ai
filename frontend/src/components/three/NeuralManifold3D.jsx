import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

const STATE_PALETTES = {
  idle: {
    cyan: [0.14, 0.85, 0.98],
    violet: [0.58, 0.32, 0.98],
    coreSpeed: 0.85,
    spinSpeed: 0.42,
    pulseAmp: 0.035,
    emissiveInt: 1.2,
  },
  thinking: {
    cyan: [0.22, 0.92, 1.0],
    violet: [0.68, 0.36, 1.0],
    coreSpeed: 1.6,
    spinSpeed: 0.85,
    pulseAmp: 0.055,
    emissiveInt: 1.55,
  },
  processing: {
    cyan: [0.22, 0.92, 1.0],
    violet: [0.68, 0.36, 1.0],
    coreSpeed: 1.6,
    spinSpeed: 0.85,
    pulseAmp: 0.055,
    emissiveInt: 1.55,
  },
  active_study: {
    cyan: [0.18, 0.88, 1.0],
    violet: [0.54, 0.38, 0.98],
    coreSpeed: 1.1,
    spinSpeed: 0.56,
    pulseAmp: 0.04,
    emissiveInt: 1.35,
  },
  generating: {
    cyan: [0.30, 0.96, 1.0],
    violet: [0.72, 0.42, 1.0],
    coreSpeed: 1.95,
    spinSpeed: 1.05,
    pulseAmp: 0.065,
    emissiveInt: 1.75,
  },
  ai_response: {
    cyan: [0.30, 0.96, 1.0],
    violet: [0.72, 0.42, 1.0],
    coreSpeed: 1.7,
    spinSpeed: 0.65,
    pulseAmp: 0.05,
    emissiveInt: 1.65,
  },
  focus_session: {
    cyan: [0.12, 0.78, 0.94],
    violet: [0.46, 0.34, 0.90],
    coreSpeed: 0.45,
    spinSpeed: 0.16,
    pulseAmp: 0.018,
    emissiveInt: 1.0,
  },
  error: {
    cyan: [0.55, 0.68, 0.88],
    violet: [0.85, 0.46, 0.42],
    coreSpeed: 0.7,
    spinSpeed: 0.2,
    pulseAmp: 0.02,
    emissiveInt: 1.05,
  },
};

const PLASMA_CORE_VERTEX = `
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vObjPos;
  void main() {
    vObjPos = position;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const PLASMA_CORE_FRAGMENT = `
  uniform float uTime;
  uniform float uIntensity;
  uniform vec3 uCyan;
  uniform vec3 uViolet;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vObjPos;

  void main() {
    vec3 normal = normalize(vNormal);
    vec3 viewDir = normalize(vViewPos);
    float ndotv = clamp(dot(normal, viewDir), 0.0, 1.0);
    float fresnel = pow(1.0 - ndotv, 2.2);

    vec3 p = normalize(vObjPos) * 2.5;
    float swirl1 = sin(p.x * 2.4 + uTime * 1.4) * cos(p.y * 2.2 - uTime * 1.1) + sin(p.z * 2.6 + uTime * 0.9);
    float swirl2 = cos(p.y * 3.5 - uTime * 1.6) * sin(p.z * 3.1 + uTime * 1.2);
    float blend = smoothstep(-0.7, 0.85, swirl1 * 0.6 + swirl2 * 0.4);

    vec3 plasma = mix(uCyan, uViolet, blend * 0.72 + fresnel * 0.35);
    float alpha = clamp(0.16 + fresnel * 0.72 + blend * 0.14, 0.0, 0.9);
    gl_FragColor = vec4(plasma * uIntensity, alpha);
  }
`;

const PARTICLE_VERTEX = `
  uniform float uTime;
  uniform float uPixelRatio;
  attribute float aScale;
  attribute float aPhase;
  varying float vAlpha;
  void main() {
    vec3 pos = position;
    pos += normalize(position) * (sin(uTime * 1.1 + aPhase) * 0.045);
    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_PointSize = aScale * uPixelRatio * (120.0 / max(-mvPos.z, 1.0));
    vAlpha = 0.35 + 0.55 * (0.5 + 0.5 * sin(uTime * 1.8 + aPhase));
    gl_Position = projectionMatrix * mvPos;
  }
`;

const PARTICLE_FRAGMENT = `
  uniform vec3 uColor;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float glow = pow(1.0 - d * 2.0, 2.2);
    gl_FragColor = vec4(uColor, glow * vAlpha);
  }
`;

function createGlowTexture(stops) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([offset, color]) => grad.addColorStop(offset, color));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createAuralisCoreEmblem() {
  const group = new THREE.Group();

  // Extruded A-aperture matching AuralisLogo
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.36);
  shape.lineTo(-0.28, -0.26);
  shape.lineTo(-0.13, -0.26);
  shape.lineTo(0, 0.03);
  shape.lineTo(0.13, -0.26);
  shape.lineTo(0.28, -0.26);
  shape.closePath();

  const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.07,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.016,
    bevelSegments: 3,
  });
  extrudeGeo.center();

  const emblemMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0x38bdf8,
    emissiveIntensity: 2.1,
    metalness: 0.4,
    roughness: 0.1,
  });
  const emblemMesh = new THREE.Mesh(extrudeGeo, emblemMat);

  // Glowing focal node inside the A-aperture
  const nodeGeo = new THREE.SphereGeometry(0.068, 24, 24);
  const nodeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0x22d3ee,
    emissiveIntensity: 2.8,
    roughness: 0.08,
  });
  const nodeMesh = new THREE.Mesh(nodeGeo, nodeMat);
  nodeMesh.position.set(0, -0.145, 0.02);

  // Signature Auralis orbital horizon arcs framing the A-aperture
  const arcGeo1 = new THREE.TorusGeometry(0.45, 0.026, 16, 48, Math.PI * 1.15);
  const arcMat1 = new THREE.MeshStandardMaterial({
    color: 0xbae6fd,
    emissive: 0x22d3ee,
    emissiveIntensity: 2.0,
    roughness: 0.12,
  });
  const arc1 = new THREE.Mesh(arcGeo1, arcMat1);
  arc1.rotation.z = 0.55;

  const arcGeo2 = new THREE.TorusGeometry(0.45, 0.018, 16, 48, Math.PI * 0.95);
  const arcMat2 = new THREE.MeshStandardMaterial({
    color: 0xddd6fe,
    emissive: 0xa855f7,
    emissiveIntensity: 1.7,
    roughness: 0.15,
  });
  const arc2 = new THREE.Mesh(arcGeo2, arcMat2);
  arc2.rotation.z = 0.55 + Math.PI;

  // Volumetric core glow behind the logo
  const coreGlowTex = createGlowTexture([
    [0, 'rgba(255, 255, 255, 0.95)'],
    [0.2, 'rgba(56, 189, 248, 0.8)'],
    [0.5, 'rgba(168, 85, 247, 0.42)'],
    [1, 'rgba(15, 23, 42, 0)'],
  ]);
  const coreGlowMat = new THREE.SpriteMaterial({
    map: coreGlowTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const coreGlowSprite = new THREE.Sprite(coreGlowMat);
  coreGlowSprite.scale.set(1.45, 1.45, 1);

  group.add(coreGlowSprite, arc1, arc2, emblemMesh, nodeMesh);
  return {
    group,
    extrudeGeo,
    emblemMat,
    nodeGeo,
    nodeMat,
    extraGeos: [arcGeo1, arcGeo2],
    extraMats: [arcMat1, arcMat2, coreGlowMat],
    extraTex: [coreGlowTex],
  };
}

function createAperturePort(cyanMat, violetMat, chromeMat) {
  const port = new THREE.Group();

  const outerBezelGeo = new THREE.TorusGeometry(0.44, 0.055, 22, 64);
  const outerBezel = new THREE.Mesh(outerBezelGeo, chromeMat);

  const midBezelGeo = new THREE.TorusGeometry(0.35, 0.032, 18, 56);
  const midBezel = new THREE.Mesh(midBezelGeo, chromeMat);
  midBezel.position.z = 0.02;

  const innerRingGeo = new THREE.TorusGeometry(0.28, 0.026, 16, 48);
  const innerRing = new THREE.Mesh(innerRingGeo, cyanMat);
  innerRing.position.z = 0.04;

  const deepGlowGeo = new THREE.TorusGeometry(0.19, 0.022, 16, 48);
  const deepGlow = new THREE.Mesh(deepGlowGeo, violetMat);
  deepGlow.position.z = -0.015;

  port.add(outerBezel, midBezel, innerRing, deepGlow);
  return {
    port,
    geometries: [outerBezelGeo, midBezelGeo, innerRingGeo, deepGlowGeo],
  };
}

function createSculptedArmorShell(chromeMat, glassPlateMat, cyanMat, violetMat) {
  const shell = new THREE.Group();
  const geometries = [];

  // 4 curved spherical armor/glass plates wrapping the sphere
  const plateConfigs = [
    { phiStart: 0.25, phiLen: 1.05, thetaStart: 0.55, thetaLen: 0.85 },
    { phiStart: 1.85, phiLen: 1.05, thetaStart: 1.65, thetaLen: 0.85 },
    { phiStart: 3.4, phiLen: 1.05, thetaStart: 0.65, thetaLen: 0.85 },
    { phiStart: 4.95, phiLen: 1.05, thetaStart: 1.55, thetaLen: 0.85 },
  ];

  plateConfigs.forEach((p, idx) => {
    const geo = new THREE.SphereGeometry(
      1.09,
      28,
      20,
      p.phiStart,
      p.phiLen,
      p.thetaStart,
      p.thetaLen
    );
    geometries.push(geo);
    const mesh = new THREE.Mesh(geo, idx % 2 === 0 ? chromeMat : glassPlateMat);
    shell.add(mesh);
  });

  // Structural containment meridian bands
  const band1Geo = new THREE.TorusGeometry(1.07, 0.024, 16, 96);
  const band1 = new THREE.Mesh(band1Geo, chromeMat);
  band1.rotation.set(Math.PI / 3, Math.PI / 6, 0);

  const band2Geo = new THREE.TorusGeometry(1.075, 0.018, 16, 96);
  const band2 = new THREE.Mesh(band2Geo, chromeMat);
  band2.rotation.set(-Math.PI / 3.2, -Math.PI / 5, Math.PI / 4);

  const innerHaloRingGeo = new THREE.TorusGeometry(0.76, 0.026, 18, 84);
  const innerHaloRing = new THREE.Mesh(innerHaloRingGeo, cyanMat);
  innerHaloRing.rotation.set(Math.PI / 4, Math.PI / 5, 0);

  const innerVioletRingGeo = new THREE.TorusGeometry(0.72, 0.022, 18, 84);
  const innerVioletRing = new THREE.Mesh(innerVioletRingGeo, violetMat);
  innerVioletRing.rotation.set(-Math.PI / 4, Math.PI / 3, 0);

  geometries.push(band1Geo, band2Geo, innerHaloRingGeo, innerVioletRingGeo);
  shell.add(band1, band2, innerHaloRing, innerVioletRing);

  // Two angled circular aperture ports (matching the reference orb's sculpted ports)
  const portA = createAperturePort(cyanMat, violetMat, chromeMat);
  portA.port.position.set(0.68, 0.44, 0.62);
  portA.port.lookAt(1.6, 1.0, 1.4);

  const portB = createAperturePort(cyanMat, violetMat, chromeMat);
  portB.port.position.set(-0.68, -0.44, -0.62);
  portB.port.lookAt(-1.6, -1.0, -1.4);

  geometries.push(...portA.geometries, ...portB.geometries);
  shell.add(portA.port, portB.port);

  return { shell, geometries };
}

function createStarlightParticles() {
  const count = 130;
  const positions = new Float32Array(count * 3);
  const scales = new Float32Array(count);
  const phases = new Float32Array(count);

  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = golden * i;
    const rad = i < 65 ? 0.52 + (i % 6) * 0.08 : 1.24 + (i % 7) * 0.11;
    positions[i * 3] = Math.cos(theta) * r * rad;
    positions[i * 3 + 1] = y * rad;
    positions[i * 3 + 2] = Math.sin(theta) * r * rad;
    scales[i] = i < 45 ? 0.16 + (i % 3) * 0.07 : 0.22 + (i % 4) * 0.09;
    phases[i] = i * 0.71;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

  const uniforms = {
    uTime: { value: 0 },
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    uColor: { value: new THREE.Color(0xbae6fd) },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: PARTICLE_VERTEX,
    fragmentShader: PARTICLE_FRAGMENT,
  });

  return { points: new THREE.Points(geometry, material), geometry, material, uniforms };
}

/**
 * Interactive, Drag-Movable Sculpted Glass & Plasma AI Containment Core
 * featuring the 3D Auralis AI Emblem at its center.
 */
const NeuralManifold3D = ({
  coreState = 'idle',
  active = false,
  audioAmplitude = 0,
  className = '',
}) => {
  const containerRef = useRef(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  const resolvedState = active && coreState === 'idle' ? 'active_study' : coreState;
  const targetCfgRef = useRef(STATE_PALETTES[resolvedState] || STATE_PALETTES.idle);
  const audioAmpRef = useRef(0);

  useEffect(() => {
    targetCfgRef.current = STATE_PALETTES[resolvedState] || STATE_PALETTES.idle;
  }, [resolvedState]);

  useEffect(() => {
    audioAmpRef.current = Math.max(0, Math.min(1, Number(audioAmplitude) || 0));
  }, [audioAmplitude]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const initW = container.clientWidth || 300;
    const initH = container.clientHeight || 260;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(initW, initH, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.replaceChildren(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, initW / initH, 0.1, 50);
    camera.position.z = 4.35;

    // Procedural Space-Studio Environment Map for crisp chrome & glass reflections
    const envWidth = 16;
    const envHeight = 8;
    const envData = new Uint8Array(envWidth * envHeight * 4);
    for (let y = 0; y < envHeight; y++) {
      const v = y / (envHeight - 1);
      for (let x = 0; x < envWidth; x++) {
        const u = x / (envWidth - 1);
        const idx = (y * envWidth + x) * 4;
        const highlight = Math.pow(Math.max(0, Math.sin(u * Math.PI * 2 + 0.8) * Math.sin(v * Math.PI)), 3);
        const cyanBand = Math.exp(-Math.pow((v - 0.65) * 4.5, 2));
        const violetBand = Math.exp(-Math.pow((v - 0.3) * 4.5, 2));
        envData[idx] = Math.min(255, Math.round(18 + highlight * 225 + violetBand * 120));
        envData[idx + 1] = Math.min(255, Math.round(28 + highlight * 235 + cyanBand * 175));
        envData[idx + 2] = Math.min(255, Math.round(58 + highlight * 255 + cyanBand * 220 + violetBand * 190));
        envData[idx + 3] = 255;
      }
    }
    const envTex = new THREE.DataTexture(envData, envWidth, envHeight, THREE.RGBAFormat);
    envTex.mapping = THREE.EquirectangularReflectionMapping;
    envTex.colorSpace = THREE.SRGBColorSpace;
    envTex.needsUpdate = true;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromEquirectangular(envTex);
    scene.environment = envRT.texture;
    pmrem.dispose();

    // Studio & Holographic Lighting
    const ambient = new THREE.AmbientLight(0xdbeafe, 0.75);
    const keyLight = new THREE.DirectionalLight(0xe0f2fe, 2.4);
    keyLight.position.set(-3, 4, 4);
    const cyanLight = new THREE.PointLight(0x22d3ee, 4.5, 10);
    cyanLight.position.set(-2.2, 1.5, 2.4);
    const violetLight = new THREE.PointLight(0xa855f7, 4.2, 10);
    violetLight.position.set(2.4, -1.6, 2.2);
    scene.add(ambient, keyLight, cyanLight, violetLight);

    const cfg = targetCfgRef.current;
    const rootGroup = new THREE.Group();
    const shellGroup = new THREE.Group();
    rootGroup.add(shellGroup);
    scene.add(rootGroup);

    // Materials for sculpted glass & chrome containment shell
    const chromeMat = new THREE.MeshPhysicalMaterial({
      color: 0xe2e8f0,
      metalness: 0.88,
      roughness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.85,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });

    const glassPlateMat = new THREE.MeshPhysicalMaterial({
      color: 0xbae6fd,
      metalness: 0.32,
      roughness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.75,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const glassSphereGeo = new THREE.SphereGeometry(1.03, 56, 56);
    const glassSphereMat = new THREE.MeshPhysicalMaterial({
      color: 0xcffafe,
      metalness: 0.12,
      roughness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      envMapIntensity: 1.6,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    });
    const glassSphere = new THREE.Mesh(glassSphereGeo, glassSphereMat);

    // Outer volumetric space aura behind the orb
    const outerAuraTex = createGlowTexture([
      [0, 'rgba(34, 211, 238, 0.42)'],
      [0.35, 'rgba(139, 92, 246, 0.25)'],
      [0.7, 'rgba(37, 99, 235, 0.08)'],
      [1, 'rgba(2, 6, 23, 0)'],
    ]);
    const outerAuraMat = new THREE.SpriteMaterial({
      map: outerAuraTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const outerAuraSprite = new THREE.Sprite(outerAuraMat);
    outerAuraSprite.scale.set(3.45, 3.45, 1);
    outerAuraSprite.position.z = -0.6;
    scene.add(outerAuraSprite);

    const cyanMat = new THREE.MeshStandardMaterial({
      color: 0x67e8f9,
      emissive: 0x22d3ee,
      emissiveIntensity: cfg.emissiveInt,
      roughness: 0.15,
    });

    const violetMat = new THREE.MeshStandardMaterial({
      color: 0xd8b4fe,
      emissive: 0xa855f7,
      emissiveIntensity: cfg.emissiveInt,
      roughness: 0.15,
    });

    // Inner plasma containment sphere
    const plasmaUniforms = {
      uTime: { value: 0 },
      uIntensity: { value: cfg.emissiveInt },
      uCyan: { value: new THREE.Color(...cfg.cyan) },
      uViolet: { value: new THREE.Color(...cfg.violet) },
    };
    const plasmaGeo = new THREE.SphereGeometry(0.68, 48, 48);
    const plasmaMat = new THREE.ShaderMaterial({
      uniforms: plasmaUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: PLASMA_CORE_VERTEX,
      fragmentShader: PLASMA_CORE_FRAGMENT,
    });
    const plasmaMesh = new THREE.Mesh(plasmaGeo, plasmaMat);

    // Central 3D Auralis Emblem
    const emblem = createAuralisCoreEmblem();

    // Sculpted outer glass & chrome containment shell
    const sculpted = createSculptedArmorShell(chromeMat, glassPlateMat, cyanMat, violetMat);
    shellGroup.add(glassSphere, sculpted.shell);

    // Starlight particles
    const particles = createStarlightParticles();

    rootGroup.add(plasmaMesh, emblem.group, particles.points);

    // Interactive drag-to-rotate + inertial damping + hover tilt
    let isDragging = false;
    let prevX = 0;
    let prevY = 0;
    let velX = 0;
    let velY = 0;
    let userRotX = 0.12;
    let userRotY = -0.25;
    let hoverTiltX = 0;
    let hoverTiltY = 0;

    const onPointerDown = (e) => {
      isDragging = true;
      prevX = e.clientX;
      prevY = e.clientY;
      velX = 0;
      velY = 0;
      container.setPointerCapture?.(e.pointerId);
    };

    const onPointerMove = (e) => {
      if (isDragging) {
        const dx = e.clientX - prevX;
        const dy = e.clientY - prevY;
        prevX = e.clientX;
        prevY = e.clientY;
        velY = dx * 0.008;
        velX = dy * 0.008;
        userRotY += velY;
        userRotX += velX;
      } else {
        const rect = container.getBoundingClientRect();
        const nx = ((e.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
        const ny = ((e.clientY - rect.top) / Math.max(rect.height, 1)) * 2 - 1;
        hoverTiltY = nx * 0.22;
        hoverTiltX = ny * 0.16;
      }
    };

    const onPointerUp = (e) => {
      isDragging = false;
      container.releasePointerCapture?.(e.pointerId);
    };

    const onPointerLeave = () => {
      hoverTiltX = 0;
      hoverTiltY = 0;
    };

    container.addEventListener('pointerdown', onPointerDown);
    container.addEventListener('pointermove', onPointerMove, { passive: true });
    container.addEventListener('pointerup', onPointerUp);
    container.addEventListener('pointercancel', onPointerUp);
    container.addEventListener('pointerleave', onPointerLeave, { passive: true });

    const updateSize = () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (!w || !h) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };

    const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateSize) : null;
    resizeObserver?.observe(container);
    window.addEventListener('resize', updateSize);

    let isVisible = true;
    const intersectionObserver =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(([entry]) => {
            isVisible = entry?.isIntersecting ?? true;
          })
        : null;
    intersectionObserver?.observe(container);

    let contextLost = false;
    const onContextLost = (e) => {
      e.preventDefault();
      contextLost = true;
    };
    const onContextRestored = () => {
      contextLost = false;
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const motionQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    let reduceMotion = Boolean(motionQuery?.matches);
    const onMotionChange = (e) => {
      reduceMotion = e.matches;
    };
    motionQuery?.addEventListener?.('change', onMotionChange);

    const tCyan = new THREE.Color();
    const tViolet = new THREE.Color();
    let rafId = 0;
    let elapsed = 0;
    let smoothAudio = 0;
    const clock = new THREE.Clock();

    const renderFrame = () => {
      rafId = requestAnimationFrame(renderFrame);
      if (document.hidden || !isVisible || contextLost) {
        clock.getDelta();
        return;
      }

      const dt = Math.min(clock.getDelta(), 0.1);
      const activeCfg = targetCfgRef.current;
      const lerp = Math.min(1, dt * 4);
      const motionScale = reduceMotion ? 0.18 : 1;

      smoothAudio += (audioAmpRef.current - smoothAudio) * Math.min(1, dt * 10);
      elapsed += dt * motionScale;

      tCyan.setRGB(...activeCfg.cyan);
      tViolet.setRGB(...activeCfg.violet);

      plasmaUniforms.uTime.value = elapsed * activeCfg.coreSpeed;
      plasmaUniforms.uIntensity.value += (activeCfg.emissiveInt + smoothAudio * 0.45 - plasmaUniforms.uIntensity.value) * lerp;
      plasmaUniforms.uCyan.value.lerp(tCyan, lerp);
      plasmaUniforms.uViolet.value.lerp(tViolet, lerp);

      cyanMat.emissive.lerp(tCyan, lerp);
      cyanMat.emissiveIntensity = plasmaUniforms.uIntensity.value;
      violetMat.emissive.lerp(tViolet, lerp);
      violetMat.emissiveIntensity = plasmaUniforms.uIntensity.value;
      emblem.emblemMat.emissive.lerp(tCyan, lerp);
      emblem.emblemMat.emissiveIntensity = plasmaUniforms.uIntensity.value * 1.1;

      particles.uniforms.uTime.value = elapsed;

      if (!isDragging) {
        userRotX += velX;
        userRotY += velY;
        velX *= Math.pow(0.92, dt * 60);
        velY *= Math.pow(0.92, dt * 60);
        userRotY += activeCfg.spinSpeed * dt * motionScale;
      }

      const breath = 1 + Math.sin(elapsed * 1.6) * (activeCfg.pulseAmp + smoothAudio * 0.04);
      plasmaMesh.scale.setScalar(breath);
      rootGroup.position.y = Math.sin(elapsed * 1.15) * 0.065 * motionScale;
      rootGroup.position.x = Math.cos(elapsed * 0.7) * 0.025 * motionScale;
      particles.points.rotation.y += 0.22 * dt * motionScale;
      particles.points.rotation.x = Math.sin(elapsed * 0.4) * 0.12 * motionScale;

      const autoTiltX = Math.sin(elapsed * 0.55) * 0.18 * motionScale;
      const autoRollZ = Math.cos(elapsed * 0.42) * 0.12 * motionScale;
      shellGroup.rotation.x = userRotX + hoverTiltX + autoTiltX;
      shellGroup.rotation.y = userRotY + hoverTiltY;
      shellGroup.rotation.z = autoRollZ;

      // Keep the Auralis logo facing the viewer with a smooth floating sway
      emblem.group.rotation.y = Math.sin(elapsed * 0.95) * 0.32 + hoverTiltY * 0.5;
      emblem.group.rotation.x = Math.sin(elapsed * 0.7) * 0.1 + hoverTiltX * 0.5;
      emblem.group.rotation.z = Math.cos(elapsed * 0.6) * 0.06;

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      cancelAnimationFrame(rafId);
      container.removeEventListener('pointerdown', onPointerDown);
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerup', onPointerUp);
      container.removeEventListener('pointercancel', onPointerUp);
      container.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('resize', updateSize);
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      motionQuery?.removeEventListener?.('change', onMotionChange);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      chromeMat.dispose();
      glassPlateMat.dispose();
      glassSphereGeo.dispose();
      glassSphereMat.dispose();
      cyanMat.dispose();
      violetMat.dispose();
      plasmaGeo.dispose();
      plasmaMat.dispose();
      envRT.dispose();
      envTex.dispose();
      emblem.extrudeGeo.dispose();
      emblem.emblemMat.dispose();
      emblem.nodeGeo.dispose();
      emblem.nodeMat.dispose();
      emblem.extraGeos.forEach((g) => g.dispose());
      emblem.extraMats.forEach((m) => m.dispose());
      emblem.extraTex.forEach((t) => t.dispose());
      outerAuraMat.dispose();
      outerAuraTex.dispose();
      sculpted.geometries.forEach((g) => g.dispose());
      particles.geometry.dispose();
      particles.material.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglUnavailable) {
    return (
      <div className={`w-full h-full min-h-[220px] flex items-center justify-center ${className}`}>
        <div className="w-44 h-44 sm:w-52 sm:h-52 rounded-full flex items-center justify-center bg-[radial-gradient(circle_at_32%_28%,rgba(196,241,254,0.85),rgba(34,211,238,0.55)_35%,rgba(139,92,246,0.75)_72%,rgba(7,15,42,0.98)_100%)] shadow-[0_0_70px_rgba(34,211,238,0.4)] border-2 border-slate-200/30">
          <span className="text-3xl font-black text-white drop-shadow-[0_0_12px_rgba(34,211,238,0.9)]">A</span>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      title="Drag to rotate Auralis AI Core"
      className={`w-full h-full min-h-[220px] cursor-grab active:cursor-grabbing select-none ${className}`}
    />
  );
};

export default NeuralManifold3D;
