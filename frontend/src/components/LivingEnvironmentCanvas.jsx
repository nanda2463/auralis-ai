import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useEnvironment } from '../context/EnvironmentContext';

/**
 * Fallback procedural SVG scenery when no raster image is present (e.g. cloud_kingdom).
 */
const ScenerySvg = ({ envId, accentColor }) => {
  if (envId === 'cloud_kingdom') {
    return (
      <svg
        className="absolute inset-x-0 bottom-0 w-full h-[45%] pointer-events-none opacity-55"
        viewBox="0 0 1440 300"
        preserveAspectRatio="none"
      >
        <circle cx="240" cy="240" r="120" fill="#312e81" />
        <circle cx="440" cy="250" r="150" fill="#1e1b4b" />
        <circle cx="940" cy="240" r="140" fill="#312e81" />
        <circle cx="1180" cy="255" r="125" fill="#1e1b4b" />
        <ellipse cx="720" cy="280" rx="520" ry="70" fill={accentColor} opacity="0.18" />
      </svg>
    );
  }
  return null;
};

const LivingEnvironmentCanvas = ({ overrideEnv = null, className = 'fixed inset-0 -z-10' }) => {
  const location = useLocation();
  const { preferences, resolveEnvironmentForPath } = useEnvironment();
  const canvasRef = useRef(null);
  const [parallax, setParallax] = useState({ x: 0, y: 0 });

  const env = overrideEnv || resolveEnvironmentForPath(location.pathname);
  const accent = preferences.accentColor || env.defaultAccent;
  const isAnimated = preferences.isAnimated;
  const intensity = preferences.animationIntensity ?? 0.75;
  const particlesEnabled = preferences.particlesEnabled;
  const brightness = preferences.brightness ?? 0.9;
  const customBg = preferences.customBackgroundUrl;

  // Subtle mouse-reactive parallax for full-screen living backdrop
  useEffect(() => {
    if (overrideEnv || !isAnimated) {
      setParallax({ x: 0, y: 0 });
      return;
    }

    const onMouseMove = (e) => {
      const nx = (e.clientX / window.innerWidth - 0.5) * -14 * intensity;
      const ny = (e.clientY / window.innerHeight - 0.5) * -10 * intensity;
      setParallax({ x: nx, y: ny });
    };
    window.addEventListener('mousemove', onMouseMove, { passive: true });
    return () => window.removeEventListener('mousemove', onMouseMove);
  }, [overrideEnv, isAnimated, intensity]);

  // Multi-layered Living Canvas Engine
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (!isAnimated || !particlesEnabled || intensity <= 0.02) {
      return;
    }

    const resize = () => {
      canvas.width = canvas.parentElement?.clientWidth || window.innerWidth;
      canvas.height = canvas.parentElement?.clientHeight || window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const effect = env.effect;
    const count = Math.max(24, Math.round(75 * intensity));

    // Primary particles
    const particles = Array.from({ length: count }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      vx:
        effect === 'clouds' || effect === 'cloud_drift'
          ? 0.28 + Math.random() * 0.45
          : effect === 'rain' || effect === 'cyber_rain'
          ? -1.2 - Math.random() * 0.8
          : (Math.random() - 0.5) * 0.5,
      vy:
        effect === 'rain' || effect === 'cyber_rain'
          ? 9 + Math.random() * 8
          : effect === 'underwater'
          ? -(0.4 + Math.random() * 0.9)
          : effect === 'aurora_snow' || effect === 'sakura'
          ? 0.7 + Math.random() * 1.2
          : (Math.random() - 0.5) * 0.4,
      size:
        effect === 'clouds' || effect === 'cloud_drift'
          ? 55 + Math.random() * 85
          : effect === 'fireflies'
          ? 2.2 + Math.random() * 3.5
          : 1.4 + Math.random() * 2.8,
      alpha: 0.25 + Math.random() * 0.65,
      phase: Math.random() * Math.PI * 2,
      len: 14 + Math.random() * 18,
    }));

    // Shooting stars for night/sky environments
    const shootingStars = [];
    let nextShootTime = 1.5;

    // Bokeh orbs for rainy_window
    const bokehOrbs =
      effect === 'rain'
        ? Array.from({ length: 14 }, () => ({
            x: Math.random() * canvas.width,
            y: Math.random() * canvas.height * 0.85,
            r: 18 + Math.random() * 38,
            hue: Math.random() > 0.5 ? '251, 191, 36' : '56, 189, 248',
            phase: Math.random() * Math.PI * 2,
          }))
        : [];

    // Expanding water ripples for zen_garden
    const ripples =
      effect === 'sakura'
        ? Array.from({ length: 5 }, (_, i) => ({
            x: (0.2 + i * 0.16) * canvas.width,
            y: canvas.height * (0.68 + (i % 2) * 0.12),
            r: i * 18,
            maxR: 70 + Math.random() * 35,
          }))
        : [];

    let rafId = 0;
    let startTime = performance.now();

    const draw = (now) => {
      if (document.hidden) {
        rafId = requestAnimationFrame(draw);
        return;
      }

      const t = (now - startTime) * 0.001;
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      // 1. Environment-wide atmospheric light layers
      if (effect === 'aurora_snow') {
        // Flowing multi-ribbon Aurora Borealis curtains
        const ribbons = [
          { yBase: h * 0.22, amp: 38, freq: 0.004, speed: 0.7, color1: 'rgba(16,185,129,0.28)', color2: 'rgba(56,189,248,0.02)' },
          { yBase: h * 0.30, amp: 46, freq: 0.003, speed: -0.5, color1: 'rgba(139,92,246,0.24)', color2: 'rgba(34,211,238,0.02)' },
        ];
        for (const rb of ribbons) {
          const grad = ctx.createLinearGradient(0, rb.yBase - 90, 0, rb.yBase + 130);
          grad.addColorStop(0, rb.color2);
          grad.addColorStop(0.45, rb.color1);
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(0, rb.yBase + 140);
          for (let x = 0; x <= w; x += 32) {
            const y =
              rb.yBase +
              Math.sin(x * rb.freq + t * rb.speed) * rb.amp +
              Math.cos(x * rb.freq * 1.8 - t * 0.4) * 18;
            ctx.lineTo(x, y);
          }
          ctx.lineTo(w, rb.yBase + 140);
          ctx.closePath();
          ctx.fill();
        }
      } else if (effect === 'underwater') {
        // Sweeping volumetric underwater caustic light rays
        for (let i = 0; i < 5; i++) {
          const sway = Math.sin(t * 0.45 + i * 1.3) * 45;
          const xTop = w * (0.12 + i * 0.2) + sway;
          const rayGrad = ctx.createLinearGradient(xTop, 0, xTop + 120, h * 0.85);
          rayGrad.addColorStop(0, 'rgba(56, 189, 248, 0.16)');
          rayGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
          ctx.fillStyle = rayGrad;
          ctx.beginPath();
          ctx.moveTo(xTop - 35, 0);
          ctx.lineTo(xTop + 55, 0);
          ctx.lineTo(xTop + 190 + sway * 0.5, h * 0.9);
          ctx.lineTo(xTop - 10 + sway * 0.5, h * 0.9);
          ctx.closePath();
          ctx.fill();
        }
      } else if (effect === 'fireflies') {
        // Swaying forest sun/moonlight beams
        for (let i = 0; i < 3; i++) {
          const sway = Math.sin(t * 0.3 + i * 2) * 35;
          const xTop = w * (0.2 + i * 0.28) + sway;
          const g = ctx.createLinearGradient(xTop, 0, xTop + 90, h);
          g.addColorStop(0, 'rgba(110, 231, 183, 0.11)');
          g.addColorStop(1, 'rgba(16, 185, 129, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.moveTo(xTop - 40, 0);
          ctx.lineTo(xTop + 40, 0);
          ctx.lineTo(xTop + 180, h);
          ctx.lineTo(xTop + 20, h);
          ctx.closePath();
          ctx.fill();
        }
      } else if (effect === 'rain') {
        // Soft pulsing warm city bokeh lights behind rainy glass
        for (const orb of bokehOrbs) {
          const pulse = 0.08 + (Math.sin(t * 1.4 + orb.phase) + 1) * 0.06;
          const rg = ctx.createRadialGradient(orb.x, orb.y, 0, orb.x, orb.y, orb.r);
          rg.addColorStop(0, `rgba(${orb.hue}, ${pulse})`);
          rg.addColorStop(1, `rgba(${orb.hue}, 0)`);
          ctx.fillStyle = rg;
          ctx.beginPath();
          ctx.arc(orb.x, orb.y, orb.r, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (effect === 'dust_motes') {
        // Warm flickering hearth/lamp glow
        const flicker = 0.14 + Math.sin(t * 4.2) * 0.03 + Math.sin(t * 7.1) * 0.015;
        const lamp = ctx.createRadialGradient(w * 0.28, h * 0.55, 10, w * 0.28, h * 0.55, w * 0.42);
        lamp.addColorStop(0, `rgba(251, 191, 36, ${flicker})`);
        lamp.addColorStop(1, 'rgba(251, 191, 36, 0)');
        ctx.fillStyle = lamp;
        ctx.fillRect(0, 0, w, h);
      } else if (effect === 'clouds') {
        // Shimmering alpine lake reflection ripples on bottom 26%
        const lakeTop = h * 0.74;
        for (let i = 0; i < 16; i++) {
          const ry = lakeTop + (i / 16) * (h * 0.25);
          const rx = (Math.sin(t * 0.9 + i * 1.7) * 0.5 + 0.5) * w;
          const rw = 40 + Math.sin(t * 1.6 + i) * 28;
          ctx.fillStyle = 'rgba(226, 232, 240, 0.09)';
          ctx.fillRect(rx - rw / 2, ry, rw, 1.5);
        }
      } else if (effect === 'cyber_rain') {
        // Subtle neon scanner sweep
        const sweepY = ((t * 55) % (h + 120)) - 60;
        const sg = ctx.createLinearGradient(0, sweepY - 30, 0, sweepY + 30);
        sg.addColorStop(0, 'rgba(34, 211, 238, 0)');
        sg.addColorStop(0.5, 'rgba(34, 211, 238, 0.08)');
        sg.addColorStop(1, 'rgba(34, 211, 238, 0)');
        ctx.fillStyle = sg;
        ctx.fillRect(0, sweepY - 30, w, 60);
      } else if (effect === 'sakura') {
        // Expanding zen pond ripples
        for (const rp of ripples) {
          rp.r += 0.35 * (0.5 + intensity);
          if (rp.r > rp.maxR) rp.r = 2;
          const a = (1 - rp.r / rp.maxR) * 0.28;
          ctx.strokeStyle = `rgba(186, 230, 253, ${a})`;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.ellipse(rp.x, rp.y, rp.r * 1.8, rp.r * 0.55, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // 2. Periodic Shooting Stars for starry skies
      if (effect === 'stars' || effect === 'clouds' || effect === 'aurora_snow') {
        if (t > nextShootTime) {
          shootingStars.push({
            x: Math.random() * w * 0.8,
            y: Math.random() * h * 0.32,
            vx: 9 + Math.random() * 5,
            vy: 3.5 + Math.random() * 2.5,
            life: 1,
          });
          nextShootTime = t + 3.5 + Math.random() * 4.5;
        }
        for (let i = shootingStars.length - 1; i >= 0; i--) {
          const s = shootingStars[i];
          s.x += s.vx;
          s.y += s.vy;
          s.life -= 0.025;
          if (s.life <= 0) {
            shootingStars.splice(i, 1);
            continue;
          }
          const grad = ctx.createLinearGradient(s.x, s.y, s.x - s.vx * 8, s.y - s.vy * 8);
          grad.addColorStop(0, `rgba(255,255,255,${s.life})`);
          grad.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.strokeStyle = grad;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(s.x, s.y);
          ctx.lineTo(s.x - s.vx * 8, s.y - s.vy * 8);
          ctx.stroke();
        }
      }

      // 3. Individual Particles
      for (const p of particles) {
        const speedMult = 0.6 + intensity;
        if (effect === 'fireflies' || effect === 'underwater') {
          p.x += (p.vx + Math.sin(t * 1.4 + p.phase) * 0.35) * speedMult;
          p.y += (p.vy + Math.cos(t * 1.1 + p.phase) * 0.25) * speedMult;
        } else if (effect === 'sakura') {
          p.x += (Math.sin(t * 1.5 + p.phase) * 0.7 + 0.35) * speedMult;
          p.y += p.vy * speedMult;
        } else {
          p.x += p.vx * speedMult;
          p.y += p.vy * speedMult;
        }

        if (p.x > w + 100) p.x = -100;
        if (p.x < -100) p.x = w + 100;
        if (p.y > h + 30) p.y = -30;
        if (p.y < -30) p.y = h + 30;

        if (effect === 'rain' || effect === 'cyber_rain') {
          ctx.strokeStyle =
            effect === 'cyber_rain' ? `${accent}99` : 'rgba(186, 230, 253, 0.5)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - 2.5, p.y + p.len);
          ctx.stroke();
        } else if (effect === 'fireflies') {
          const glow = 0.35 + (Math.sin(t * 2.6 + p.phase) + 1) * 0.32;
          const rg = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size * 3.5);
          rg.addColorStop(0, `rgba(167, 243, 208, ${glow})`);
          rg.addColorStop(0.4, `rgba(52, 211, 153, ${glow * 0.5})`);
          rg.addColorStop(1, 'rgba(52, 211, 153, 0)');
          ctx.fillStyle = rg;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 3.5, 0, Math.PI * 2);
          ctx.fill();
        } else if (effect === 'underwater') {
          ctx.strokeStyle = `rgba(165, 243, 252, ${p.alpha * 0.55})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 1.1, 0, Math.PI * 2);
          ctx.stroke();
        } else if (effect === 'dust_motes') {
          const shimmer = 0.25 + (Math.sin(t * 2 + p.phase) + 1) * 0.25;
          ctx.fillStyle = `rgba(253, 224, 71, ${shimmer})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 0.85, 0, Math.PI * 2);
          ctx.fill();
        } else if (effect === 'sakura') {
          ctx.fillStyle = `rgba(249, 168, 212, ${p.alpha})`;
          ctx.beginPath();
          ctx.ellipse(p.x, p.y, p.size * 1.6, p.size * 0.8, t + p.phase, 0, Math.PI * 2);
          ctx.fill();
        } else if (effect === 'clouds' || effect === 'cloud_drift') {
          ctx.fillStyle = `rgba(255, 255, 255, ${p.alpha * 0.08})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y * 0.45, p.size, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Twinkling stars
          const twinkle = 0.25 + (Math.sin(t * 2.4 + p.phase) + 1) * 0.37;
          ctx.fillStyle = `rgba(241, 245, 249, ${twinkle})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 0.75, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [env.effect, accent, isAnimated, intensity, particlesEnabled]);

  const envImageUrl =
    env.imageUrl ||
    (env.id !== 'cloud_kingdom' ? `/environments/${env.id}.jpg` : null);
  const bgSrc = customBg || envImageUrl;

  return (
    <div
      aria-hidden="true"
      className={`${className} overflow-hidden pointer-events-none transition-all duration-500`}
      style={{ filter: `brightness(${brightness})` }}
    >
      <div className={`absolute inset-0 bg-gradient-to-b ${env.skyGradient}`}>
        <div
          className="absolute -top-24 left-1/3 w-[520px] h-[360px] rounded-full blur-[120px] opacity-25"
          style={{ backgroundColor: accent }}
        />
        {!bgSrc && <ScenerySvg envId={env.id} accentColor={accent} />}
      </div>

      {bgSrc && (
        <div
          className="absolute inset-[-2%] transition-transform duration-300 ease-out"
          style={{
            transform: `translate3d(${parallax.x}px, ${parallax.y}px, 0)`,
          }}
        >
          <img
            src={bgSrc}
            alt=""
            className={`w-full h-full object-cover ${
              isAnimated && !overrideEnv ? 'animate-living-backdrop' : ''
            }`}
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
          />
        </div>
      )}

      {/* Subtle readability scrim so foreground UI always stays crisp */}
      <div className="living-scrim absolute inset-0 bg-gradient-to-b from-slate-950/30 via-slate-950/40 to-slate-950/60 transition-colors duration-500" />
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
    </div>
  );
};

export default LivingEnvironmentCanvas;
