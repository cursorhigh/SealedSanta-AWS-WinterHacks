"use client";

import { useEffect, useRef } from "react";

// Pure CSS 3D medallion: stacked discs give the seal depth, so the hero stays lightweight
// with no WebGL bundle and no extra dependency. Pointer tilt is disabled for reduced motion.
const DEPTH_LAYERS = [14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1] as const;

export default function Seal3D() {
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const stage = stageRef.current;
    if (stage === null || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    function handleMove(event: PointerEvent) {
      if (stage === null || event.pointerType === "touch") {
        return;
      }
      const rect = stage.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width - 0.5;
      const y = (event.clientY - rect.top) / rect.height - 0.5;
      stage.style.setProperty("--ry", `${(x * 28).toFixed(2)}deg`);
      stage.style.setProperty("--rx", `${(-y * 20).toFixed(2)}deg`);
    }
    function handleLeave() {
      stage?.style.setProperty("--ry", "0deg");
      stage?.style.setProperty("--rx", "0deg");
    }
    stage.addEventListener("pointermove", handleMove);
    stage.addEventListener("pointerleave", handleLeave);
    return () => {
      stage.removeEventListener("pointermove", handleMove);
      stage.removeEventListener("pointerleave", handleLeave);
    };
  }, []);

  return (
    <div ref={stageRef} className="seal-stage" aria-hidden="true">
      <div className="seal-halo" />
      <div className="seal-float">
        <div className="seal-3d">
          {DEPTH_LAYERS.map((layer) => (
            <span
              key={layer}
              className="seal-depth"
              style={{ transform: `translateZ(-${layer * 2.8}px)` }}
            />
          ))}

          <div className="seal-face">
            <svg viewBox="0 0 360 360" className="h-full w-full" fill="none">
              <defs>
                <path id="seal-arc-top" d="M42 180a138 138 0 0 1 276 0" />
                <path id="seal-arc-bottom" d="M42 180a138 138 0 0 0 276 0" />
              </defs>

              <circle cx="180" cy="180" r="167" fill="var(--paper)" />
              <circle cx="180" cy="180" r="166" stroke="var(--ink)" strokeWidth="11" />
              <circle
                cx="180"
                cy="180"
                r="143"
                stroke="var(--ink)"
                strokeOpacity="0.22"
                strokeWidth="1.5"
                strokeDasharray="3 7"
              />

              <text
                fill="var(--ink)"
                fontFamily="var(--font-display), sans-serif"
                fontSize="22"
                fontWeight="700"
                letterSpacing="4.5"
              >
                <textPath href="#seal-arc-top" startOffset="50%" textAnchor="middle">
                  SEALED SANTA
                </textPath>
              </text>
              <text
                fill="var(--vermilion-deep)"
                fontFamily="var(--font-display), sans-serif"
                fontSize="12.5"
                fontWeight="700"
                letterSpacing="3.2"
              >
                <textPath href="#seal-arc-bottom" startOffset="50%" textAnchor="middle">
                  GIFT EXCHANGE
                </textPath>
              </text>
              <circle cx="34" cy="180" r="4" fill="var(--vermilion)" />
              <circle cx="326" cy="180" r="4" fill="var(--vermilion)" />

              <circle cx="180" cy="180" r="111" stroke="var(--ink)" strokeWidth="2.5" />
              <rect x="104" y="123" width="152" height="106" rx="4" stroke="var(--ink)" strokeWidth="6.5" />
              <path d="M104 130 180 193l76-63" stroke="var(--ink)" strokeWidth="6.5" strokeLinejoin="round" />
              <path
                d="M104 226l44-45M256 226l-44-45"
                stroke="var(--ink)"
                strokeOpacity="0.45"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </svg>
          </div>

          <div className="seal-wax">
            <span className="seal-wax-inner">
              <span className="seal-wax-letter">S</span>
            </span>
          </div>
        </div>
      </div>
      <div className="seal-shadow" />
      <p className="seal-caption">
        <span className="h-1.5 w-1.5 rounded-full bg-vermilion" aria-hidden="true" />
        Sealed for you
      </p>
    </div>
  );
}
