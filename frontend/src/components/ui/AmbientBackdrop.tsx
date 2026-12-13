import { useEffect, useRef } from "react";

interface VantaEffect {
  destroy: () => void;
}

/**
 * Ambient WebGL backdrop (Vanta.js FOG) with StrictMode-safe cleanup
 * and automatic static gradient fallback for prefers-reduced-motion.
 */
export function AmbientBackdrop() {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReducedMotion) return;

    let effect: VantaEffect | null = null;
    let active = true;

    Promise.all([import("three"), import("vanta/dist/vanta.fog.min")])
      .then(([THREE, mod]) => {
        if (!active || !containerRef.current) return;
        const FOG = mod.default as (opts: Record<string, unknown>) => VantaEffect;
        try {
          effect = FOG({
            el: containerRef.current,
            THREE,
            mouseControls: false,
            touchControls: false,
            gyroControls: false,
            minHeight: 200.0,
            minWidth: 200.0,
            highlightColor: 0x0ea5e9,
            midtoneColor: 0x0f172a,
            lowlightColor: 0x070b12,
            baseColor: 0x070b12,
            blurFactor: 0.72,
            speed: 0.7,
            zoom: 1.1,
          });
        } catch {
          // Gracefully keep static CSS gradient if WebGL is unavailable
        }
      })
      .catch(() => {
        // Ignore dynamic chunk load error and keep CSS fallback
      });

    return () => {
      active = false;
      if (effect) {
        try {
          effect.destroy();
        } catch {
          // Ignore double-destroy during rapid unmount
        }
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 opacity-60"
      style={{
        background:
          "radial-gradient(ellipse 80% 50% at 20% 0%, rgba(14, 165, 233, 0.14), transparent 60%), #070b12",
      }}
    />
  );
}
