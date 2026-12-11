import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

const STATE_CONFIGS = {
  idle: {
    coreColor: [0.06, 0.36, 0.88],      // Deep electric blue
    currentColor: [0.16, 0.82, 0.96],   // Rich cyan
    rimColor: [0.58, 0.91, 1.0],        // Ice blue highlight
    glowColor: [0.14, 0.65, 0.98],
    flowSpeed: 0.48,
    breathSpeed: 1.15,
    breathAmp: 0.022,
    energyIntensity: 0.85,
    particleSpeed: 0.14,
  },
  thinking: {
    coreColor: [0.08, 0.42, 0.95],
    currentColor: [0.22, 0.90, 1.0],
    rimColor: [0.72, 0.95, 1.0],
    glowColor: [0.20, 0.78, 1.0],
    flowSpeed: 1.15,
    breathSpeed: 2.0,
    breathAmp: 0.036,
    energyIntensity: 1.25,
    particleSpeed: 0.32,
  },
  processing: {
    coreColor: [0.08, 0.42, 0.95],
    currentColor: [0.22, 0.90, 1.0],
    rimColor: [0.72, 0.95, 1.0],
    glowColor: [0.20, 0.78, 1.0],
    flowSpeed: 1.15,
    breathSpeed: 2.0,
    breathAmp: 0.036,
    energyIntensity: 1.25,
    particleSpeed: 0.32,
  },
  active_study: {
    coreColor: [0.10, 0.40, 0.92],
    currentColor: [0.20, 0.85, 0.98],
    rimColor: [0.64, 0.92, 1.0],
    glowColor: [0.18, 0.70, 0.98],
    flowSpeed: 0.75,
    breathSpeed: 1.45,
    breathAmp: 0.028,
    energyIntensity: 1.05,
    particleSpeed: 0.22,
  },
  generating: {
    coreColor: [0.05, 0.48, 0.94],
    currentColor: [0.30, 0.94, 1.0],
    rimColor: [0.78, 0.97, 1.0],
    glowColor: [0.24, 0.86, 1.0],
    flowSpeed: 1.45,
    breathSpeed: 2.35,
    breathAmp: 0.042,
    energyIntensity: 1.4,
    particleSpeed: 0.4,
  },
  ai_response: {
    coreColor: [0.05, 0.48, 0.94],
    currentColor: [0.30, 0.94, 1.0],
    rimColor: [0.78, 0.97, 1.0],
    glowColor: [0.24, 0.86, 1.0],
    flowSpeed: 1.35,
    breathSpeed: 2.2,
    breathAmp: 0.038,
    energyIntensity: 1.35,
    particleSpeed: 0.36,
  },
  focus_session: {
    coreColor: [0.05, 0.34, 0.82],
    currentColor: [0.14, 0.78, 0.92],
    rimColor: [0.54, 0.88, 0.98],
    glowColor: [0.12, 0.60, 0.92],
    flowSpeed: 0.38,
    breathSpeed: 0.95,
    breathAmp: 0.018,
    energyIntensity: 0.78,
    particleSpeed: 0.1,
  },
  error: {
    coreColor: [0.32, 0.26, 0.52],      // Composed muted slate-indigo/amber shift
    currentColor: [0.82, 0.56, 0.42],   // Soft warm amber-coral
    rimColor: [0.68, 0.76, 0.92],
    glowColor: [0.56, 0.44, 0.52],
    flowSpeed: 0.55,
    breathSpeed: 1.1,
    breathAmp: 0.018,
    energyIntensity: 0.85,
    particleSpeed: 0.12,
  },
};

// Inner volumetric energy current shader (smooth 3D flowing currents inside the sphere)
const CORE_VERTEX_SHADER = `
  uniform float uTime;
  uniform float uBreathAmp;
  varying vec3 vObjPos;
  varying vec3 vNormal;
  varying vec3 vViewPos;

  void main() {
    float wave = sin(position.x * 2.4 + uTime * 1.3) *
                 cos(position.y * 2.2 - uTime * 1.1) *
                 sin(position.z * 2.4 + uTime * 0.9);
    vec3 displaced = position + normal * (wave * uBreathAmp * 0.65);
    vObjPos = displaced;
    vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const CORE_FRAGMENT_SHADER = `
  uniform float uTime;
  uniform float uFlowSpeed;
  uniform float uIntensity;
  uniform vec3 uCoreColor;
  uniform vec3 uCurrentColor;
  varying vec3 vObjPos;
  varying vec3 vNormal;
  varying vec3 vViewPos;

  float field(vec3 p, float t) {
    float n1 = sin(p.x * 2.6 + t) * cos(p.y * 2.4 - t * 0.85) + sin(p.z * 2.8 + t * 0.7);
    float n2 = cos(p.y * 4.1 + t * 1.25) * sin(p.z * 3.9 - t * 1.05) + cos(p.x * 4.3 - t * 0.6);
    return (n1 * 0.6 + n2 * 0.4);
  }

  void main() {
    vec3 p = normalize(vObjPos) * 1.35;
    float t = uTime * uFlowSpeed;
    float f1 = field(p, t);
    float f2 = field(p * 1.45 + vec3(f1 * 0.35), t * 1.15);
    float current = smoothstep(-0.2, 1.05, f2);

    vec3 normal = normalize(vNormal);
    vec3 viewDir = normalize(vViewPos);
    float depthFade = pow(max(dot(normal, viewDir), 0.0), 0.75);

    vec3 col = mix(uCoreColor, uCurrentColor, current) * (0.75 + current * 0.85) * uIntensity;
    float alpha = clamp(0.45 + current * 0.45, 0.0, 0.95) * (0.55 + 0.45 * depthFade);
    gl_FragColor = vec4(col, alpha);
  }
`;

// Outer translucent liquid-glass shell with smooth Fresnel refraction & specular sheen
const GLASS_VERTEX_SHADER = `
  uniform float uTime;
  uniform float uBreathAmp;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vWorldNormal;

  void main() {
    float ripple = sin(position.y * 3.0 + uTime * 1.6) *
                   cos(position.x * 2.6 - uTime * 1.2) * uBreathAmp;
    vec3 pos = position + normal * ripple;
    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vWorldNormal = normalize(normal);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const GLASS_FRAGMENT_SHADER = `
  uniform float uTime;
  uniform float uIntensity;
  uniform vec3 uRimColor;
  uniform vec3 uCoreColor;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vWorldNormal;

  void main() {
    vec3 normal = normalize(vNormal);
    vec3 viewDir = normalize(vViewPos);
    float ndotv = max(dot(normal, viewDir), 0.0);
    float fresnel = pow(1.0 - ndotv, 2.8);

    // Dual soft studio specular highlights for liquid-glass depth
    vec3 lightDir1 = normalize(vec3(-0.55, 0.78, 0.62));
    vec3 lightDir2 = normalize(vec3(0.65, -0.45, 0.55));
    vec3 half1 = normalize(lightDir1 + viewDir);
    vec3 half2 = normalize(lightDir2 + viewDir);
    float spec1 = pow(max(dot(normal, half1), 0.0), 42.0) * 0.75;
    float spec2 = pow(max(dot(normal, half2), 0.0), 24.0) * 0.25;

    // Subtle caustic refraction band
    float caustic = 0.5 + 0.5 * sin(vWorldNormal.y * 5.0 + vWorldNormal.x * 3.5 + uTime * 0.9);
    vec3 glassTint = mix(uCoreColor * 0.65, uRimColor, fresnel * 0.85 + caustic * 0.18);
    vec3 finalColor = glassTint * uIntensity + vec3(0.88, 0.97, 1.0) * (spec1 + spec2);
    float alpha = clamp(0.10 + fresnel * 0.74 + spec1 * 0.5 + spec2 * 0.25, 0.0, 0.92);

    gl_FragColor = vec4(finalColor, alpha);
  }
`;

// Soft volumetric outer aura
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
    float rim = pow(clamp(0.62 - dot(normal, viewDir), 0.0, 1.0), 2.6);
    gl_FragColor = vec4(uGlowColor * uIntensity, rim * 0.42);
  }
`;

// Fine circular glowing micro-particles
const PARTICLE_VERTEX_SHADER = `
  uniform float uTime;
  uniform float uPixelRatio;
  attribute float aScale;
  attribute float aPhase;
  varying float vAlpha;

  void main() {
    vec3 pos = position;
    float drift = sin(uTime * 0.7 + aPhase) * 0.06;
    pos += normalize(position) * drift;
    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_PointSize = aScale * uPixelRatio * (130.0 / max(-mvPos.z, 1.0));
    vAlpha = 0.35 + 0.45 * (0.5 + 0.5 * sin(uTime * 1.4 + aPhase));
    gl_Position = projectionMatrix * mvPos;
  }
`;

const PARTICLE_FRAGMENT_SHADER = `
  uniform vec3 uColor;
  varying float vAlpha;
  void main() {
    float dist = length(gl_PointCoord - vec2(0.5));
    if (dist > 0.5) discard;
    float soft = pow(1.0 - dist * 2.0, 2.0);
    gl_FragColor = vec4(uColor, soft * vAlpha);
  }
`;

const PARTICLE_COUNT = 88;
const POINTER_DAMPING = 0.07;

function createVolumetricParticles(cfg) {
  const positions = new Float32Array(PARTICLE_COUNT * 3);
  const scales = new Float32Array(PARTICLE_COUNT);
  const phases = new Float32Array(PARTICLE_COUNT);

  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const y = 1 - (i / (PARTICLE_COUNT - 1)) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i;
    const radius = 1.32 + (i % 7) * 0.085;

    positions[i * 3] = Math.cos(theta) * r * radius;
    positions[i * 3 + 1] = y * radius;
    positions[i * 3 + 2] = Math.sin(theta) * r * radius;
    scales[i] = 0.24 + (i % 4) * 0.11;
    phases[i] = i * 0.73;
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
 * Volumetric Liquid-Glass AI Intelligence Core (Three.js + Custom GLSL Shaders)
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
    const clamped = Math.max(0, Math.min(1, Number(audioAmplitude) || 0));
    audioAmpRef.current = clamped;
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
    const camera = new THREE.PerspectiveCamera(38, initW / initH, 0.1, 50);
    camera.position.z = 4.3;

    const cfg = targetCfgRef.current;
    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // 1. Inner volumetric energy core
    const coreUniforms = {
      uTime: { value: 0 },
      uFlowSpeed: { value: cfg.flowSpeed },
      uBreathAmp: { value: cfg.breathAmp },
      uIntensity: { value: cfg.energyIntensity },
      uCoreColor: { value: new THREE.Color(...cfg.coreColor) },
      uCurrentColor: { value: new THREE.Color(...cfg.currentColor) },
    };
    const coreGeo = new THREE.SphereGeometry(0.82, 48, 48);
    const coreMat = new THREE.ShaderMaterial({
      uniforms: coreUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: CORE_VERTEX_SHADER,
      fragmentShader: CORE_FRAGMENT_SHADER,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);

    // 2. Outer smooth liquid-glass sphere
    const glassUniforms = {
      uTime: { value: 0 },
      uBreathAmp: { value: cfg.breathAmp },
      uIntensity: { value: cfg.energyIntensity },
      uRimColor: { value: new THREE.Color(...cfg.rimColor) },
      uCoreColor: { value: new THREE.Color(...cfg.coreColor) },
    };
    const glassGeo = new THREE.SphereGeometry(1.06, 64, 64);
    const glassMat = new THREE.ShaderMaterial({
      uniforms: glassUniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: GLASS_VERTEX_SHADER,
      fragmentShader: GLASS_FRAGMENT_SHADER,
    });
    const glassMesh = new THREE.Mesh(glassGeo, glassMat);

    // 3. Soft volumetric outer aura
    const auraUniforms = {
      uGlowColor: { value: new THREE.Color(...cfg.glowColor) },
      uIntensity: { value: cfg.energyIntensity },
    };
    const auraGeo = new THREE.SphereGeometry(1.38, 40, 40);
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

    // 4. Fine surrounding micro-particles
    const particles = createVolumetricParticles(cfg);

    rootGroup.add(auraMesh, coreMesh, glassMesh, particles.points);

    let targetTiltX = 0;
    let targetTiltY = 0;
    let currentTiltX = 0;
    let currentTiltY = 0;

    const onPointerMove = (e) => {
      const rect = container.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
      const ny = ((e.clientY - rect.top) / Math.max(rect.height, 1)) * 2 - 1;
      targetTiltY = nx * 0.22;
      targetTiltX = ny * 0.16;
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

    const targetCoreCol = new THREE.Color();
    const targetCurrCol = new THREE.Color();
    const targetRimCol = new THREE.Color();
    const targetGlowCol = new THREE.Color();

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
      const lerpFactor = Math.min(1, dt * 4.5);

      smoothAudio += (audioAmpRef.current - smoothAudio) * Math.min(1, dt * 10);

      if (!reduceMotion) {
        elapsed += dt;
      }

      targetCoreCol.setRGB(...activeCfg.coreColor);
      targetCurrCol.setRGB(...activeCfg.currentColor);
      targetRimCol.setRGB(...activeCfg.rimColor);
      targetGlowCol.setRGB(...activeCfg.glowColor);

      coreUniforms.uTime.value = elapsed;
      coreUniforms.uFlowSpeed.value += (activeCfg.flowSpeed + smoothAudio * 0.9 - coreUniforms.uFlowSpeed.value) * lerpFactor;
      coreUniforms.uBreathAmp.value += (activeCfg.breathAmp + smoothAudio * 0.035 - coreUniforms.uBreathAmp.value) * lerpFactor;
      coreUniforms.uIntensity.value += (activeCfg.energyIntensity + smoothAudio * 0.35 - coreUniforms.uIntensity.value) * lerpFactor;
      coreUniforms.uCoreColor.value.lerp(targetCoreCol, lerpFactor);
      coreUniforms.uCurrentColor.value.lerp(targetCurrCol, lerpFactor);

      glassUniforms.uTime.value = elapsed;
      glassUniforms.uBreathAmp.value = coreUniforms.uBreathAmp.value;
      glassUniforms.uIntensity.value = coreUniforms.uIntensity.value;
      glassUniforms.uRimColor.value.lerp(targetRimCol, lerpFactor);
      glassUniforms.uCoreColor.value.lerp(targetCoreCol, lerpFactor);

      auraUniforms.uGlowColor.value.lerp(targetGlowCol, lerpFactor);
      auraUniforms.uIntensity.value = coreUniforms.uIntensity.value;

      particles.uniforms.uTime.value = elapsed;
      particles.uniforms.uColor.value.lerp(targetRimCol, lerpFactor);

      if (!reduceMotion) {
        const breath = 1 + Math.sin(elapsed * activeCfg.breathSpeed) * (0.018 + smoothAudio * 0.045);
        rootGroup.scale.setScalar(breath);
        rootGroup.position.y = Math.sin(elapsed * 0.9) * 0.04;
        coreMesh.rotation.y += activeCfg.flowSpeed * 0.18 * dt;
        particles.points.rotation.y += activeCfg.particleSpeed * dt;
        particles.points.rotation.x = Math.sin(elapsed * 0.25) * 0.08;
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

      coreGeo.dispose();
      coreMat.dispose();
      glassGeo.dispose();
      glassMat.dispose();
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
              ? 'bg-[radial-gradient(circle_at_35%_30%,rgba(226,164,132,0.55),rgba(79,70,130,0.75)_55%,rgba(15,23,42,0.9))] shadow-[0_0_60px_rgba(180,120,110,0.35)]'
              : 'bg-[radial-gradient(circle_at_35%_30%,rgba(186,230,253,0.75),rgba(34,211,238,0.45)_40%,rgba(37,99,235,0.78)_75%,rgba(15,23,42,0.92))] shadow-[0_0_70px_rgba(34,211,238,0.38)] animate-pulse'
          } border border-cyan-200/30 backdrop-blur-xl`}
        />
      </div>
    );
  }

  return <div ref={containerRef} className={`w-full h-full min-h-[220px] ${className}`} />;
};

export default NeuralManifold3D;
