import { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';

const Waveform = ({ isActive = false, barCount = 32, color = '#8b5cf6' }) => {
  const canvasRef = useRef(null);
  const animRef = useRef(null);
  const phaseRef = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      phaseRef.current += isActive ? 0.08 : 0.02;
      const barW = w / barCount - 2;

      for (let i = 0; i < barCount; i++) {
        const height = isActive
          ? (Math.sin(phaseRef.current + i * 0.4) * 0.5 + 0.5) * h * 0.8 + h * 0.1
          : h * 0.15;
        const x = i * (barW + 2);
        const gradient = ctx.createLinearGradient(0, h - height, 0, h);
        gradient.addColorStop(0, color);
        gradient.addColorStop(1, `${color}33`);
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.roundRect(x, h - height, barW, height, 2);
        ctx.fill();
      }
      animRef.current = requestAnimationFrame(draw);
    };

    draw();
    return () => cancelAnimationFrame(animRef.current);
  }, [isActive, barCount, color]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="w-full"
    >
      <canvas ref={canvasRef} width={400} height={80} className="w-full h-20" />
    </motion.div>
  );
};

export default Waveform;
