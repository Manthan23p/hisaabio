import { useEffect, useRef, useState } from 'react';

const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Smoothly counts from the previous value to the new one (ease-out cubic, ~0.8s).
 * Works on integer paise and always lands exactly on the target value.
 */
export function useAnimatedNumber(target: number, duration = 800): number {
  const [value, setValue] = useState(() => (reduced() ? target : 0));
  const from = useRef(value);
  const raf = useRef(0);
  useEffect(() => {
    if (reduced()) {
      setValue(target);
      from.current = target;
      return;
    }
    const start = performance.now();
    const a = from.current;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const v = t === 1 ? target : Math.round(a + (target - a) * eased);
      from.current = v;
      setValue(v);
      if (t < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [target, duration]);
  return value;
}

export function AnimatedNumber({ value, format, className }: { value: number; format: (n: number) => string; className?: string }) {
  const v = useAnimatedNumber(value);
  return (
    <span className={className} aria-label={format(value)}>
      <span aria-hidden>{format(v)}</span>
    </span>
  );
}
