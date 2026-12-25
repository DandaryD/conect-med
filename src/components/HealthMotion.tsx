"use client";
// Motores de animação do Connect Med, equivalentes aos do iTrevo e adaptados
// ao tema saúde: preloader com linha de batimento (ECG), partículas suaves
// de cuidado (pontos e cruzes médicas) em canvas, cursor com anel que vira
// cruz de cuidado sobre elementos clicáveis e parallax do hero.
// Tudo respeita prefers-reduced-motion, pausa com a aba oculta e só roda
// onde há mouse fino (desktop); no celular, nada disso pesa.
import { useEffect, useRef, useState } from "react";

export default function HealthMotion() {
  const [loading, setLoading] = useState(true);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dotRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);

  // Preloader: batimento desenhando por ~900ms e saída suave; com
  // reduced-motion, some na hora sem bloquear a leitura.
  useEffect(() => {
    const rm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = setTimeout(() => setLoading(false), rm ? 0 : 950);
    return () => clearTimeout(t);
  }, []);

  // Partículas de cuidado + cursor + parallax, num único ciclo que para
  // quando a aba some ou o mouse alcança o anel (mesma otimização do iTrevo).
  useEffect(() => {
    const fine = window.matchMedia("(hover:hover) and (pointer:fine)").matches;
    const rm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!fine || rm) return;
    const canvas = canvasRef.current, dot = dotRef.current, ring = ringRef.current;
    if (!canvas || !dot || !ring) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    document.documentElement.classList.add("health-cursor-on");

    let W = 0, H = 0;
    const resize = () => { W = canvas.width = window.innerWidth; H = canvas.height = Math.min(window.innerHeight, 900); };
    resize();
    // Partículas: pontos roxo/rosa/verde-água e cruzes médicas translúcidas,
    // subindo devagar como sinais vitais em tela de monitor.
    const parts = Array.from({ length: 42 }, () => ({
      x: Math.random(), y: Math.random(), s: 2 + Math.random() * 5,
      v: 0.00025 + Math.random() * 0.0006, cross: Math.random() < 0.3,
      c: ["110,37,212", "239,68,101", "45,212,191", "90,120,150"][Math.floor(Math.random() * 4)],
    }));
    let mx = innerWidth / 2, my = innerHeight / 2, rx = mx, ry = my, raf = 0, running = false;
    const loop = () => {
      ctx.clearRect(0, 0, W, H);
      const fade = Math.max(0, 1 - window.scrollY / 700);
      for (const p of parts) {
        p.y -= p.v; if (p.y < -0.02) { p.y = 1.02; p.x = Math.random(); }
        const x = p.x * W + Math.sin((p.y * 6) + p.s) * 14, y = p.y * H;
        ctx.fillStyle = `rgba(${p.c},${0.20 * fade})`;
        if (p.cross) { const s = p.s * 1.6; ctx.fillRect(x - s / 3, y - s, s * 0.66, s * 2); ctx.fillRect(x - s, y - s / 3, s * 2, s * 0.66); }
        else { ctx.beginPath(); ctx.arc(x, y, p.s / 2, 0, 7); ctx.fill(); }
      }
      rx += (mx - rx) * 0.16; ry += (my - ry) * 0.16;
      ring.style.transform = `translate(${rx}px,${ry}px) translate(-50%,-50%)`;
      // Parallax do hero: blobs e cartões flutuantes acompanham o mouse de leve.
      const px = (mx / innerWidth - 0.5), py = (my / innerHeight - 0.5);
      document.querySelectorAll<HTMLElement>("[data-health-parallax]").forEach((el) => {
        const d = Number(el.dataset.healthParallax || 10);
        el.style.translate = `${-px * d}px ${-py * d}px`;
      });
      if (fade > 0 || Math.abs(mx - rx) > 0.5 || Math.abs(my - ry) > 0.5) raf = requestAnimationFrame(loop);
      else running = false;
    };
    const kick = () => { if (!running && !document.hidden) { running = true; raf = requestAnimationFrame(loop); } };
    const onMove = (e: MouseEvent) => {
      mx = e.clientX; my = e.clientY;
      dot.style.transform = `translate(${mx}px,${my}px) translate(-50%,-50%)`;
      kick();
    };
    const onOver = (e: MouseEvent) => {
      const hit = (e.target as HTMLElement).closest("a,button,input,select,textarea,label,[data-cursor]");
      ring.classList.toggle("health-ring-hover", !!hit);
    };
    const onVis = () => { if (document.hidden) { cancelAnimationFrame(raf); running = false; } else kick(); };
    addEventListener("mousemove", onMove, { passive: true });
    addEventListener("mouseover", onOver, { passive: true });
    addEventListener("scroll", kick, { passive: true });
    addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onVis);
    kick();
    return () => {
      cancelAnimationFrame(raf);
      document.documentElement.classList.remove("health-cursor-on");
      removeEventListener("mousemove", onMove); removeEventListener("mouseover", onOver);
      removeEventListener("scroll", kick); removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  return (
    <>
      {loading && (
        <div className="health-loader" role="status" aria-label="Carregando o Connect Med">
          <svg viewBox="0 0 220 60" className="health-ecg" aria-hidden>
            <path d="M0 30 H55 L68 30 L78 12 L90 48 L100 30 H130 L140 18 L150 42 L158 30 H220" fill="none" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <p className="font-display font-extrabold text-[#102740]">Connect <span className="text-[#ce0058]">Med</span></p>
          <p className="text-sm text-[#5a7896]">preparando seu cuidado…</p>
        </div>
      )}
      <canvas ref={canvasRef} aria-hidden className="health-particles" />
      <div ref={dotRef} aria-hidden className="health-cursor-dot" />
      <div ref={ringRef} aria-hidden className="health-cursor-ring"><span aria-hidden>+</span></div>
    </>
  );
}
