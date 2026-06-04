import React from 'react';
import { motion } from 'framer-motion';

interface GlassCardProps {
  children: React.ReactNode;
  className?: string;
  glowColor?: string;
  animate?: boolean;
  onClick?: () => void;
  style?: React.CSSProperties;
}

const GlassCard = React.memo<GlassCardProps>(function GlassCard({
  children,
  className = '',
  glowColor = 'var(--accent-primary)',
  animate = true,
  onClick,
  style,
}) {
  const baseClasses =
    'bg-glass-bg border border-glass-border rounded-card shadow-glass backdrop-blur-glass';

  const hoverAnimation = animate
    ? {
        scale: 1.015,
        boxShadow: `0 12px 40px rgba(0, 0, 0, 0.4), 0 0 12px ${glowColor}33, inset 0 0 12px ${glowColor}15`,
      }
    : undefined;

  const tapAnimation = onClick ? { scale: 0.98 } : undefined;

  return (
    <motion.div
      className={`${baseClasses} ${className}`}
      style={{ willChange: 'transform', ...style }}
      whileHover={hoverAnimation}
      whileTap={tapAnimation}
      transition={{ type: 'spring', stiffness: 300, damping: 20 }}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
    >
      {children}
    </motion.div>
  );
});

export default GlassCard;

