import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

const STATE_CONFIGS = {
  idle: {
    deepColor: [0.02, 0.08, 0.26],      // Abyssal sapphire interior
    midColor: [0.07, 0.42, 0.92],       // Electric blue
    plasmaColor: [0.18, 0.86, 0.98],    // Rich cyan
    rimColor: [0.68, 0.94, 1.0],        // Ice blue specular/rim
    glowColor: [0.10, 0.62, 0.96],
    flowSpeed: 0.36,
    breathSpeed: 1.05,
    breathAmp: 0.016,
    intensity: 1.0,
    particleSpeed: 0.1,
  },
  thinking: {
    deepColor: [0.03, 0.11, 0.34],
    midColor: [0.10, 0.50, 0.98],
    plasmaColor: [0.26, 0.92, 1.0],
    rimColor: [0.78, 0.96, 1.0],
    glowColor: [0.16, 0.76, 1.0],
    flowSpeed: 0.85,
    breathSpeed: 1.85,
    breathAmp: 0.028,
    intensity: 1.25,
    particleSpeed: 0.24,
  },
  processing: {
    deepColor: [0.03, 0.11, 0.34],
    midColor: [0.10, 0.50, 0.98],
    plasmaColor: [0.26, 0.92, 1.0],
    rimColor: [0.78, 0.96, 1.0],
    glowColor: [0.16, 0.76, 1.0],
    flowSpeed: 0.85,
    breathSpeed: 1.85,
    breathAmp: 0.028,
    intensity: 1.25,
    particleSpeed: 0.24,
  },
  active_study: {
    deepColor: [0.02, 0.10, 0.30],
    midColor: [0.09, 0.46, 0.95],
    plasmaColor: [0.22, 0.88, 0.99],
    rimColor: [0.72, 0.95, 1.0],
    glowColor: [0.14, 0.70, 0.98],
    flowSpeed: 0.58,
    breathSpeed: 1.35,
    breathAmp: 0.022,
    intensity: 1.12,
    particleSpeed: 0.16,
  },
  generating: {
    deepColor: [0.03, 0.14, 0.38],
    midColor: [0.12, 0.56, 1.0],
    plasmaColor: [0.34, 0.96, 1.0],
    rimColor: [0.84, 0.98, 1.0],
    glowColor: [0.22, 0.84, 1.0],
    flowSpeed: 1.15,
    breathSpeed: 2.2,
    breathAmp: 0.032,
    intensity: 1.38,
    particleSpeed: 0.3,
  },
  ai_response: {
    deepColor: [0.03, 0.14, 0.38],
    midColor: [0.12, 0.56, 1.0],
    plasmaColor: [0.34, 0.96, 1.0],
    rimColor: [0.84, 0.98, 1.0],
    glowColor: [0.22, 0.84, 1.0],
    flowSpeed: 1.05,
    breathSpeed: 2.05,
    breathAmp: 0.03,
    intensity: 1.32,
    particleSpeed: 0.28,
  },
  focus_session: {
    deepColor: [0.02, 0.08, 0.24],
    midColor: [0.06, 0.38, 0.86],
    plasmaColor: [0.16, 0.80, 0.94],
    rimColor: [0.62, 0.90, 0.98],
    glowColor: [0.09, 0.56, 0.90],
    flowSpeed: 0.28,
    breathSpeed: 0.85,
    breathAmp: 0.014,
    intensity: 0.92,
    particleSpeed: 0.08,
  },
  error: {
    deepColor: [0.08, 0.08, 0.20],
    midColor: [0.26, 0.24, 0.48],
    plasmaColor: [0.76, 0.52, 0.42],
    rimColor: [0.68, 0.78, 0.92],
    glowColor: [0.46, 0.38, 0.48],
    flowSpeed: 0.42,
    breathSpeed: 1.0,
    breathAmp: 0.015,
    intensity: 0.95,
    particleSpeed: 0.09,
  },
};

// 3D Simplex-like gradient noise + domain-warped FBM for volumetric plasma currents
const PLASMA_SPHERE_VERTEX = `
  uniform float uTime;
  uniform float uBreathAmp;
  varying vec3 vObjPos;
  varying vec3 vNormal;
  varying vec3 vViewPos;

  void main() {
    float organic = sin(position.x * 2.1 + uTime * 1.1) *
                    cos(position.y * 2.3 - uTime * 0.9) *
                    sin(position.z * 2.0 + uTime * 0.8) * uBreathAmp * 0.55;
    vec3 displaced = position + normal * organic;
    vObjPos = displaced;
    vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const PLASMA_SPHERE_FRAGMENT = `
  uniform float uTime;
  uniform float uFlowSpeed;
  uniform float uIntensity;
  uniform vec3 uDeepColor;
  uniform vec3 uMidColor;
  uniform vec3 uPlasmaColor;
  uniform vec3 uRimColor;

  varying vec3 vObjPos;
  varying vec3 vNormal;
  varying vec3 vViewPos;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise3d(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
          mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
          mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
      f.z
    );
  }

  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise3d(p);
      p = p * 2.03 + vec3(13.1, 7.7, 5.3);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 normal = normalize(vNormal);
    vec3 viewDir = normalize(vViewPos);
    float ndotv = clamp(dot(normal, viewDir), 0.0, 1.0);

    // Refracted interior sampling coordinate for realistic spherical depth
    vec3 p = normalize(vObjPos) * 2.15 - viewDir * 0.38;
    float t = uTime * uFlowSpeed;

    vec3 q = vec3(
      fbm(p + vec3(0.0, t * 0.65, t * 0.35)),
      fbm(p + vec3(5.2, -t * 0.55, 1.3)),
      fbm(p + vec3(1.7, 9.2, t * 0.45))
    );
    float r = fbm(p + 2.4 * q + vec3(t * 0.28, -t * 0.22, t * 0.18));

    // Smooth filament ridges inside the deep sapphire volume
    float filament = pow(smoothstep(0.34, 0.84, r), 1.55);
    float hotCore = pow(smoothstep(0.58, 0.92, r), 2.2) * (0.45 + 0.55 * ndotv);

    // 3D volumetric shading: deep core -> electric blue -> cyan filaments -> ice-blue rim
    vec3 col = mix(uDeepColor, uMidColor, smoothstep(0.15, 0.72, r));
    col = mix(col, uPlasmaColor, filament * 0.92);
    col += uRimColor * hotCore * 0.55;

    // Subsurface edge scattering & Fresnel glass rim
    float fresnel = pow(1.0 - ndotv, 2.9);
    col += uRimColor * fresnel * 0.85;

    // Soft dual specular highlights for liquid-glass surface realism
    vec3 keyLight = normalize(vec3(-0.55, 0.78, 0.62));
    vec3 fillLight = normalize(vec3(0.62, -0.45, 0.58));
    float specKey = pow(max(dot(normal, normalize(keyLight + viewDir)), 0.0), 56.0) * 0.95;
    float specFill = pow(max(dot(normal, normalize(fillLight + viewDir)), 0.0), 22.0) * 0.22;

    col = col * uIntensity + vec3(0.90, 0.98, 1.0) * (specKey + specFill);

    // Solid-core volumetric opacity (deep center ~0.92, glowing glass edge ~0.98)
    float alpha = clamp(0.86 + fresnel * 0.12 + specKey * 0.1, 0.0, 0.99);
    gl_FragColor = vec4(col, alpha);
  }
`;

// Soft outer atmospheric bloom
const AURA_VERTEX_SHADER = `
  varying vec3 vNormal;
  varying vec3 vViewPos;
  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const AURA_FRAGMENT_SHADER = `
  uniform vec3 uGlowColor;
  uniform float uIntensity;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  void main() {
    vec3 normal = normalize(vNormal);
    vec3 viewDir = normalize(vViewPos);
    float rim = pow(clamp(0.60 - dot(normal, viewDir), 0.0, 1.0), 2.8);
    gl_FragColor = vec4(uGlowColor * uIntensity, rim * 0.45);
  }
`;

const PARTICLE_VERTEX_SHADER = `
  uniform float uTime;
  uniform float uPixelRatio;
  attribute float aScale;
  attribute float aPhase;
  varying float vAlpha;

  void main() {
    vec3 pos = position;
    pos += normalize(position) * (sin(uTime * 0.65 + aPhase) * 0.05);
    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_PointSize = aScale * uPixelRatio * (115.0 / max(-mvPos.z, 1.0));
    vAlpha = 0.28 + 0.42 * (0.5 + 0.5 * sin(uTime * 1.2 + aPhase));
    gl_Position = projectionMatrix * mvPos;
  }
`;

const PARTICLE_FRAGMENT_SHADER = `
  uniform vec3 uColor;
  varying float vAlpha;
  void main() {
    float dist = length(gl_PointCoord - vec2(0.5));
    if (dist > 0.5) discard;
    float soft = pow(1.0 - dist * 2.0, 2.2);
    gl_FragColor = vec4(uColor, soft * vAlpha);
  }
`;

const PARTICLE_COUNT = 64;
const POINTER_DAMPING = 0.065;

function createSubtleParticles(cfg) {
  const positions = new Float32Array(PARTICLE_COUNT * 3);
  const scales = new Float32Array(PARTICLE_COUNT);
  const phases = new Float32Array(PARTICLE_COUNT);

  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const y = 1 - (i / (PARTICLE_COUNT - 1)) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i;
    const radius = 1.28 + (i % 6) * 0.09;

    positions[i * 3] = Math.cos(theta) * r * radius;
    positions[i * 3 + 1] = y * radius;
    positions[i * 3 + 2] = Math.sin(theta) * r * radius;
    scales[i] = 0.2 + (i % 4) * 0.09;
    phases[i] = i * 0.87;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

  const uniforms = {
    uTime: { value: 0 },
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    uColor: { value: new THREE.Color(...cfg.rimColor) },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: PARTICLE_VERTEX_SHADER,
    fragmentShader: PARTICLE_FRAGMENT_SHADER,
  });

  return { points: new THREE.Points(geometry, material), geometry, material, uniforms };
}

/**
 * Volumetric Holographic Plasma Intelligence Core (Three.js + 3D FBM GLSL)
 * with graceful non-WebGL fallback and prefers-reduced-motion support.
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
  const targetCfgRef = useRef(STATE_CONFIGS[resolvedState] || STATE_CONFIGS.idle);
  const audioAmpRef = useRef(0);

  useEffect(() => {
    targetCfgRef.current = STATE_CONFIGS[resolvedState] || STATE_CONFIGS.idle;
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

    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(initW, initH, false);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.replaceChildren(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, initW / initH, 0.1, 50);
    camera.position.z = 4.25;

    const cfg = targetCfgRef.current;
    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // 1. Volumetric plasma + liquid-glass sphere
    const sphereUniforms = {
      uTime: { value: 0 },
      uFlowSpeed: { value: cfg.flowSpeed },
      uBreathAmp: { value: cfg.breathAmp },
      uIntensity: { value: cfg.intensity },
      uDeepColor: { value: new THREE.Color(...cfg.deepColor) },
      uMidColor: { value: new THREE.Color(...cfg.midColor) },
      uPlasmaColor: { value: new THREE.Color(...cfg.plasmaColor) },
      uRimColor: { value: new THREE.Color(...cfg.rimColor) },
    };
    const sphereGeo = new THREE.SphereGeometry(1.04, 64, 64);
    const sphereMat = new THREE.ShaderMaterial({
      uniforms: sphereUniforms,
      transparent: true,
      depthWrite: true,
      vertexShader: PLASMA_SPHERE_VERTEX,
      fragmentShader: PLASMA_SPHERE_FRAGMENT,
    });
    const sphereMesh = new THREE.Mesh(sphereGeo, sphereMat);

    // 2. Soft volumetric outer aura
    const auraUniforms = {
      uGlowColor: { value: new THREE.Color(...cfg.glowColor) },
      uIntensity: { value: cfg.intensity },
    };
    const auraGeo = new THREE.SphereGeometry(1.36, 40, 40);
    const auraMat = new THREE.ShaderMaterial({
      uniforms: auraUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      vertexShader: AURA_VERTEX_SHADER,
      fragmentShader: AURA_FRAGMENT_SHADER,
    });
    const auraMesh = new THREE.Mesh(auraGeo, auraMat);

    // 3. Subtle floating energy micro-particles
    const particles = createSubtleParticles(cfg);

    rootGroup.add(auraMesh, sphereMesh, particles.points);

    let targetTiltX = 0;
    let targetTiltY = 0;
    let currentTiltX = 0;
    let currentTiltY = 0;

    const onPointerMove = (e) => {
      const rect = container.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
      const ny = ((e.clientY - rect.top) / Math.max(rect.height, 1)) * 2 - 1;
      targetTiltY = nx * 0.2;
      targetTiltX = ny * 0.14;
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

    const motionQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    let reduceMotion = Boolean(motionQuery?.matches);
    const onMotionChange = (e) => {
      reduceMotion = e.matches;
    };
    motionQuery?.addEventListener?.('change', onMotionChange);

    const tDeep = new THREE.Color();
    const tMid = new THREE.Color();
    const tPlasma = new THREE.Color();
    const tRim = new THREE.Color();
    const tGlow = new THREE.Color();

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

      smoothAudio += (audioAmpRef.current - smoothAudio) * Math.min(1, dt * 10);
      if (!reduceMotion) {
        elapsed += dt;
      }

      tDeep.setRGB(...activeCfg.deepColor);
      tMid.setRGB(...activeCfg.midColor);
      tPlasma.setRGB(...activeCfg.plasmaColor);
      tRim.setRGB(...activeCfg.rimColor);
      tGlow.setRGB(...activeCfg.glowColor);

      sphereUniforms.uTime.value = elapsed;
      sphereUniforms.uFlowSpeed.value += (activeCfg.flowSpeed + smoothAudio * 0.75 - sphereUniforms.uFlowSpeed.value) * lerp;
      sphereUniforms.uBreathAmp.value += (activeCfg.breathAmp + smoothAudio * 0.025 - sphereUniforms.uBreathAmp.value) * lerp;
      sphereUniforms.uIntensity.value += (activeCfg.intensity + smoothAudio * 0.3 - sphereUniforms.uIntensity.value) * lerp;
      sphereUniforms.uDeepColor.value.lerp(tDeep, lerp);
      sphereUniforms.uMidColor.value.lerp(tMid, lerp);
      sphereUniforms.uPlasmaColor.value.lerp(tPlasma, lerp);
      sphereUniforms.uRimColor.value.lerp(tRim, lerp);

      auraUniforms.uGlowColor.value.lerp(tGlow, lerp);
      auraUniforms.uIntensity.value = sphereUniforms.uIntensity.value;

      particles.uniforms.uTime.value = elapsed;
      particles.uniforms.uColor.value.lerp(tRim, lerp);

      if (!reduceMotion) {
        const breath = 1 + Math.sin(elapsed * activeCfg.breathSpeed) * (0.014 + smoothAudio * 0.04);
        rootGroup.scale.setScalar(breath);
        rootGroup.position.y = Math.sin(elapsed * 0.85) * 0.035;
        particles.points.rotation.y += activeCfg.particleSpeed * dt;
        particles.points.rotation.x = Math.sin(elapsed * 0.22) * 0.06;
      } else {
        rootGroup.scale.setScalar(1);
        rootGroup.position.y = 0;
      }

      const tiltDamp = 1 - Math.exp(-POINTER_DAMPING * 60 * dt);
      currentTiltX += (targetTiltX - currentTiltX) * tiltDamp;
      currentTiltY += (targetTiltY - currentTiltY) * tiltDamp;
      rootGroup.rotation.x = currentTiltX;
      rootGroup.rotation.y = currentTiltY;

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
      motionQuery?.removeEventListener?.('change', onMotionChange);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      sphereGeo.dispose();
      sphereMat.dispose();
      auraGeo.dispose();
      auraMat.dispose();
      particles.geometry.dispose();
      particles.material.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglUnavailable) {
    const isErr = resolvedState === 'error';
    return (
      <div className={`w-full h-full min-h-[220px] flex items-center justify-center ${className}`}>
        <div
          className={`w-44 h-44 sm:w-52 sm:h-52 rounded-full relative transition-all duration-700 ${
            isErr
              ? 'bg-[radial-gradient(circle_at_35%_30%,rgba(216,158,130,0.65),rgba(55,58,112,0.88)_55%,rgba(6,12,32,0.98))] shadow-[0_0_60px_rgba(160,115,110,0.35)]'
              : 'bg-[radial-gradient(circle_at_32%_28%,rgba(196,241,254,0.88),rgba(34,211,238,0.62)_32%,rgba(29,111,255,0.82)_65%,rgba(5,18,52,0.98)_100%)] shadow-[0_0_75px_rgba(34,211,238,0.42)]'
          } border border-cyan-200/35`}
        />
      </div>
    );
  }

  return <div ref={containerRef} className={`w-full h-full min-h-[220px] ${className}`} />;
};

export default NeuralManifold3D;
