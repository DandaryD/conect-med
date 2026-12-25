"use client";
import { usePathname, useRouter } from "next/navigation";
import Icon from "@/components/Icon";
import {
  createContext, useCallback, useContext, useEffect, useRef, useState,
  type ReactNode,
} from "react";
import { specialtyById } from "@/lib/data";
import { getSupabase } from "@/lib/supabase";
import {
  HEARTBEAT_INTERVAL_SECONDS, REJECT_REASONS, offerSecondsLeft,
  shiftStateLabel, shouldAutoPause,
  type OfferPayload, type RejectReason, type ShiftState,
} from "@/lib/dispatch";
import {
  acceptOffer, doctorHeartbeat, fetchMyOffer, rejectOffer, setDoctorShift,
  type ShiftStatus,
} from "@/lib/dispatch-client";

// Plantão GLOBAL do profissional aprovado (montado no layout): heartbeat,
// polling de 1s da oferta e modal de alerta vivem em TODAS as telas do
// médico — trocar de seção/página nunca desmonta o plantão (antes o
// painel só existia na seção "Início": ao sair dela o heartbeat parava,
// em 90s o médico saía da fila e a janela da consulta agora não abria).
// Realtime (postgres_changes em consultation_offers) aciona a busca na
// hora; o polling de 1s é a rede de segurança se o Realtime cair.
// A fila é do banco; aqui só exibimos a oferta da vez (payload mínimo,
// sem nome/CPF/telefone do paciente antes do aceite).

interface ShiftContextValue {
  isProfessional: boolean;
  shift: ShiftStatus | null;
  state: ShiftState;
  error: string;
  busy: boolean;
  toggleShift: () => Promise<void>;
}

const ShiftContext = createContext<ShiftContextValue>({
  isProfessional: false, shift: null, state: "off", error: "", busy: false,
  toggleShift: async () => {},
});

export function ShiftProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [professionalId, setProfessionalId] = useState<string | null>(null);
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

  // Só profissional aprovado tem plantão: paciente/admin/visitante não
  // disparam heartbeat nem polling (a RPC recusaria).
  useEffect(() => {
    const sb = getSupabase();
    if (!sb) return;
    let active = true;
    const check = async () => {
      const { data: auth } = await sb.auth.getUser();
      if (!active) return;
      if (!auth.user) { setProfessionalId(null); setShift(null); setOffer(null); offerIdRef.current = null; return; }
      const { data: row } = await sb.from("professionals")
        .select("id").eq("user_id", auth.user.id)
        .eq("approved", true).eq("status", "approved").maybeSingle();
      if (active) setProfessionalId(row?.id ?? null);
    };
    void check();
    const { data } = sb.auth.onAuthStateChange(() => { void check(); });
    return () => { active = false; data.subscription.unsubscribe(); };
  }, []);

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

  const beat = useCallback(() => doctorHeartbeat()
    .then((status) => { setShift(status); setError(""); })
    .catch((e) => setError(e instanceof Error ? e.message : "Falha de conexão do plantão.")), []);

  const poll = useCallback(() => fetchMyOffer()
    .then((next) => {
      setError("");
      if (next) {
        const isNew = next.offerId !== offerIdRef.current;
        offerIdRef.current = next.offerId;
        // Mesma oferta pode virar persistente (sobrou só você) ou voltar
        // a ter prazo (outro elegível entrou): atualiza sem reiniciar o
        // som/contagem quando nada mudou.
        setOffer((current) => {
          if (current && current.offerId === next.offerId
              && current.expiresAt === next.expiresAt
              && current.isPersistent === next.isPersistent
              && current.attemptNumber === next.attemptNumber
              && current.complaintSummary === next.complaintSummary) {
            return current;
          }
          return { ...next, receivedAtMs: Date.now() };
        });
        if (isNew && typeof Notification !== "undefined" && Notification.permission === "granted" && document.hidden) {
          new Notification("Connect Med — consulta agora", {
            body: `${specialtyById(next.specialtyId)?.name ?? "Consulta"} aguardando aceite.`,
          });
        }
      } else {
        offerIdRef.current = null;
        setOffer(null);
      }
    })
    .catch((e) => setError(e instanceof Error ? e.message : "Falha ao verificar ofertas.")), []);

  // Heartbeat (10s) + polling da oferta (1s), sempre que houver médico
  // aprovado logado — independente de plantão ligado/ocupado/seção, para
  // a janela abrir em tempo real e o sweeper do banco nunca parar.
  useEffect(() => {
    if (!professionalId) return;
    void beat(); void poll();
    const hb = setInterval(() => { void beat(); }, HEARTBEAT_INTERVAL_SECONDS * 1000);
    const pl = setInterval(() => { void poll(); }, 1000);
    const wake = () => { void beat(); void poll(); };
    const onVisible = () => { if (!document.hidden) wake(); };
    window.addEventListener("focus", wake);
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(hb); clearInterval(pl);
      window.removeEventListener("focus", wake);
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [professionalId, beat, poll]);

  // Realtime: oferta nova para este médico dispara a busca imediatamente
  // (sem esperar o próximo polling). Sem publicação/Realtime, o polling
  // de 1s continua garantindo a janela.
  useEffect(() => {
    if (!professionalId) return;
    const sb = getSupabase();
    if (!sb) return;
    const channel = sb.channel(`plantao-${professionalId}`)
      .on("postgres_changes",
        { event: "*", schema: "public", table: "consultation_offers",
          filter: `professional_id=eq.${professionalId}` },
        () => { void poll(); })
      .subscribe();
    return () => { void sb.removeChannel(channel); };
  }, [professionalId, poll]);

  // Som em loop + contagem regressiva sincronizada pelo servidor.
  // Oferta persistente (único elegível) não tem contagem: o modal fica
  // aberto e o som repete mais espaçado até aceitar/recusar/cancelar.
  useEffect(() => {
    if (!offer) return;
    beep();
    const sound = setInterval(beep, offer.isPersistent ? 5000 : 1200);
    if (offer.isPersistent || !offer.expiresAt) {
      return () => { clearInterval(sound); };
    }
    const expiresAt = offer.expiresAt;
    const tick = () => setSecondsLeft(
      offerSecondsLeft(expiresAt, offer.serverNow, offer.receivedAtMs, Date.now()),
    );
    tick();
    const timer = setInterval(tick, 250);
    return () => { clearInterval(sound); clearInterval(timer); };
  }, [offer, beep]);

  // Plantão já ligado de sessão anterior: destrava o áudio no 1º toque.
  useEffect(() => {
    if (!shift?.isOnCall) return;
    const unlock = () => {
      audioRef.current ??= new AudioContext();
      void audioRef.current.resume().catch(() => undefined);
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, [shift?.isOnCall]);

  const toggleShift = useCallback(async () => {
    setError(""); setBusy(true);
    try {
      const activating = !shift?.isOnCall;
      if (activating) {
        // Permissão de áudio/notificação no próprio clique do usuário.
        audioRef.current ??= new AudioContext();
        await audioRef.current.resume().catch(() => undefined);
        if (typeof Notification !== "undefined" && Notification.permission === "default") {
          await Notification.requestPermission().catch(() => undefined);
        }
      }
      const status = await setDoctorShift(activating);
      setShift(status);
      if (!activating) { offerIdRef.current = null; setOffer(null); }
      else void poll();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível mudar o plantão.");
    } finally { setBusy(false); }
  }, [shift?.isOnCall, poll]);

  async function respond(accept: boolean, reason?: RejectReason) {
    if (!offer) return;
    setError(""); setBusy(true);
    try {
      if (accept) {
        const appointmentId = await acceptOffer(offer.offerId);
        offerIdRef.current = null; setOffer(null);
        void beat();
        router.push(`/consulta/${appointmentId}`);
        return;
      }
      await rejectOffer(offer.offerId, reason);
      offerIdRef.current = null; setOffer(null);
      if (reason === "pausa") {
        setShift((current) => current ? { ...current, isOnCall: false } : current);
      }
      void poll();
    } catch (e) {
      // Oferta expirada/alheia/já atendida: fecha e o polling traz a próxima.
      offerIdRef.current = null; setOffer(null);
      setError(e instanceof Error ? e.message : "Oferta encerrada.");
      void poll();
    } finally { setBusy(false); }
  }

  return (
    <ShiftContext.Provider value={{
      isProfessional: Boolean(professionalId), shift, state, error, busy, toggleShift,
    }}>
      {children}
      {offer && (
        <div className="fixed inset-0 z-[100] grid place-items-center bg-black/60 p-4" role="alertdialog" aria-modal="true" aria-label="Nova consulta agora">
          <div className="card bg-white border border-[#e5e7eb] w-full max-w-md !p-7 text-center">
            <p className="text-[#ce0058]"><Icon name="bolt" className="size-12" /></p>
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
            {offer.isPersistent ? (
              <>
                <p className="font-display text-3xl font-extrabold mt-5 text-brand">
                  Aguardando sua resposta
                </p>
                <p className="text-sm text-slate-600 mt-2">
                  Você é o único profissional disponível agora. Esta notificação
                  fica aberta até você aceitar, recusar ou o paciente cancelar.
                </p>
              </>
            ) : (
              <p className={`font-display text-5xl font-extrabold mt-5 ${secondsLeft <= 5 ? "text-red-600" : "text-brand"}`}>
                {secondsLeft}s
              </p>
            )}
            <p className="text-xs text-slate-400 mt-1">Dados do paciente aparecem só depois do aceite.</p>
            <button className="btn w-full mt-5 text-base" disabled={busy || (!offer.isPersistent && secondsLeft === 0)}
              onClick={() => respond(true)}>
              Aceitar consulta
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
    </ShiftContext.Provider>
  );
}

function ShiftSwitch() {
  const { shift, busy, toggleShift } = useContext(ShiftContext);
  return (
    <>
      <button
        role="switch"
        aria-checked={Boolean(shift?.isOnCall)}
        disabled={busy}
        onClick={() => { void toggleShift(); }}
        className={`relative h-9 w-16 shrink-0 rounded-full transition cursor-pointer ${shift?.isOnCall ? "bg-emerald-500" : "bg-slate-300"}`}
        aria-label="Ativar plantão"
      >
        <span className={`absolute top-1 size-7 rounded-full bg-white shadow transition-all ${shift?.isOnCall ? "left-8" : "left-1"}`} />
      </button>
      <span className="text-sm font-bold">{shift?.isOnCall ? "Plantão ativo" : "Ativar plantão"}</span>
    </>
  );
}

/** Card do plantão na tela do profissional (estado vem do provider global). */
export function ShiftCard() {
  const { shift, state, error } = useContext(ShiftContext);
  return (
    <section className="card mt-8 bg-white !border-[#e5e7eb]">
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex-1 min-w-56">
          <h2 className="text-xl font-extrabold">Plantão — consulta agora</h2>
          <p className="text-sm text-slate-600 mt-1">
            {shiftStateLabel(state)}
            {shift?.isOnCall && !shift.isBusy && " · você entra na fila das suas especialidades; cada alerta abre em qualquer tela do sistema e dura 25 segundos — se você for o único disponível, ele fica aberto até você responder ou o paciente cancelar."}
            {state === "paused_absence" && " · 3 alertas sem resposta pausaram o plantão. Ative de novo quando voltar."}
          </p>
          {error && <p className="text-sm text-red-600 mt-2">{error}</p>}
        </div>
        <ShiftSwitch />
      </div>
    </section>
  );
}

/**
 * Pílula flutuante do plantão (todas as telas do médico, exceto a sala):
 * prova visível de que o plantão segue ativo fora da seção "Início" e
 * permite ligar/desligar de qualquer lugar.
 */
export default function ShiftPanel() {
  const pathname = usePathname();
  const { isProfessional, shift, state, error } = useContext(ShiftContext);
  if (!isProfessional) return null;
  if (pathname.startsWith("/consulta") || pathname === "/entrar"
      || pathname.startsWith("/cadastrar") || pathname === "/") return null;
  return (
    <div className="rounded-full bg-white border border-[#e5e7eb] shadow-[0_1px_3px_rgba(4,30,66,0.04)] fixed bottom-4 right-4 z-[90] flex items-center gap-3 py-2 pl-4 pr-3"
      role="status" aria-label="Estado do plantão">
      <span aria-hidden className={`size-2.5 rounded-full ${shift?.isOnCall && !shift.isBusy ? "bg-emerald-500 animate-pulse" : shift?.isBusy ? "bg-amber-500" : "bg-slate-300"}`} />
      <span className="text-xs font-bold text-slate-700">
        {error ? "Plantão: reconectando…" : shiftStateLabel(state)}
      </span>
      <ShiftSwitch />
    </div>
  );
}
