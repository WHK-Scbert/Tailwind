"use client";
// The front page hero: a black hole drawn on a canvas. Decoration only (aria-hidden), no data.
// Matter orbits in a tilted disk and slowly falls in. The far side of the disk is also drawn bent
// over the top and bottom of the hole, the way gravity bends its light, and the side moving towards
// the viewer is brighter. With reduced motion it draws one still frame.
import { useEffect, useRef } from "react";

const BG = "#05070c";
const R_MIN = 1.55; // inner edge of the disk, in hole radii
const R_MAX = 5.4;

interface Grain {
  r: number;
  a: number;
  lift: number;
  size: number;
  glow: number;
}

function grain(fresh: boolean): Grain {
  // More matter near the inner edge.
  const r = fresh ? R_MAX - Math.random() * 0.4 : R_MIN + (R_MAX - R_MIN) * Math.pow(Math.random(), 2.2);
  return { r, a: Math.random() * Math.PI * 2, lift: (Math.random() - 0.5) * 0.07, size: 0.7 + Math.random() * 1.6, glow: 0.35 + Math.random() * 0.65 };
}

/** White-hot at the inner edge, amber in the middle, indigo at the rim. */
function colour(t: number): string {
  const mix = (a: number, b: number, k: number) => Math.round(a + (b - a) * k);
  if (t < 0.4) {
    const k = t / 0.4;
    return `rgb(${mix(255, 255, k)},${mix(246, 176, k)},${mix(228, 96, k)})`;
  }
  const k = (t - 0.4) / 0.6;
  return `rgb(${mix(255, 124, k)},${mix(176, 120, k)},${mix(96, 255, k)})`;
}

export function BlackHole() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0;
    let h = 0;
    let cx = 0;
    let cy = 0;
    let R = 0;
    let grains: Grain[] = [];
    let stars: { x: number; y: number; s: number; p: number }[] = [];
    let tilt = 0.13; // how flat the disk looks: 0 is edge-on
    let wantTilt = 0.13;
    let roll = -0.12;
    let wantRoll = -0.12;
    let raf = 0;
    let seen = true;
    let last = 0;

    const resize = () => {
      const box = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = box.width;
      h = box.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cx = w / 2;
      cy = h * 0.73;
      R = Math.min(w * 0.2, h * 0.15);
      const count = Math.round(Math.min(5200, 2200 + w * 2.4));
      grains = Array.from({ length: count }, () => grain(false));
      stars = Array.from({ length: Math.round((w * h) / 5200) }, () => ({ x: Math.random() * w, y: Math.random() * h, s: Math.random() * 1.2 + 0.2, p: Math.random() * 6.28 }));
      ctx.fillStyle = BG;
      ctx.fillRect(0, 0, w, h);
    };

    const frame = (now: number) => {
      const dt = Math.min(48, now - (last || now)) / 16.7;
      last = now;
      tilt += (wantTilt - tilt) * 0.04;
      roll += (wantRoll - roll) * 0.04;
      const cosR = Math.cos(roll);
      const sinR = Math.sin(roll);

      // Fade the last frame instead of clearing it, so moving matter leaves a short trail.
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = still ? 1 : 0.32;
      ctx.fillStyle = BG;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = "#cfd6ff";
      for (const s of stars) {
        // No stars close to the hole: their light would be bent away.
        const d = Math.hypot(s.x - cx, s.y - cy);
        if (d < R * 2.1) continue;
        ctx.globalAlpha = (0.25 + 0.3 * Math.sin(now / 900 + s.p)) * Math.min(1, (d - R * 2.1) / (R * 1.5));
        ctx.fillRect(s.x, s.y, s.s, s.s);
      }

      const halo = ctx.createRadialGradient(cx, cy, R * 0.9, cx, cy, R * 4.2);
      halo.addColorStop(0, "rgba(255,170,90,0.20)");
      halo.addColorStop(0.35, "rgba(140,120,255,0.10)");
      halo.addColorStop(1, "rgba(124,140,255,0)");
      ctx.globalAlpha = 1;
      ctx.fillStyle = halo;
      ctx.fillRect(cx - R * 4.2, cy - R * 4.2, R * 8.4, R * 8.4);

      ctx.globalCompositeOperation = "lighter";
      const near: number[] = [];
      for (let i = 0; i < grains.length; i++) {
        const g = grains[i];
        if (!still) {
          g.a += (0.02 / Math.pow(g.r, 1.5)) * 2.6 * dt;
          g.r -= 0.0009 * dt * (1 + 2 / g.r);
          if (g.r < R_MIN) grains[i] = grain(true);
        }
        const t = (g.r - R_MIN) / (R_MAX - R_MIN);
        const cos = Math.cos(g.a);
        const sin = Math.sin(g.a);
        // The left side moves towards the viewer and looks brighter.
        const beam = 0.55 + 0.75 * Math.max(0, 0.5 - cos * 0.75);
        const fadeIn = Math.min(1, (1 - t) * 6) * Math.min(1, t * 9 + 0.35);
        ctx.fillStyle = colour(t);

        if (sin < 0) {
          // Far side, drawn before the hole so the hole covers it.
          const x = g.r * cos * R;
          const y = (g.r * sin * tilt + g.lift) * R;
          ctx.globalAlpha = g.glow * beam * fadeIn * 0.8;
          ctx.fillRect(cx + x * cosR - y * sinR, cy + x * sinR + y * cosR, g.size, g.size);
        } else {
          near.push(i);
        }
        // The bent image of the disk: a ring hugging the hole, thick on top and thin below.
        if (i % 2 === 0) {
          const top = sin < 0;
          const rho = R * (1.09 + (top ? 0.62 : 0.26) * Math.pow(t, 1.2));
          const squash = top ? 1 : 0.92;
          const x = rho * cos;
          const y = rho * sin * squash;
          ctx.globalAlpha = g.glow * beam * fadeIn * (top ? 0.95 : 0.5) * (1 - t * 0.5);
          ctx.fillRect(cx + x * cosR - y * sinR, cy + x * sinR + y * cosR, g.size * 0.9, g.size * 0.9);
        }
      }

      // The hole, and the thin ring of light around it.
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      const shadow = ctx.createRadialGradient(cx, cy, R * 0.86, cx, cy, R * 1.08);
      shadow.addColorStop(0, "#000");
      shadow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = shadow;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = "lighter";
      ctx.lineWidth = Math.max(1, R * 0.008);
      ctx.strokeStyle = "rgba(255,226,190,0.6)";
      ctx.shadowColor = "rgba(255,170,90,0.9)";
      ctx.shadowBlur = R * 0.16;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.035, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Near side of the disk, in front of the hole.
      for (const i of near) {
        const g = grains[i];
        const t = (g.r - R_MIN) / (R_MAX - R_MIN);
        const cos = Math.cos(g.a);
        const beam = 0.55 + 0.75 * Math.max(0, 0.5 - cos * 0.75);
        const fadeIn = Math.min(1, (1 - t) * 6) * Math.min(1, t * 9 + 0.35);
        const x = g.r * cos * R;
        const y = (g.r * Math.sin(g.a) * tilt + g.lift) * R;
        ctx.fillStyle = colour(t);
        ctx.globalAlpha = g.glow * beam * fadeIn;
        ctx.fillRect(cx + x * cosR - y * sinR, cy + x * sinR + y * cosR, g.size * 1.15, g.size * 1.15);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";

      if (!still && seen) raf = requestAnimationFrame(frame);
    };

    const start = () => {
      cancelAnimationFrame(raf);
      last = 0;
      raf = requestAnimationFrame(frame);
    };
    const onMove = (e: PointerEvent) => {
      // The disk leans a little towards the pointer.
      wantTilt = 0.13 + (e.clientY / window.innerHeight - 0.5) * 0.1;
      wantRoll = -0.12 + (e.clientX / window.innerWidth - 0.5) * 0.16;
    };
    const sizes = new ResizeObserver(() => {
      resize();
      start();
    });
    const sight = new IntersectionObserver(([entry]) => {
      // Stop drawing once the hero has scrolled out of view.
      seen = entry.isIntersecting;
      if (seen) start();
    });
    sizes.observe(canvas);
    sight.observe(canvas);
    if (!still) window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      sizes.disconnect();
      sight.disconnect();
      window.removeEventListener("pointermove", onMove);
    };
  }, []);

  return <canvas ref={ref} className="lp-hole" aria-hidden />;
}
