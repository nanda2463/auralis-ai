import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

const STATE_PALETTES = {
  idle: { speed: 0.29, pulse: 0.022 },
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
  uniform vec2 gaze;
  uniform float blink;
  uniform float speech;
  uniform float joy;
  uniform float tilt;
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
    // The lens is cut into the curved shell in view space. Fine gold
    // contours can rotate independently without turning the face away.
    float c = cos(tilt), s = sin(tilt);
    vec2 p = mat2(c, -s, s, c) * n.xy - gaze * 0.45;
    vec2 lens = abs(p / vec2(0.735, 0.505));
    float d = pow(pow(lens.x, 2.55) + pow(lens.y, 2.55), 1.0 / 2.55);
    vec3 glass = mix(vec3(0.055, 0.069, 0.088), vec3(0.22, 0.25, 0.28),
                     smoothstep(-0.24, 0.52, p.y - 0.17 * p.x));
    glass += 0.12 * smoothstep(0.83, 1.0, d);
    glass += 0.085 * smoothstep(0.20, 0.24, p.y + 0.13 * p.x - p.x * p.x * 0.26);

    vec2 q = p - gaze;
    vec2 eye = vec2(abs(q.x) - 0.265, max(abs(q.y - 0.053) - 0.093 * blink, 0.0));
    eye.y /= mix(0.25, 1.0, blink);
    float dx = abs(q.x) - 0.265;
    float arc = length(vec2(max(abs(dx) - 0.09, 0.0), q.y - 0.09 + 8.0 * dx * dx));
    float e = mix(length(eye), arc * 1.65, joy);
    vec3 glow = mix(vec3(1.0, 0.79, 0.42), vec3(1.0, 0.45, 0.28), warmth);
    glass += glow * exp(-10.0 * e) * 0.46;
    glass = mix(glass, ivory, 1.0 - smoothstep(0.052, 0.072, e));
    float smile = length(vec2(max(abs(q.x) - 0.105 - joy * 0.038, 0.0),
      q.y + 0.183 - 3.1 * q.x * q.x));
    glass = mix(glass, glow, 1.0 - smoothstep(0.012 + speech, 0.028 + speech, smile));
    vec3 shell = mix(pearl, ivory, rim * 0.95);
    shell = mix(shell, brass, 1.0 - smoothstep(1.045, 1.075, d));
    gl_FragColor = vec4(mix(glass, shell, smoothstep(0.98, 1.01, d)), 1.0);
  }
`;

const NeuralManifold3D = ({
  coreState = 'idle',
  active = false,
  moving = true,
  audioAmplitude = 0,
  className = '',
}) => {
  const containerRef = useRef(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  const resolvedState = active && coreState === 'idle' ? 'active_study' : coreState;
  const targetCfgRef = useRef(STATE_PALETTES[resolvedState] || STATE_PALETTES.idle);
  const motionRef = useRef(moving);
  useEffect(() => { motionRef.current = moving; }, [moving]);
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

    const uniforms = {
      phase: { value: 0 }, warmth: { value: 0 }, gaze: { value: new THREE.Vector2() },
      blink: { value: 1 }, speech: { value: 0 },
      joy: { value: 0 }, tilt: { value: 0 },
    };
    const pearl = new THREE.Mesh(
      new THREE.SphereGeometry(0.86, 64, 48),
      new THREE.ShaderMaterial({ uniforms, vertexShader: pearlVertex, fragmentShader: pearlFragment }),
    );
    shellGroup.add(pearl);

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
    let lastPointer = -10;
    let greeting = 0.2;
    let hoverTiltX = 0;
    let hoverTiltY = 0;

    const onPointerDown = (e) => {
      isDragging = true;
      greeting = elapsed;
      lastPointer = elapsed;
      prevX = e.clientX;
      prevY = e.clientY;
      velX = 0;
      velY = 0;
      container.setPointerCapture?.(e.pointerId);
    };

    const onPointerMove = (e) => {
      lastPointer = elapsed;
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
      lastPointer = -10;
      hoverTiltX = 0;
      hoverTiltY = 0;
    };

    container.addEventListener('pointerdown', onPointerDown);
    container.addEventListener('pointermove', onPointerMove, { passive: true });
    container.addEventListener('pointerup', onPointerUp);
    container.addEventListener('pointercancel', onPointerUp);
    container.addEventListener('pointerleave', onPointerLeave, { passive: true });

    let paused = false;
    const updateSize = () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (!w || !h) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      paused = false;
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
      paused = false;
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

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

      const reduceMotion = !motionRef.current;
      if (paused && reduceMotion && !isDragging) {
        clock.getDelta();
        return;
      }
      if (paused && !reduceMotion) greeting = elapsed;
      paused = reduceMotion;
      const dt = Math.min(clock.getDelta(), 0.1);
      const activeCfg = targetCfgRef.current;
      const lerp = Math.min(1, dt * 4);
      const motionScale = reduceMotion ? 0 : 1;

      smoothAudio += (audioAmpRef.current - smoothAudio) * Math.min(1, dt * 10);
      elapsed += dt * motionScale;

      const step = dt * activeCfg.speed * motionScale;
      uniforms.phase.value += step * 2;
      uniforms.warmth.value += (Number(activeCfg === STATE_PALETTES.error) - uniforms.warmth.value) * lerp;
      const gaze = uniforms.gaze.value;
      // Look around between interactions. Let a stationary cursor lose
      // attention gently, so the eyes never stay pinned to one corner.
      const ease = THREE.MathUtils.smoothstep;
      const attention = 1 - ease(elapsed - lastPointer, 1.2, 2.2);
      const cycle = elapsed % 12;
      const glance = (start, end) => ease(cycle, start, start + 0.25)
        * (1 - ease(cycle, end, end + 0.36));
      const left = glance(0.55, 2.1);
      const right = glance(3.7, 5.35);
      const up = glance(8.1, 9.4);
      const lookX = THREE.MathUtils.lerp(0.098 * (right - left), hoverTiltY * 0.46, attention);
      const lookY = THREE.MathUtils.lerp(0.066 * up + 0.03 * left - 0.035 * right, -hoverTiltX * 0.46, attention);
      const catchUp = 1 - Math.exp(-dt * 10);
      gaze.x += (lookX - gaze.x) * catchUp;
      gaze.y += (lookY - gaze.y) * catchUp;
      const sinceTap = elapsed - greeting;
      const happy = ease(sinceTap, 0, 0.18) * (1 - ease(sinceTap, 0.85, 1.22));
      const joy = Math.max(happy, glance(6.25, 6.96)) * motionScale;
      const blinkTime = Math.min(Math.abs(cycle - 2.6), Math.abs(cycle - 5.65),
        Math.abs(cycle - 10.3), Math.abs(cycle - 10.62));
      uniforms.blink.value = reduceMotion ? 1 : ease(blinkTime, 0.028, 0.145);
      uniforms.joy.value = joy * motionScale;
      uniforms.tilt.value = (0.055 * Math.sin(elapsed * 1.65) - gaze.x * 1.3 + joy * 0.21) * motionScale;
      uniforms.speech.value = smoothAudio * 0.045 * motionScale;
      if (reduceMotion) gaze.set(0, 0);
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
      rootGroup.position.x = 0.074 * Math.sin(elapsed * 1.12) + gaze.x * 0.34;
      rootGroup.position.y = 0.134 * Math.sin(elapsed * 1.82) + 0.062 * joy;
      orbit.rotation.z = -0.34 + 0.16 * Math.sin(elapsed * 0.84);
      shellGroup.rotation.set(userRotX + hoverTiltX, userRotY + hoverTiltY, 0);
      orbit.rotation.x = 1.07 + 0.05 * Math.sin(elapsed * 0.5) + hoverTiltX * 0.3;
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
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      [pearl.geometry, track.geometry, bead, pearl.material, gold]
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
        <div className="study-pearl-fallback" aria-hidden="true"><span /></div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      title="Tap to say hello or drag to spin Auralis’s shell"
      className={`w-full h-full cursor-grab active:cursor-grabbing select-none ${className}`}
    />
  );
};

export default NeuralManifold3D;
