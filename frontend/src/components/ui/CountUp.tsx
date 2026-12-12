import { useEffect, useRef, useState } from "react";
import gsap from "gsap";

interface CountUpProps {
  value: number;
  decimals?: number;
  suffix?: string;
  className?: string;
}

/**
 * GSAP-eased numeric counter for route metrics.
 */
export function CountUp({
  value,
  decimals = 0,
  suffix = "",
  className = "",
}: CountUpProps) {
  const [display, setDisplay] = useState(value);
  const objRef = useRef({ val: 0 });

  useEffect(() => {
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReducedMotion) {
      setDisplay(value);
      return;
    }

    const obj = objRef.current;
    const tween = gsap.to(obj, {
      val: value,
      duration: 0.65,
      ease: "power2.out",
      onUpdate: () => setDisplay(obj.val),
    });

    return () => {
      tween.kill();
    };
  }, [value]);

  return (
    <span className={className}>
      {display.toFixed(decimals)}
      {suffix}
    </span>
  );
}
