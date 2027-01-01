import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

const ORBIT_NODES = [
  { id: 'chat', label: 'AI Assistant', path: '/chat', color: 0x38bdf8, radius: 2.35, speed: 0.22, phase: 0.0, yAmp: 0.32 },
  { id: 'study', label: 'Study Studio', path: '/study', color: 0x818cf8, radius: 2.65, speed: -0.18, phase: 1.1, yAmp: 0.42 },
  { id: 'mood', label: 'Auralis Awareness', path: '/mood', color: 0x34d399, radius: 2.45, speed: 0.16, phase: 2.2, yAmp: 0.36 },
  { id: 'focus', label: 'Focus Space', path: '/focus', color: 0xfbbf24, radius: 2.8, speed: -0.15, phase: 3.3, yAmp: 0.28 },
  { id: 'journal', label: 'Inner Space', path: '/journal', color: 0xf472b6, radius: 2.25, speed: 0.20, phase: 4.4, yAmp: 0.38 },
  { id: 'models', label: 'AI Control', path: '/ai-models', color: 0x22d3ee, radius: 2.95, speed: 0.13, phase: 5.5, yAmp: 0.25 },
];

const STATE_RIMS = {
  idle: [0.22, 0.74, 0.97],
  processing: [0.13, 0.83, 0.93],
  active_study: [0.51, 0.55, 0.97],
  ai_response: [0.20, 0.83, 0.60],
  focus_session: [0.20, 0.83, 0.60],
  error: [0.96, 0.25, 0.37],
};

/**
 * Full-Viewport Interactive Three.js 3D Neural Constellation.
 * Central GLSL organic core + 6 raycasted clickable 3D orbital module satellites + synaptic filaments.
 */
const NeuralUniverse3D = ({ coreState = 'idle', onNavigate }) => {
  const mountRef = useRef(null);
  const [hoveredNode, setHoveredNode] = useState(null); // { label, x, y, path }

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || 560;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 100);
    camera.position.set(0, 0.4, 6.2);

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(width, height);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // 1. Central GLSL Organic Core
    const rim = STATE_RIMS[coreState] || STATE_RIMS.idle;
    const uniforms = {
      uTime: { value: 0 },
      uAmp: { value: coreState === 'processing' ? 0.13 : 0.055 },
      uColor: { value: new THREE.Color(...rim) },
    };

    const coreGeo = new THREE.IcosahedronGeometry(0.92, 5);
    const coreMat = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      vertexShader: `
        uniform float uTime;
        uniform float uAmp;
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          float n = sin(position.x * 3.2 + uTime * 1.5) *
                    cos(position.y * 3.4 + uTime * 1.2) *
                    sin(position.z * 3.1 + uTime * 1.4) * uAmp;
          vec3 p = position + normal * n;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vViewPos = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          vec3 n = normalize(vNormal);
          vec3 v = normalize(vViewPos);
          float fresnel = pow(1.0 - max(dot(n, v), 0.0), 2.0);
          float alpha = clamp(0.18 + fresnel * 0.82, 0.0, 0.95);
          gl_FragColor = vec4(uColor * (0.75 + fresnel * 0.9), alpha);
        }
      `,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    scene.add(coreMesh);

    // 2. Ambient Deep-Space Particle Field
    const starCount = 320;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      starPos[i * 3] = (Math.random() - 0.5) * 14;
      starPos[i * 3 + 1] = (Math.random() - 0.5) * 9;
      starPos[i * 3 + 2] = (Math.random() - 0.5) * 8 - 1;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({ color: 0x94a3b8, size: 0.03, transparent: true, opacity: 0.55 });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    // 3. Interactive Orbital Satellite Nodes + Synaptic Beams
    const satelliteMeshes = [];
    const beamLines = [];
    const ringGeos = [];
    const ringMats = [];

    ORBIT_NODES.forEach((cfg) => {
      // Subtle orbital path ring
      const rGeo = new THREE.TorusGeometry(cfg.radius, 0.004, 6, 96);
      const rMat = new THREE.MeshBasicMaterial({ color: cfg.color, transparent: true, opacity: 0.16 });
      const rMesh = new THREE.Mesh(rGeo, rMat);
      rMesh.rotation.x = Math.PI / 2 + (cfg.phase % 0.4) - 0.2;
      scene.add(rMesh);
      ringGeos.push(rGeo);
      ringMats.push(rMat);

      // Satellite sphere
      const sGeo = new THREE.SphereGeometry(0.14, 24, 24);
      const sMat = new THREE.MeshBasicMaterial({ color: cfg.color });
      const sMesh = new THREE.Mesh(sGeo, sMat);
      sMesh.userData = cfg;
      scene.add(sMesh);
      satelliteMeshes.push(sMesh);

      // Halo around satellite
      const hGeo = new THREE.SphereGeometry(0.22, 16, 16);
      const hMat = new THREE.MeshBasicMaterial({ color: cfg.color, transparent: true, opacity: 0.22 });
      const hMesh = new THREE.Mesh(hGeo, hMat);
      sMesh.add(hMesh);

      // Synaptic connection beam from (0,0,0) to satellite
      const bGeo = new THREE.BufferGeometry();
      bGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      const bMat = new THREE.LineBasicMaterial({ color: cfg.color, transparent: true, opacity: 0.28 });
      const bLine = new THREE.Line(bGeo, bMat);
      scene.add(bLine);
      beamLines.push(bLine);
    });

    // Raycaster & Camera Parallax
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2(-99, -99);
    let camTargetX = 0;
    let camTargetY = 0.4;
    let activeHoverMesh = null;

    const onPointerMove = (e) => {
      const rect = container.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
      const ny = -((e.clientY - rect.top) / Math.max(rect.height, 1)) * 2 + 1;
      pointer.set(nx, ny);
      camTargetX = nx * 0.55;
      camTargetY = 0.4 + ny * 0.35;

      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(satelliteMeshes, false);
      if (hits.length > 0) {
        activeHoverMesh = hits[0].object;
        container.style.cursor = 'pointer';
        const v = activeHoverMesh.position.clone().project(camera);
        setHoveredNode({
          label: activeHoverMesh.userData.label,
          path: activeHoverMesh.userData.path,
          x: ((v.x + 1) / 2) * rect.width,
          y: ((-v.y + 1) / 2) * rect.height,
        });
      } else {
        activeHoverMesh = null;
        container.style.cursor = 'grab';
        setHoveredNode(null);
      }
    };

    const onClick = () => {
      if (activeHoverMesh?.userData?.path && onNavigate) {
        onNavigate(activeHoverMesh.userData.path);
      }
    };

    container.addEventListener('pointermove', onPointerMove);
    container.addEventListener('click', onClick);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || 560;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    const clock = new THREE.Clock();
    let rafId = 0;

    const animate = () => {
      const t = prefersReducedMotion ? 0 : clock.getElapsedTime();
      uniforms.uTime.value = t;

      // Smooth camera parallax
      camera.position.x += (camTargetX - camera.position.x) * 0.04;
      camera.position.y += (camTargetY - camera.position.y) * 0.04;
      camera.lookAt(0, 0, 0);

      stars.rotation.y = t * 0.02;

      satelliteMeshes.forEach((mesh, idx) => {
        const cfg = mesh.userData;
        const angle = cfg.phase + t * cfg.speed;
        const x = Math.cos(angle) * cfg.radius;
        const z = Math.sin(angle) * (cfg.radius * 0.65);
        const y = Math.sin(angle * 1.3) * cfg.yAmp;
        mesh.position.set(x, y, z);

        const isHover = mesh === activeHoverMesh;
        const targetScale = isHover ? 1.45 : 1.0;
        mesh.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), 0.15);

        const posAttr = beamLines[idx].geometry.getAttribute('position');
        posAttr.setXYZ(0, 0, 0, 0);
        posAttr.setXYZ(1, x, y, z);
        posAttr.needsUpdate = true;
      });

      renderer.render(scene, camera);
      if (!prefersReducedMotion) {
        rafId = requestAnimationFrame(animate);
      }
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('click', onClick);
      window.removeEventListener('resize', onResize);
      coreGeo.dispose();
      coreMat.dispose();
      starGeo.dispose();
      starMat.dispose();
      ringGeos.forEach((g) => g.dispose());
      ringMats.forEach((m) => m.dispose());
      satelliteMeshes.forEach((m) => m.geometry.dispose());
      beamLines.forEach((l) => l.geometry.dispose());
      renderer.dispose();
    };
  }, [coreState, onNavigate]);

  return (
    <div className="relative w-full h-full">
      <div ref={mountRef} className="w-full h-full" />
      {hoveredNode && (
        <div
          style={{ left: hoveredNode.x, top: hoveredNode.y - 38 }}
          className="absolute -translate-x-1/2 pointer-events-none px-3 py-1 rounded-full bg-slate-950/90 border border-sky-400/50 text-xs font-semibold text-white shadow-xl whitespace-nowrap z-20"
        >
          Click to open {hoveredNode.label} →
        </div>
      )}
    </div>
  );
};

export default NeuralUniverse3D;
