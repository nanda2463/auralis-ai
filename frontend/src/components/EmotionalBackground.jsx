import LivingEnvironmentCanvas from './LivingEnvironmentCanvas';

const EmotionalBackground = ({ children }) => {
  return (
    <div className="relative min-h-screen overflow-x-hidden">
      <LivingEnvironmentCanvas />
      <div className="relative z-10">{children}</div>
    </div>
  );
};

export default EmotionalBackground;
