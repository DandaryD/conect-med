"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { specialtyById } from "@/lib/data";
import {
  HEARTBEAT_INTERVAL_SECONDS, REJECT_REASONS, offerSecondsLeft,
  shiftStateLabel, shouldAutoPause,
  type OfferPayload, type RejectReason, type ShiftState,
} from "@/lib/dispatch";
import {
  acceptOffer, doctorHeartbeat, fetchMyOffer, rejectOffer, setDoctorShift,
  type ShiftStatus,
} from "@/lib/dispatch-client";
import { supabaseConfigured } from "@/lib/supabase";

// Plantão do profissional aprovado: switch, heartbeat a cada 30s e modal
// de alerta da oferta sequencial (som em loop + contagem do servidor).
// A fila é do banco; aqui só exibimos a oferta da vez (payload mínimo,
// sem nome/CPF/telefone do paciente antes do aceite).
export default function ShiftPanel() {
  const router = useRouter();
  const [shift, setShift] = useState<ShiftStatus | null>(null);
  const [offer, setOffer] = useState<(OfferPayload & { receivedAtMs: number }) | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const audioRef = useRef<AudioContext | null>(null);
  const offerIdRef = useRef<string | null>(null);

  const state: ShiftState = !shift?.isOnCall
    ? (shift && shouldAutoPause(shift.consecutiveMisses) ? "paused_absence" : "off")
    : shift.isBusy ? "busy" : "on_call";

  const beep = useCallback(() => {
    const ctx = audioRef.current;
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      gain.gain.value = 0.08;
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.35);
    } catch { /* áudio bloqueado: o modal continua visível */ }
  }, []);

  // Estado inicial + heartbeat (prova presença para a fila).
  useEffect(() => {
    if (!supabaseConfigured) return;
    let active = true;
    const beat = () => doctorHeartbeat()
      .then((status) => { if (active) setShift(status); })
      .catch(() => {});
    beat();
    const t = setInterval(beat, HEARTBEAT_INTERVAL_SECONDS * 1000);
    return () => { active = false; clearInterval(t); };
  }, []);

  // Polling curto da oferta da vez; também aciona o sweeper no banco.
  useEffect(() => {
    if (!supabaseConfigured || !shift?.isOnCall || shift.isBusy) return;
    let active = true;
    const poll = () => fetchMyOffer()
      .then((next) => {
        if (!active) return;
        if (next && next.offerId !== offerIdRef.current) {
          offerIdRef.current = next.offerId;
          setOffer({ ...next, receivedAtMs: Date.now() });
          if (typeof Notification !== "undefined" && Notification.permission === "granted" && document.hidden) {
            new Notification("Connect Med — consulta agora", {
              body: `${specialtyById(next.specialtyId)?.name ?? "Consulta"} aguardando aceite.`,
            });
          }
        } else if (!next) {
          offerIdRef.current = null;
          setOffer(null);
        }
      })
      .catch(() => {});
    poll();
    const t = setInterval(poll, 2000);
    return () => { active = false; clearInterval(t); };
  }, [shift?.isOnCall, shift?.isBusy]);

  // Som em loop + contagem regressiva sincronizada pelo servidor.
  useEffect(() => {
    if (!offer) return;
    beep();
    const sound = setInterval(beep, 1200);
    const tick = () => setSecondsLeft(
      offerSecondsLeft(offer.expiresAt, offer.serverNow, offer.receivedAtMs, Date.now()),
    );
    tick();
    const timer = setInterval(tick, 250);
    return () => { clearInterval(sound); clearInterval(timer); };
  }, [offer, beep]);

  async function toggleShift() {
    setError(""); setBusy(true);
    try {
      const activating = !shift?.isOnCall;
      if (activating) {
        // Permissão de áudio/notificação no próprio clique do usuário.
        audioRef.current ??= new AudioContext();
        await audioRef.current.resume().catch(() => {});
        if (typeof Notification !== "undefined" && Notification.permission === "default") {
          await Notification.requestPermission().catch(() => {});
        }
      }
      const status = await setDoctorShift(activating);
      setShift(status);
      if (!activating) { offerIdRef.current = null; setOffer(null); }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível mudar o plantão.");
    } finally { setBusy(false); }
  }

  async function respond(accept: boolean, reason?: RejectReason) {
    if (!offer) return;
    setError(""); setBusy(true);
    try {
      if (accept) {
        const appointmentId = await acceptOffer(offer.offerId);
        offerIdRef.current = null; setOffer(null);
        router.push(`/consulta/${appointmentId}`);
        return;
      }
      await rejectOffer(offer.offerId, reason);
      offerIdRef.current = null; setOffer(null);
      if (reason === "pausa") {
        setShift((current) => current ? { ...current, isOnCall: false } : current);
      }
    } catch (e) {
      // Oferta expirada/alheia/já atendida: fecha e o polling traz a próxima.
      offerIdRef.current = null; setOffer(null);
      setError(e instanceof Error ? e.message : "Oferta encerrada.");
    } finally { setBusy(false); }
  }

  if (!supabaseConfigured) return null;

  return (
    <section className="card mt-8 !border-violet-200">
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex-1 min-w-56">
          <h2 className="text-xl font-extrabold">Plantão — consulta agora</h2>
          <p className="text-sm text-slate-600 mt-1">
            {shiftStateLabel(state)}
            {shift?.isOnCall && !shift.isBusy && " · você entra na fila das suas especialidades; cada alerta dura 25 segundos."}
            {state === "paused_absence" && " · 3 alertas sem resposta pausaram o plantão. Ative de novo quando voltar."}
          </p>
          {error && <p className="text-sm text-red-600 mt-2">{error}</p>}
        </div>
        <button
          role="switch"
          aria-checked={Boolean(shift?.isOnCall)}
          disabled={busy || !shift}
          onClick={toggleShift}
          className={`relative h-9 w-16 shrink-0 rounded-full transition cursor-pointer ${shift?.isOnCall ? "bg-emerald-500" : "bg-slate-300"}`}
          aria-label="Ativar plantão"
        >
          <span className={`absolute top-1 size-7 rounded-full bg-white shadow transition-all ${shift?.isOnCall ? "left-8" : "left-1"}`} />
        </button>
        <span className="text-sm font-bold">{shift?.isOnCall ? "Plantão ativo" : "Ativar plantão"}</span>
      </div>

      {offer && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" role="alertdialog" aria-modal="true" aria-label="Nova consulta agora">
          <div className="card w-full max-w-md !p-7 text-center">
            <p className="text-5xl">⚡</p>
            <h3 className="text-2xl font-extrabold mt-3">Consulta agora</h3>
            <p className="text-slate-600 mt-1">
              {specialtyById(offer.specialtyId)?.name ?? offer.specialtyId}
              {" · "}tentativa {offer.attemptNumber} da fila
            </p>
            {offer.complaintSummary && (
              <p className="bg-brand-soft rounded-2xl px-4 py-3 mt-4 text-sm text-left">
                <strong>Queixa resumida:</strong> {offer.complaintSummary}
              </p>
            )}
            <p className={`font-display text-5xl font-extrabold mt-5 ${secondsLeft <= 5 ? "text-red-600" : "text-brand"}`}>
              {secondsLeft}s
            </p>
            <p className="text-xs text-slate-400 mt-1">Dados do paciente aparecem só depois do aceite.</p>
            <button className="btn w-full mt-5 text-base" disabled={busy || secondsLeft === 0}
              onClick={() => respond(true)}>
              ✅ Aceitar consulta
            </button>
            <div className="grid grid-cols-3 gap-2 mt-3">
              {REJECT_REASONS.map((reason) => (
                <button key={reason.id} disabled={busy}
                  className="btn-ghost !py-2 !px-2 text-xs !text-red-600 !border-red-200"
                  onClick={() => respond(false, reason.id)}>
                  {reason.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
