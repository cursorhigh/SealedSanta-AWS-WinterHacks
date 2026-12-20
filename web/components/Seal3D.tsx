"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";

// Pure CSS 3D medallion: stacked discs give the seal depth, so the hero stays lightweight
// with no WebGL bundle and no extra dependency. Idle motion is CSS; pointer tilt is damped
// with requestAnimationFrame so entering, moving and leaving feel continuous.
const DEPTH_LAYERS = [14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1] as const;

export default function Seal3D() {
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const stage = stageRef.current;
    if (stage === null || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    let frame = 0;
    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;
    let targetGlare = 0.28;
    let currentGlare = 0.28;
    let targetGx = 0;
    let targetGy = 0;
    let currentGx = 0;
    let currentGy = 0;

    function apply() {
      if (stage === null) {
        return;
      }
      stage.style.setProperty("--rx", `${(-currentY * 18).toFixed(2)}deg`);
      stage.style.setProperty("--ry", `${(currentX * 28).toFixed(2)}deg`);
      stage.style.setProperty("--gx", `${(currentGx * 54).toFixed(1)}px`);
      stage.style.setProperty("--gy", `${(currentGy * 54).toFixed(1)}px`);
      stage.style.setProperty("--glare", currentGlare.toFixed(3));
      stage.style.setProperty("--sh-x", `${(-currentX * 10).toFixed(1)}px`);
    }

    function settled() {
      return (
        Math.abs(targetX - currentX) < 0.001 &&
        Math.abs(targetY - currentY) < 0.001 &&
        Math.abs(targetGlare - currentGlare) < 0.001 &&
        Math.abs(targetGx - currentGx) < 0.001 &&
        Math.abs(targetGy - currentGy) < 0.001
      );
    }

    function tick() {
      frame = 0;
      const ease = 0.14;
      currentX += (targetX - currentX) * ease;
      currentY += (targetY - currentY) * ease;
      currentGlare += (targetGlare - currentGlare) * ease;
      currentGx += (targetGx - currentGx) * ease;
      currentGy += (targetGy - currentGy) * ease;
      apply();
      if (!settled()) {
        frame = window.requestAnimationFrame(tick);
      }
    }

    function schedule() {
      if (frame === 0) {
        frame = window.requestAnimationFrame(tick);
      }
    }

    function handleMove(event: PointerEvent) {
      if (stage === null || event.pointerType === "touch") {
        return;
      }
      const rect = stage.getBoundingClientRect();
      const x = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width - 0.5) * 2));
      const y = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height - 0.5) * 2));
      targetX = x;
      targetY = y;
      targetGx = x;
      targetGy = y;
      targetGlare = 0.7;
      schedule();
    }

    function handleLeave() {
      targetX = 0;
      targetY = 0;
      targetGx = 0;
      targetGy = 0;
      targetGlare = 0.28;
      schedule();
    }

    stage.addEventListener("pointermove", handleMove);
    stage.addEventListener("pointerleave", handleLeave);
    return () => {
      stage.removeEventListener("pointermove", handleMove);
      stage.removeEventListener("pointerleave", handleLeave);
      if (frame !== 0) {
        window.cancelAnimationFrame(frame);
      }
    };
  }, []);

  return (
    <div ref={stageRef} className="seal-stage" aria-hidden="true">
      <div className="seal-float">
        <div className="seal-sway">
          <div className="seal-3d">
            <div className="seal-orbit" />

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
                  className="seal-svg-dash"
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
              <span className="seal-glare" />
              <span className="seal-glint" />
            </div>

            <div className="seal-santa">
              <Image
                src="/santa-seal.webp"
                alt=""
                width={768}
                height={768}
                preload
                sizes="(min-width: 640px) 132px, 30vw"
                className="h-full w-full rounded-full object-cover"
              />
            </div>
          </div>
        </div>
      </div>
      <div className="seal-shadow" />
      <p className="seal-caption">
        <span className="seal-caption-dot" aria-hidden="true" />
        Sealed for you
      </p>
    </div>
  );
}
