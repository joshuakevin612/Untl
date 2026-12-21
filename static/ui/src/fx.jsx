import React, { useEffect, useRef, useState } from 'react';

const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/**
 * Scroll engine. Elements with data-scrub get a --p (0..1) custom property each frame:
 *   data-scrub="pin"  : progress through a tall section whose child is position: sticky
 *   data-scrub="view" : 0 as the element enters the viewport, 1 as it leaves
 *   data-scrub="exit" : 0 at rest, 1 once the element has scrolled fully out the top
 * It also publishes --sy (scrollY) and --vel (scroll velocity, smoothed) on the root.
 */
export function useScrollEngine(rootRef) {
  useEffect(() => {
    let raf, last = window.scrollY, vel = 0;
    const tick = () => {
      const y = window.scrollY, vh = window.innerHeight;
      vel += ((y - last) - vel) * 0.12; last = y;
      const root = rootRef.current;
      if (root) {
        root.style.setProperty('--sy', y.toFixed(1));
        root.style.setProperty('--vel', clamp(vel / 40, -1, 1).toFixed(3));
        root.querySelectorAll('[data-scrub]').forEach((el) => {
          const r = el.getBoundingClientRect(), m = el.dataset.scrub;
          let p;
          if (m === 'pin') p = clamp(-r.top / Math.max(1, r.height - vh));
          else if (m === 'exit') p = clamp(-r.top / Math.max(1, r.height));
          else p = clamp((vh - r.top) / (vh + r.height));
          el.style.setProperty('--p', p.toFixed(4));
        });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [rootRef]);
}

/** Adds .in once the element is visible. Re-arms when it leaves so it replays on the way back. */
export function Reveal({ as: Tag = 'div', variant = 'up', delay = 0, className = '', children, ...p }) {
  const ref = useRef(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setOn(e.isIntersecting), { threshold: 0.15 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  return <Tag ref={ref} className={`rv rv-${variant} ${on ? 'in' : ''} ${className}`} style={{ '--d': `${delay}ms`, ...p.style }} {...{ ...p, style: undefined }}>{children}</Tag>;
}

/** Words that rise out of a mask, staggered. Parent needs .in (or pass `now`). */
export function SplitWords({ text, className = '', now, base = 0, step = 70 }) {
  return (
    <span className={`split ${now ? 'in' : ''} ${className}`} aria-label={text}>
      {text.split(' ').map((w, i) => (
        <span className="w" key={i} aria-hidden="true"><span className="wi" style={{ '--i': i, '--d': `${base + i * step}ms` }}>{w}&nbsp;</span></span>
      ))}
    </span>
  );
}

/** Drifting gold dust. Parallaxes with scroll and parts around the cursor. */
export function Dust({ count = 70 }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current, ctx = c.getContext('2d');
    let w, h, raf, mx = -999, my = -999;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const ps = Array.from({ length: count }, () => ({ x: Math.random(), y: Math.random(), z: 0.2 + Math.random() * 0.8, s: Math.random() * 1.6 + 0.4, t: Math.random() * 6.28 }));
    const size = () => { w = c.clientWidth; h = c.clientHeight; c.width = w * dpr; c.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    size();
    const ro = new ResizeObserver(size); ro.observe(c);
    const move = (e) => { const r = c.getBoundingClientRect(); mx = e.clientX - r.left; my = e.clientY - r.top; };
    window.addEventListener('mousemove', move);
    const still = reduced();
    const draw = (time) => {
      ctx.clearRect(0, 0, w, h);
      const sy = window.scrollY;
      if (!w || !h) { if (!still) raf = requestAnimationFrame(draw); return; }
      for (const p of ps) {
        p.t += 0.01 * p.z;
        let x = p.x * w + Math.sin(p.t) * 14 * p.z;
        let y = ((p.y * h - sy * 0.25 * p.z - time * 0.012 * p.z) % h + h) % h;
        const dx = x - mx, dy = y - my, d = Math.hypot(dx, dy) || 0.001;
        if (d < 110) { x += (dx / d) * (110 - d) * 0.35; y += (dy / d) * (110 - d) * 0.35; }
        const a = 0.25 + 0.55 * Math.abs(Math.sin(p.t * 1.7));
        const g = ctx.createRadialGradient(x, y, 0, x, y, p.s * 5 * p.z + 2);
        g.addColorStop(0, `rgba(246,224,138,${a})`); g.addColorStop(1, 'rgba(212,175,55,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, p.s * 5 * p.z + 2, 0, 6.283); ctx.fill();
      }
      if (!still) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener('mousemove', move); };
  }, [count]);
  return <canvas ref={ref} className="dust" aria-hidden="true" />;
}

/** Soft gold glow that trails the cursor, plus per-card pointer light/tilt via CSS vars. */
export function Pointer() {
  const glow = useRef(null);
  useEffect(() => {
    let tx = 0, ty = 0, x = 0, y = 0, raf;
    const move = (e) => {
      tx = e.clientX; ty = e.clientY;
      const t = e.target.closest?.('.tilt');
      if (t) {
        const r = t.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
        t.style.setProperty('--mx', `${px * 100}%`); t.style.setProperty('--my', `${py * 100}%`);
        t.style.setProperty('--ry', `${(px - 0.5) * 7}deg`); t.style.setProperty('--rx', `${(0.5 - py) * 7}deg`);
      }
    };
    const leave = (e) => { const t = e.target.closest?.('.tilt'); if (t) { t.style.setProperty('--rx', '0deg'); t.style.setProperty('--ry', '0deg'); } };
    window.addEventListener('mousemove', move); document.addEventListener('mouseout', leave);
    const loop = () => { x += (tx - x) * 0.14; y += (ty - y) * 0.14; if (glow.current) glow.current.style.transform = `translate(${x - 220}px, ${y - 220}px)`; raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('mousemove', move); document.removeEventListener('mouseout', leave); };
  }, []);
  return <div ref={glow} className="pointer-glow" aria-hidden="true" />;
}

/** Pulls its child toward the cursor. */
export function Magnetic({ children, strength = 0.28 }) {
  const ref = useRef(null);
  const move = (e) => {
    const r = ref.current.getBoundingClientRect();
    ref.current.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * strength}px, ${(e.clientY - r.top - r.height / 2) * strength}px)`;
  };
  const leave = () => { ref.current.style.transform = ''; };
  return <span ref={ref} className="magnetic" onMouseMove={move} onMouseLeave={leave}>{children}</span>;
}

export function CountUp({ to, ms = 1100 }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (reduced() || !to) { setV(to); return; }
    let raf, t0;
    const step = (t) => { t0 ??= t; const k = clamp((t - t0) / ms); setV(Math.round(to * (1 - Math.pow(1 - k, 4)))); if (k < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, ms]);
  return <>{v}</>;
}
