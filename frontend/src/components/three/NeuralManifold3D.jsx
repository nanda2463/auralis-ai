import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

const STATE_PALETTES = {
  idle: { speed: 0.12, pulse: 0.012 },
  thinking: { speed: 0.38, pulse: 0.03 },
  processing: { speed: 0.38, pulse: 0.03 },
  active_study: { speed: 0.19, pulse: 0.016 },
  generating: { speed: 0.5, pulse: 0.036 },
  ai_response: { speed: 0.28, pulse: 0.025 },
  focus_session: { speed: 0.05, pulse: 0.006 },
  error: { speed: 0.07, pulse: 0.01 },
};

// View-space highlights stay fixed while the fine contours turn with the sphere.
const pearlVertex = `
  varying vec3 vPoint;
  varying vec3 vNormal;
  void main() {
    vPoint = normalize(position);
    vNormal = normalMatrix * normal;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const pearlFragment = `
  varying vec3 vPoint;
  varying vec3 vNormal;
  uniform float phase;
  uniform float warmth;
  void main() {
    vec3 n = normalize(vNormal);
    float light = max(dot(n, normalize(vec3(-0.55, 0.75, 0.6))), 0.0);
    float rim = pow(1.0 - smoothstep(0.16, 0.94, n.z), 2.0);
    vec3 ivory = vec3(1.0, 0.985, 0.93);
    vec3 brass = mix(vec3(0.72, 0.55, 0.32), vec3(0.85, 0.36, 0.22), warmth);
    vec3 pearl = mix(vec3(0.46, 0.44, 0.42), ivory, 0.28 + 0.72 * light);
    float fold = vPoint.y + 0.22 * sin(3.0 * vPoint.x + phase)
                 + 0.13 * cos(4.0 * vPoint.z - phase);
    float band = smoothstep(0.24, 0.68, abs(fold));
    float lines = smoothstep(0.52, 0.99, cos(fold * 61.0));
    pearl = mix(pearl, brass, band * (0.18 + 0.48 * lines));
    pearl += 0.14 * pow(light, 16.0);
    gl_FragColor = vec4(mix(pearl, ivory, rim * 0.95), 1.0);
  }
`;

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
        powerPreference: 'low-power',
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

    const rootGroup = new THREE.Group();
    const shellGroup = new THREE.Group();
    scene.add(rootGroup);
    rootGroup.add(shellGroup);

    const uniforms = { phase: { value: 0 }, warmth: { value: 0 } };
    const pearl = new THREE.Mesh(
      new THREE.SphereGeometry(0.86, 64, 48),
      new THREE.ShaderMaterial({ uniforms, vertexShader: pearlVertex, fragmentShader: pearlFragment }),
    );
    shellGroup.add(pearl);

    // Keep the Auralis mark facing the reader as the outer shell turns.
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.36);
    shape.lineTo(-0.28, -0.26);
    shape.lineTo(-0.13, -0.26);
    shape.lineTo(0, 0.03);
    shape.lineTo(0.13, -0.26);
    shape.lineTo(0.28, -0.26);
    shape.closePath();
    const ink = new THREE.MeshBasicMaterial({ color: 0x30343b });
    const mark = new THREE.Mesh(new THREE.ShapeGeometry(shape), ink);
    mark.position.z = 0.87;
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 12), ink);
    dot.position.set(0, -0.19, 0.87);
    rootGroup.add(mark, dot);

    // Six points mirror the dashboard's six study and wellness shortcuts.
    const gold = new THREE.MeshBasicMaterial({ color: 0xe1bf86 });
    const orbit = new THREE.Group();
    orbit.rotation.set(1.18, 0, 0, 'ZXY');
    orbit.rotation.z = -0.34;
    const track = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.006, 8, 128), gold);
    const bead = new THREE.SphereGeometry(0.033, 16, 12);
    for (let i = 0; i < 6; i++) {
      const angle = i * Math.PI / 3;
      const point = new THREE.Mesh(bead, gold);
      point.position.set(1.22 * Math.cos(angle), 1.22 * Math.sin(angle), 0);
      track.add(point);
    }
    orbit.add(track);
    rootGroup.add(orbit);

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
      const motionScale = reduceMotion ? 0 : 1;

      smoothAudio += (audioAmpRef.current - smoothAudio) * Math.min(1, dt * 10);
      elapsed += dt * motionScale;

      const step = dt * activeCfg.speed * motionScale;
      uniforms.phase.value += step * 2;
      uniforms.warmth.value += (Number(activeCfg === STATE_PALETTES.error) - uniforms.warmth.value) * lerp;
      track.rotation.z += step;
      if (!isDragging && !reduceMotion) {
        userRotX += velX;
        userRotY += velY;
        velX *= Math.pow(0.92, dt * 60);
        velY *= Math.pow(0.92, dt * 60);
        userRotY += step;
      }

      const breath = Math.sin(elapsed * 1.4) * (activeCfg.pulse + smoothAudio * 0.04);
      rootGroup.scale.setScalar(1 + breath);
      rootGroup.position.y = Math.sin(elapsed) * 0.038;
      shellGroup.rotation.set(userRotX + hoverTiltX, userRotY + hoverTiltY, 0);
      orbit.rotation.x = 1.18 + 0.09 * Math.sin(elapsed * 0.5) + hoverTiltX * 0.3;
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

      [pearl.geometry, mark.geometry, dot.geometry, track.geometry, bead, pearl.material, ink, gold]
        .forEach(resource => resource.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglUnavailable) {
    return (
      <div className={`w-full h-full min-h-[220px] flex items-center justify-center ${className}`}>
        <div className="study-pearl-fallback" aria-hidden="true">A</div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      title="Drag to rotate Auralis AI Core"
      className={`w-full h-full cursor-grab active:cursor-grabbing select-none ${className}`}
    />
  );
};

export default NeuralManifold3D;
