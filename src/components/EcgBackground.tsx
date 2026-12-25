"use client";

// Monitor ECG em canvas, adaptado do código enviado por Sudo: fundo
// branco do site, grade vermelha suave de papel de ECG, linha
// vermelha contínua #dc2626 com brilho, sem ponto na ponta, e
// varredura com cursor apagando à frente,
// como um aparelho de verdade. O batimento é a soma de gaussianas
// (onda P, Q, pico R, S e onda T). Sem os controles do card original:
// aqui é fundo do site inteiro, atrás do conteúdo, sem capturar clique.
// Respeita prefers-reduced-motion (traçado estático) e pausa com a
// aba oculta.
//
// Regra de Sudo: a LINHA do batimento só aparece na home e na tela de
// login. Depois do login (e em qualquer outra tela) fica só a grade
// quadriculada do CSS, sem canvas e sem animação rodando.
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { showEcgLine } from "@/lib/routes";

const LINE_COLOR = "#3b82f6";
const GLOW_COLOR = "rgba(59, 130, 246, 0.38)";

// Amostra de um batimento na fase t (0..1), igual ao código original.
function ecgSample(t: number): number {
  const p = Math.exp(-Math.pow((t - 0.14) / 0.032, 2)) * 0.14;
  const q = -Math.exp(-Math.pow((t - 0.24) / 0.012, 2)) * 0.16;
  const r = Math.exp(-Math.pow((t - 0.27) / 0.011, 2)) * 1.0;
  const s = -Math.exp(-Math.pow((t - 0.3) / 0.013, 2)) * 0.32;
  const tWave = Math.exp(-Math.pow((t - 0.54) / 0.065, 2)) * 0.24;
  return p + q + r + s + tWave;
}

export default function EcgBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pathname = usePathname();
  const animated = showEcgLine(pathname);

  useEffect(() => {
    if (!animated) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let width = 0;
    let height = 0;
    let cursorX = 0;
    let prevY = 0;
    let lastTime = performance.now();
    let raf = 0;
    let running = false;

    // Faixa do traçado: centrada na tela, altura limitada para o
    // batimento não dominar viewports altos (no card era 2:1).
    const bandHeight = () => Math.min(360, height * 0.5);
    const baseline = () => height * 0.52;

    function yAtX(x: number): number {
      const beatWidth = Math.max(180, width * 0.28);
      const phase = (((x % beatWidth) + beatWidth) % beatWidth) / beatWidth;
      const amp = bandHeight() * 0.34;
      return baseline() - ecgSample(phase) * amp;
    }

    function strokeStyle() {
      if (!ctx) return;
      ctx.strokeStyle = LINE_COLOR;
      ctx.lineWidth = 2.6;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.shadowColor = GLOW_COLOR;
      ctx.shadowBlur = 10;
    }

    // Traçado parado para quem prefere menos movimento.
    function drawStatic() {
      if (!ctx) return;
      ctx.clearRect(0, 0, width, height);
      strokeStyle();
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      for (let x = 0; x <= width; x += 2) {
        const y = yAtX(x);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    function resize() {
      if (!canvas || !ctx) return;
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cursorX = 0;
      prevY = yAtX(0);
      ctx.clearRect(0, 0, width, height);
      if (reduced.matches) drawStatic();
    }

    function frame(now: number) {
      if (!ctx) return;
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const speed = width / 3.9; // varredura completa em ~3,9s, como no original
      const nextX = cursorX + speed * dt;
      const eraseGap = 26;

      // Apaga a faixa à frente do cursor (a grade fica no CSS, atrás
      // do canvas, então não é apagada junto).
      ctx.clearRect(cursorX, 0, Math.min(eraseGap, width - cursorX), height);
      if (nextX >= width) ctx.clearRect(0, 0, eraseGap, height);

      const segments = Math.max(1, Math.ceil((nextX - cursorX) / 2));
      strokeStyle();
      ctx.beginPath();
      const startX = cursorX >= width ? 0 : cursorX;
      const startY = cursorX >= width ? yAtX(0) : prevY;
      ctx.moveTo(startX, startY);

      for (let i = 1; i <= segments; i++) {
        let x = cursorX + ((nextX - cursorX) * i) / segments;
        if (x >= width) {
          x -= width;
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(0, yAtX(0));
        }
        ctx.lineTo(x, yAtX(x));
      }
      ctx.stroke();

      cursorX = nextX >= width ? nextX - width : nextX;
      prevY = yAtX(cursorX);

      if (running) raf = requestAnimationFrame(frame);
    }

    function start() {
      if (running || reduced.matches || document.hidden) return;
      running = true;
      lastTime = performance.now();
      raf = requestAnimationFrame(frame);
    }

    function stop() {
      running = false;
      cancelAnimationFrame(raf);
    }

    function onVisibility() {
      if (document.hidden) stop();
      else start();
    }

    function onReducedChange() {
      stop();
      resize();
      start();
    }

    resize();
    start();
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onVisibility);
    reduced.addEventListener("change", onReducedChange);
    return () => {
      stop();
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
      reduced.removeEventListener("change", onReducedChange);
    };
  }, [animated]);

  return (
    <div aria-hidden className="ecg-background" data-ecg-line={animated ? "on" : "off"}>
      {animated && (
        <canvas ref={canvasRef} className="ecg-canvas" aria-label="Animação de batimento cardíaco" />
      )}
    </div>
  );
}
