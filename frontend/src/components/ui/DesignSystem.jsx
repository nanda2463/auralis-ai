import { motion } from 'framer-motion';

/**
 * Interactive 3D-inspired Orbital Neural Core visualization (GPU-lightweight CSS 3D + Framer Motion).
 */
export const NeuralCore3D = ({ active = false, accent = 'cyan' }) => {
  const ringColors =
    accent === 'emerald'
      ? 'border-emerald-400/50 shadow-emerald-500/30'
      : accent === 'amber'
      ? 'border-amber-400/50 shadow-amber-500/30'
      : 'border-cyan-400/50 shadow-cyan-500/30';

  return (
    <div className="relative w-32 h-32 sm:w-36 sm:h-36 flex items-center justify-center perspective-1000 select-none">
      {/* Ambient Halo */}
      <div className="absolute inset-2 rounded-full bg-gradient-to-tr from-cyan-500/25 via-blue-500/20 to-fuchsia-500/25 blur-xl animate-pulse" />

      {/* Outer Orbital Gyroscope Ring */}
      <motion.div
        animate={{ rotateZ: 360, rotateX: [55, 65, 55] }}
        transition={{ duration: active ? 7 : 14, repeat: Infinity, ease: 'linear' }}
        className={`absolute inset-1 rounded-full border-2 ${ringColors}`}
        style={{ transformStyle: 'preserve-3d' }}
      />

      {/* Mid Counter-Rotating Ring */}
      <motion.div
        animate={{ rotateZ: -360, rotateY: [50, 62, 50] }}
        transition={{ duration: active ? 9 : 18, repeat: Infinity, ease: 'linear' }}
        className="absolute inset-3 rounded-full border border-violet-400/50"
        style={{ transformStyle: 'preserve-3d' }}
      />

      {/* Inner Magenta Accent Ring */}
      <motion.div
        animate={{ rotateZ: 360 }}
        transition={{ duration: active ? 5 : 11, repeat: Infinity, ease: 'linear' }}
        className="absolute inset-6 rounded-full border border-fuchsia-400/40 border-dashed"
      />

      {/* Glowing Core */}
      <motion.div
        animate={{ scale: active ? [1, 1.12, 1] : [1, 1.05, 1] }}
        transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
        className="w-11 h-11 rounded-full bg-gradient-to-tr from-cyan-400 via-blue-500 to-violet-600 shadow-[0_0_28px_rgba(6,182,212,0.65)] border border-white/40 flex items-center justify-center"
      >
        <div className="w-4 h-4 rounded-full bg-white/80 blur-[1px]" />
      </motion.div>
    </div>
  );
};

export const PageHeader = ({ eyebrow, title, subtitle, actions }) => (
  <div className="aurora-panel p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5 overflow-hidden">
    <div className="space-y-1.5 relative z-10">
      {eyebrow && (
        <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-400/30 text-[11px] font-mono uppercase tracking-wider text-cyan-300">
          <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
          <span>{eyebrow}</span>
        </div>
      )}
      <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
        {title}
      </h1>
      {subtitle && (
        <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
          {subtitle}
        </p>
      )}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-3 shrink-0 relative z-10">{actions}</div>}
  </div>
);

export const SurfaceCard = ({ children, className = '', hover = true }) => (
  <div
    className={`glass-panel ${
      hover ? 'hover:border-cyan-400/35 hover:shadow-[0_20px_50px_-15px_rgba(6,182,212,0.2)] transition-all duration-300' : ''
    } ${className}`}
  >
    {children}
  </div>
);

export const StatTile = ({ label, value, sub, icon: Icon, accent = 'text-cyan-400', glow = 'from-cyan-500/15 to-blue-600/5 border-cyan-500/25' }) => (
  <motion.div
    whileHover={{ y: -3, scale: 1.01 }}
    transition={{ type: 'spring', stiffness: 320, damping: 24 }}
    className={`p-5 rounded-2xl bg-gradient-to-br ${glow} backdrop-blur-xl border shadow-lg flex flex-col justify-between gap-2.5`}
  >
    <div className="flex items-center justify-between">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">{label}</span>
      {Icon && (
        <div className="w-8 h-8 rounded-xl bg-slate-950/60 border border-white/10 flex items-center justify-center">
          <Icon className={`w-4 h-4 ${accent}`} />
        </div>
      )}
    </div>
    <div className="text-2xl sm:text-3xl font-black tracking-tight font-mono tabular-nums text-white">
      {value}
    </div>
    {sub && <span className="text-[11px] text-slate-400">{sub}</span>}
  </motion.div>
);

export const SkeletonBlock = ({ className = 'h-24' }) => (
  <div className={`rounded-2xl bg-slate-900/60 border border-white/10 animate-pulse ${className}`} />
);

export const EmptyState = ({ icon: Icon, title, description, action }) => (
  <div className="rounded-2xl bg-slate-900/50 border border-white/10 p-8 text-center space-y-2.5">
    {Icon && (
      <div className="w-11 h-11 rounded-xl bg-cyan-500/10 border border-cyan-400/25 flex items-center justify-center mx-auto text-cyan-300">
        <Icon className="w-5 h-5" />
      </div>
    )}
    <p className="text-sm font-bold text-slate-100">{title}</p>
    {description && <p className="text-xs text-slate-400 max-w-md mx-auto">{description}</p>}
    {action && <div className="pt-2">{action}</div>}
  </div>
);
