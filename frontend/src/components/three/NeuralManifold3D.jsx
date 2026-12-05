import { useEffect, useRef } from 'react';
import * as THREE from 'three';

const STATE_PALETTES = {
  idle: { primary: 0x38bdf8, secondary: 0xa855f7, accent: 0xf472b6, rim: [0.35, 0.78, 0.99], speed: 0.72, pulseAmp: 0.065, webOpacity: 0.46 },
  processing: { primary: 0x22d3ee, secondary: 0xd946ef, accent: 0x38bdf8, rim: [0.13, 0.85, 0.95], speed: 1.44, pulseAmp: 0.12, webOpacity: 0.65 },
  active_study: { primary: 0x818cf8, secondary: 0x38bdf8, accent: 0xc084fc, rim: [0.55, 0.58, 0.99], speed: 0.96, pulseAmp: 0.08, webOpacity: 0.52 },
  ai_response: { primary: 0x34d399, secondary: 0x38bdf8, accent: 0xa78bfa, rim: [0.20, 0.85, 0.65], speed: 1.08, pulseAmp: 0.095, webOpacity: 0.56 },
  focus_session: { primary: 0x34d399, secondary: 0x6366f1, accent: 0x22d3ee, rim: [0.22, 0.85, 0.68], speed: 0.54, pulseAmp: 0.05, webOpacity: 0.42 },
  error: { primary: 0xf43f5e, secondary: 0xf59e0b, accent: 0xfb7185, rim: [0.96, 0.25, 0.37], speed: 1.08, pulseAmp: 0.095, webOpacity: 0.58 },
};

const NODE_COUNT = 76;
const CONNECTION_THRESHOLD = 0.74;
const POINTER_DAMPING = 0.08;

const NUCLEUS_VERTEX_SHADER = `
  uniform float uTime;
  uniform float uAmp;
  varying vec3 vNormal;
  varying vec3 vViewPosition;
  void main() {
    float disp = sin(position.x * 3.8 + uTime * 2.2) *
                 cos(position.y * 3.8 + uTime * 1.8) *
                 sin(position.z * 3.8 + uTime * 1.5) * uAmp;
    vec3 newPos = position + normal * disp;
    vec4 mvPosition = modelViewMatrix * vec4(newPos, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewPosition = -mvPosition.xyz;
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const NUCLEUS_FRAGMENT_SHADER = `
  uniform vec3 uColor;
  varying vec3 vNormal;
  varying vec3 vViewPosition;
  void main() {
    vec3 normal = normalize(vNormal);
    vec3 viewDir = normalize(vViewPosition);
    float fresnel = pow(1.0 - max(dot(normal, viewDir), 0.0), 2.0);
    float alpha = clamp(0.14 + fresnel * 0.78, 0.0, 0.92);
    gl_FragColor = vec4(uColor * (0.85 + fresnel * 1.15), alpha);
  }
`;

function createNucleus(cfg) {
  const uniforms = {
    uTime: { value: 0 },
    uAmp: { value: cfg.pulseAmp },
    uColor: { value: new THREE.Color(...cfg.rim) },
  };
  const geometry = new THREE.IcosahedronGeometry(0.84, 4);
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    vertexShader: NUCLEUS_VERTEX_SHADER,
    fragmentShader: NUCLEUS_FRAGMENT_SHADER,
  });
  return { mesh: new THREE.Mesh(geometry, material), uniforms, geometry, material };
}

function createAuralisEmblem(accentColor) {
  const group = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.44);
  shape.lineTo(-0.36, -0.34);
  shape.lineTo(-0.14, -0.34);
  shape.lineTo(0, -0.02);
  shape.lineTo(0.14, -0.34);
  shape.lineTo(0.36, -0.34);
  shape.closePath();

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  geometry.center();

  const solidMat = new THREE.MeshBasicMaterial({
    color: accentColor,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
  });
  const wireMat = new THREE.MeshBasicMaterial({
    color: 0x67e8f9,
    wireframe: true,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
  });

  const solid = new THREE.Mesh(geometry, solidMat);
  const wire = new THREE.Mesh(geometry, wireMat);
  wire.scale.setScalar(1.08);
  group.add(solid, wire);

  return { group, geometry, solidMat, wireMat };
}

function createSynapticLattice(cfg) {
  const phi = Math.PI * (3 - Math.sqrt(5));
  const nodePositions = new Float32Array(NODE_COUNT * 3);

  for (let i = 0; i < NODE_COUNT; i++) {
    const y = 1 - (i / (NODE_COUNT - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const theta = phi * i;
    const rad = 1.24 + (i % 3) * 0.05;
    nodePositions[i * 3] = Math.cos(theta) * r * rad;
    nodePositions[i * 3 + 1] = y * rad;
    nodePositions[i * 3 + 2] = Math.sin(theta) * r * rad;
  }

  const thresholdSq = CONNECTION_THRESHOLD * CONNECTION_THRESHOLD;
  const linePositions = [];
  for (let i = 0; i < NODE_COUNT; i++) {
    const ix = nodePositions[i * 3];
    const iy = nodePositions[i * 3 + 1];
    const iz = nodePositions[i * 3 + 2];
    for (let j = i + 1; j < NODE_COUNT; j++) {
      const dx = ix - nodePositions[j * 3];
      const dy = iy - nodePositions[j * 3 + 1];
      const dz = iz - nodePositions[j * 3 + 2];
      if (dx * dx + dy * dy + dz * dz < thresholdSq) {
        linePositions.push(ix, iy, iz, nodePositions[j * 3], nodePositions[j * 3 + 1], nodePositions[j * 3 + 2]);
      }
    }
  }

  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
  const lineMat = new THREE.LineBasicMaterial({
    color: cfg.primary,
    transparent: true,
    opacity: cfg.webOpacity,
    blending: THREE.AdditiveBlending,
  });

  const nodeGeo = new THREE.BufferGeometry();
  nodeGeo.setAttribute('position', new THREE.BufferAttribute(nodePositions, 3));
  const nodeMat = new THREE.PointsMaterial({
    color: cfg.accent,
    size: 0.072,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
  });

  return {
    lines: new THREE.LineSegments(lineGeo, lineMat),
    points: new THREE.Points(nodeGeo, nodeMat),
    lineGeo,
    lineMat,
    nodeGeo,
    nodeMat,
  };
}

function createOrbitalRing({ radius, tube, color, opacity, rotX = 0, rotY = 0, rotZ = 0, segments = 100 }) {
  const geometry = new THREE.TorusGeometry(radius, tube, 12, segments);
  const material = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.rotation.set(rotX, rotY, rotZ);
  return { mesh, geometry, material };
}

/**
 * Signature Auralis 3D Holographic Neural Core (Three.js + Custom GLSL Organic Shader).
 * Mounts WebGL once and smoothly transitions palettes/motion across AI core states.
 */
const NeuralManifold3D = ({ coreState = 'idle', active = false, className = '' }) => {
  const containerRef = useRef(null);
  const resolvedState = active && coreState === 'idle' ? 'active_study' : coreState;
  const targetCfgRef = useRef(STATE_PALETTES[resolvedState] || STATE_PALETTES.idle);

  useEffect(() => {
    targetCfgRef.current = STATE_PALETTES[resolvedState] || STATE_PALETTES.idle;
  }, [resolvedState]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const initW = container.clientWidth || 300;
    const initH = container.clientHeight || 260;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, initW / initH, 0.1, 100);
    camera.position.z = 4.35;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(initW, initH, false);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.replaceChildren(renderer.domElement);

    const cfg = targetCfgRef.current;
    const rootGroup = new THREE.Group();
    const coreGroup = new THREE.Group();
    rootGroup.add(coreGroup);
    scene.add(rootGroup);

    const nucleus = createNucleus(cfg);
    const emblem = createAuralisEmblem(cfg.accent);
    const lattice = createSynapticLattice(cfg);
    coreGroup.add(nucleus.mesh, lattice.lines, lattice.points);
    rootGroup.add(emblem.group);

    const ringConfigs = [
      { radius: 1.56, tube: 0.013, color: cfg.primary, opacity: 0.62, rotX: Math.PI / 2.5 },
      { radius: 1.7, tube: 0.01, color: cfg.secondary, opacity: 0.48, rotX: -Math.PI / 3, rotY: Math.PI / 5 },
      { radius: 1.42, tube: 0.008, color: cfg.accent, opacity: 0.42, rotY: Math.PI / 2.4, rotZ: Math.PI / 6, segments: 90 },
    ];
    const rings = ringConfigs.map(createOrbitalRing);
    rings.forEach((r) => rootGroup.add(r.mesh));

    const satGeo = new THREE.SphereGeometry(0.055, 12, 12);
    const sat1Mat = new THREE.MeshBasicMaterial({ color: 0x67e8f9 });
    const sat2Mat = new THREE.MeshBasicMaterial({ color: 0xf0abfc });
    const sat1 = new THREE.Mesh(satGeo, sat1Mat);
    const sat2 = new THREE.Mesh(satGeo, sat2Mat);
    rings[0].mesh.add(sat1);
    rings[1].mesh.add(sat2);

    let targetTiltX = 0;
    let targetTiltY = 0;
    let currentTiltX = 0;
    let currentTiltY = 0;

    const onPointerMove = (e) => {
      const rect = container.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
      const ny = ((e.clientY - rect.top) / Math.max(rect.height, 1)) * 2 - 1;
      targetTiltY = nx * 0.35;
      targetTiltX = ny * 0.25;
    };
    const onPointerLeave = () => {
      targetTiltX = 0;
      targetTiltY = 0;
    };
    container.addEventListener('pointermove', onPointerMove, { passive: true });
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

    const targetPrimary = new THREE.Color();
    const targetSecondary = new THREE.Color();
    const targetAccent = new THREE.Color();
    const targetRim = new THREE.Color();

    let rafId = 0;
    let spinY = 0;
    let elapsed = 0;
    const clock = new THREE.Clock();

    const renderFrame = () => {
      rafId = requestAnimationFrame(renderFrame);
      if (document.hidden || !isVisible || contextLost) {
        clock.getDelta();
        return;
      }

      const dt = Math.min(clock.getDelta(), 0.1);
      elapsed += dt;
      const activeCfg = targetCfgRef.current;

      // Smoothly transition palette & shader uniforms without recreating WebGL
      targetPrimary.setHex(activeCfg.primary);
      targetSecondary.setHex(activeCfg.secondary);
      targetAccent.setHex(activeCfg.accent);
      targetRim.setRGB(...activeCfg.rim);

      const lerpFactor = Math.min(1, dt * 4);
      nucleus.uniforms.uTime.value = elapsed;
      nucleus.uniforms.uAmp.value += (activeCfg.pulseAmp - nucleus.uniforms.uAmp.value) * lerpFactor;
      nucleus.uniforms.uColor.value.lerp(targetRim, lerpFactor);

      lattice.lineMat.color.lerp(targetPrimary, lerpFactor);
      lattice.lineMat.opacity += (activeCfg.webOpacity - lattice.lineMat.opacity) * lerpFactor;
      lattice.nodeMat.color.lerp(targetAccent, lerpFactor);
      emblem.solidMat.color.lerp(targetAccent, lerpFactor);
      rings[0].material.color.lerp(targetPrimary, lerpFactor);
      rings[1].material.color.lerp(targetSecondary, lerpFactor);
      rings[2].material.color.lerp(targetAccent, lerpFactor);

      // Frame-rate independent continuous spin + damped pointer tilt
      spinY += activeCfg.speed * dt;
      const tiltDamp = 1 - Math.exp(-POINTER_DAMPING * 60 * dt);
      currentTiltX += (targetTiltX - currentTiltX) * tiltDamp;
      currentTiltY += (targetTiltY - currentTiltY) * tiltDamp;

      coreGroup.rotation.y = spinY + currentTiltY;
      coreGroup.rotation.x = currentTiltX + Math.sin(elapsed * 0.8) * 0.1;

      emblem.group.rotation.y = Math.sin(elapsed * 1.1) * 0.35;
      emblem.group.position.y = Math.sin(elapsed * 2.0) * 0.04;
      rootGroup.position.y = Math.sin(elapsed * 1.6) * 0.07;

      rings[0].mesh.rotation.z += activeCfg.speed * 1.5 * dt;
      rings[0].mesh.rotation.y += activeCfg.speed * 0.4 * dt;
      rings[1].mesh.rotation.z -= activeCfg.speed * 1.2 * dt;
      rings[2].mesh.rotation.x += activeCfg.speed * 1.1 * dt;

      sat1.position.set(Math.cos(elapsed * 2.4) * 1.56, Math.sin(elapsed * 2.4) * 1.56, 0);
      sat2.position.set(Math.cos(-elapsed * 1.9) * 1.7, Math.sin(-elapsed * 1.9) * 1.7, 0);

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      cancelAnimationFrame(rafId);
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('resize', updateSize);
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      nucleus.geometry.dispose();
      nucleus.material.dispose();
      emblem.geometry.dispose();
      emblem.solidMat.dispose();
      emblem.wireMat.dispose();
      lattice.lineGeo.dispose();
      lattice.lineMat.dispose();
      lattice.nodeGeo.dispose();
      lattice.nodeMat.dispose();
      rings.forEach((r) => {
        r.geometry.dispose();
        r.material.dispose();
      });
      satGeo.dispose();
      sat1Mat.dispose();
      sat2Mat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return <div ref={containerRef} className={`w-full h-full min-h-[220px] ${className}`} />;
};

export default NeuralManifold3D;
