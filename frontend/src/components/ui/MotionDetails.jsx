import { useMotionPreference } from '../../context/MotionPreferences';
import { motion, useSpring } from 'framer-motion';

// Adapted from shadcn/ui Skeleton and assistant-ui/tw-shimmer for Tailwind 3.
// License notices are shipped in /motion-licenses.txt.
export function Skeleton({ className = '', ...props }) {
  return <div data-slot="skeleton" aria-hidden="true" className={'aura-skeleton ' + className} {...props} />;
}

export function Thinking({ children }) {
  return (
    <span className="aura-thinking" role="status">
      <span aria-hidden="true"><i /><i /><i /><i /><i /></span>
      <span className="aura-shimmer">{children}</span>
    </span>
  );
}

const spring = { stiffness: 105, damping: 21, mass: .75 };

export function OrbitPreview({ children }) {
  const { quiet } = useMotionPreference();
  const rotateX = useSpring(0, spring);
  const rotateY = useSpring(0, spring);
  const reset = () => { rotateX.set(0); rotateY.set(0); };
  function tilt(event) {
    if (quiet || event.pointerType !== 'mouse') return;
    const rect = event.currentTarget.getBoundingClientRect();
    rotateX.set((.5 - (event.clientY - rect.top) / rect.height) * 7);
    rotateY.set(((event.clientX - rect.left) / rect.width - .5) * 9);
  }
  return (
    <div className="aura-stage" onPointerMove={tilt} onPointerLeave={reset} onPointerCancel={reset}>
      <div className="aura-paths" aria-hidden="true"><i /><i /></div>
      <motion.div style={quiet ? {} : { rotateX, rotateY, transformPerspective: 1100 }}>
        {children}
      </motion.div>
    </div>
  );
}
