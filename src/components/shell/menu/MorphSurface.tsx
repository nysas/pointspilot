import { motion } from 'motion/react';

/**
 * The Menu button's fill in the morphing style: it shares a layoutId with the panel, so the panel
 * swells out of the button and shrinks back into it. Lives in the lazy menu chunk with `motion`;
 * until that chunk arrives the header draws a plain span in its place.
 */
export function MorphSurface({ className }: { className?: string }) {
  return (
    <motion.span
      layoutId="menu-surface"
      className={className}
      transition={{ type: 'spring', stiffness: 420, damping: 36 }}
      style={{ borderRadius: 2 }}
    />
  );
}
