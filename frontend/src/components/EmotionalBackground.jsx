import { motion, AnimatePresence } from 'framer-motion';
import { useEmotion } from '../context/EmotionContext';

const Particle = ({ color, delay }) => (
  <motion.div
    className="absolute rounded-full opacity-40"
    style={{
      width: Math.random() * 6 + 2,
      height: Math.random() * 6 + 2,
      backgroundColor: color,
      left: `${Math.random() * 100}%`,
      top: `${Math.random() * 100}%`,
    }}
    animate={{
      y: [0, -30, 0],
      x: [0, Math.random() * 20 - 10, 0],
      opacity: [0.2, 0.6, 0.2],
    }}
    transition={{
      duration: 4 + Math.random() * 3,
      repeat: Infinity,
      delay,
    }}
  />
);

const RainDrop = ({ delay }) => (
  <motion.div
    className="absolute w-px bg-blue-300/30"
    style={{
      left: `${Math.random() * 100}%`,
      height: `${Math.random() * 20 + 10}px`,
      top: '-20px',
    }}
    animate={{ top: '110vh' }}
    transition={{
      duration: 0.8 + Math.random() * 0.5,
      repeat: Infinity,
      delay,
      ease: 'linear',
    }}
  />
);

const EmotionalBackground = ({ children }) => {
  const { mood, theme } = useEmotion();

  return (
    <div className="relative min-h-screen overflow-hidden">
      <AnimatePresence mode="wait">
        <motion.div
          key={mood}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 1.2 }}
          className={`fixed inset-0 bg-gradient-to-br ${theme.gradient} -z-10`}
        />
      </AnimatePresence>

      {theme.glowEffect && (
        <motion.div
          className="fixed inset-0 -z-10 pointer-events-none"
          animate={{ opacity: [0.3, 0.6, 0.3] }}
          transition={{ duration: 4, repeat: Infinity }}
          style={{
            background: `radial-gradient(ellipse at 50% 30%, ${theme.glow}, transparent 70%)`,
          }}
        />
      )}

      <div className="fixed inset-0 -z-10 pointer-events-none">
        {Array.from({ length: 20 }).map((_, i) => (
          <Particle key={i} color={theme.particles} delay={i * 0.2} />
        ))}
      </div>

      {theme.rain && (
        <div className="fixed inset-0 -z-10 pointer-events-none overflow-hidden">
          {Array.from({ length: 40 }).map((_, i) => (
            <RainDrop key={i} delay={i * 0.05} />
          ))}
        </div>
      )}

      <motion.div
        key={`content-${mood}`}
        initial={{ opacity: 0.8 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.8 }}
        className="relative z-0"
      >
        {children}
      </motion.div>
    </div>
  );
};

export default EmotionalBackground;
