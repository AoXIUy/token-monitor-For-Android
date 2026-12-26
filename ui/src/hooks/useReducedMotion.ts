import { useEffect, useState } from 'react';
import { prefersReducedMotion, subscribeReducedMotion } from '../utils/motion';

/**
 * React hook tracking `(prefers-reduced-motion: reduce)` with live runtime updates.
 */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => prefersReducedMotion());

  useEffect(() => {
    setReduced(prefersReducedMotion());
    return subscribeReducedMotion(setReduced);
  }, []);

  return reduced;
}
