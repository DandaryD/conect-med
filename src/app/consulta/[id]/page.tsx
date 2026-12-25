"use client";
import Link from "next/link";
import { use, useEffect, useRef, useState } from "react";
import { specialtyById } from "@/lib/data";
import { updateState, useDemoState } from "@/lib/store";
import { fetchAppointmentById } from "@/lib/appointments";
import { isPaymentCleared } from "@/lib/booking";
import { supabaseConfigured } from "@/lib/supabase";
import { finishConsultation } from "@/lib/dispatch-client";

// Sala de consulta por vídeo.
// - Com NEXT_PUBLIC_LIVEKIT_URL / NEXT_PUBLIC_DAILY_DOMAIN configurados, o provedor
//   real entra aqui (token emitido por API route no servidor — ver README).
// - Sem variáveis: fallback visual com a câmera local (getUserMedia) + avatar do
//   profissional, chat e controles funcionais. Nada sai do navegador.
export default function Consulta({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const state = useDemoState();
  const found = state.appointments.find((a) => a.id === id);
  const foundProf = state.professionals.find((p) => p.id === found?.professionalId);
  const isParticipant = Boolean(found && state.user && (
    (state.user.role === "patient" && found.patientEmail === state.user.email) ||
    (state.user.role === "professional" && (foundProf?.email === state.user.email || foundProf?.name === state.user.name))
  ));
  const [remoteApt, setRemoteApt] = useState<Awaited<ReturnType<typeof fetchAppointmentById>>>(null);
  const [remoteLoading, setRemoteLoading] = useState(supabaseConfigured);
  // Em produção a consulta vem do banco (RLS de participante); o estado
  // demo só vale sem Supabase configurado.
  const apt = supabaseConfigured ? remoteApt ?? undefined : (isParticipant ? found : undefined);
  const prof = state.professionals.find((p) => p.id === apt?.professionalId);
  const profName: string = prof?.name ?? (apt && "professionalName" in apt ? (apt.professionalName as string | undefined) : undefined) ?? "Profissional";
  const [cam, setCam] = useState(false);
  const [mic, setMic] = useState(true);
  const [ended, setEnded] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [messages, setMessages] = useState<{ from: string; text: string }[]>([
    { from: "Connect Med", text: "Sala da consulta. Use o chat e ligue câmera/microfone quando estiver pronto." },
  ]);
  const [draft, setDraft] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const provider = process.env.NEXT_PUBLIC_LIVEKIT_URL ? "LiveKit" : process.env.NEXT_PUBLIC_DAILY_DOMAIN ? "Daily" : "demo (câmera local)";

  useEffect(() => {
    if (!supabaseConfigured) return;
    let active = true;
    const load = () => fetchAppointmentById(id)
      .then((row) => { if (active) { setRemoteApt(row); setRemoteLoading(false); } })
      .catch(() => { if (active) setRemoteLoading(false); });
    load();
    const t = setInterval(load, 10000);
    return () => { active = false; clearInterval(t); };
  }, [id]);

  useEffect(() => {
    if (ended) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [ended]);
  useEffect(() => () => streamRef.current?.getTracks().forEach((tr) => tr.stop()), []);

  async function toggleCam() {
    if (cam) { streamRef.current?.getTracks().forEach((tr) => tr.stop()); streamRef.current = null; setCam(false); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: mic });
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
      setCam(true);
    } catch { /* permissão negada: mantém avatar */ }
  }

  function send() {
    if (!draft.trim()) return;
    setMessages((m) => [...m, { from: "Você", text: draft.trim() }]);
    setDraft("");
    // Sem resposta automática em produção: chat real entra com o provedor de vídeo.
    if (!supabaseConfigured) {
      setTimeout(() => setMessages((m) => [...m, { from: profName, text: "Entendi. Vou registrar isso no seu prontuário." }]), 1200);
    }
  }

  function end() {
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    setEnded(true);
    if (apt && supabaseConfigured) {
      // Só o médico responsável finaliza no banco; paciente apenas sai.
      finishConsultation(apt.id).catch(() => {});
    }
    if (apt && !supabaseConfigured) {
      updateState((s) => ({ ...s, appointments: s.appointments.map((a) => a.id === apt.id ? { ...a, status: "completed" } : a) }));
    }
  }

  if (remoteLoading) return <p className="py-16 text-center text-slate-500">Carregando sua consulta…</p>;
  if (!apt) return <p className="py-16 text-center text-slate-500">Consulta não encontrada ou sem acesso. <Link className="text-brand font-semibold" href={state.user?.role === "professional" ? "/profissional" : "/paciente"}>Voltar ao painel</Link></p>;
  if (supabaseConfigured && !isPaymentCleared(apt.paymentStatus)) return (
    <p className="py-16 text-center text-slate-500">Consulta aguardando pagamento. <Link className="text-brand font-semibold" href="/paciente">Minhas consultas</Link></p>
  );
  if (supabaseConfigured && apt.kind === "urgent" && apt.status === "waiting") return (
    <p className="py-16 text-center text-slate-500">Aguardando o médico aceitar sua consulta. <Link className="text-brand font-semibold" href={`/sala-de-espera?consulta=${apt.id}`}>Voltar à sala de espera</Link></p>
  );
  if (ended) return (
    <div className="max-w-lg mx-auto py-16 text-center"><div className="card !p-10">
      <p className="text-6xl">💜</p>
      <h1 className="text-2xl font-extrabold mt-4">Consulta encerrada</h1>
      <p className="text-slate-600 mt-2">Obrigado por usar o Connect Med. Receita digital e resumo estão no seu painel.</p>
      <div className="flex gap-3 justify-center mt-7">
        <Link href="/paciente" className="btn">Ver minhas consultas</Link>
        <Link href="/agendar" className="btn-ghost">Agendar retorno</Link>
      </div>
    </div></div>
  );

  const initials = profName.replace(/^(Dra?\.?|)\s*/i, "").split(" ").map((w) => w[0]).slice(0, 2).join("");
  return (
    <div className="py-8">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl md:text-2xl font-extrabold">{specialtyById(apt.specialtyId)?.name} · {profName}</h1>
        <span className="chip">● {String(Math.floor(seconds / 60)).padStart(2, "0")}:{String(seconds % 60).padStart(2, "0")}</span>
        <span className="chip !bg-white border border-violet-200">Vídeo: {provider}</span>
      </div>

      <div className="grid lg:grid-cols-3 gap-4 mt-5">
        <div className="lg:col-span-2 relative rounded-3xl overflow-hidden bg-ink aspect-video grid place-items-center">
          {/* Profissional (remoto no provedor real; avatar no demo) */}
          <div className="text-center text-white">
            <span className="grid place-items-center size-24 mx-auto rounded-full bg-brand text-3xl font-display font-extrabold">{initials}</span>
            <p className="font-semibold mt-3">{profName}</p>
            <p className="text-sm text-violet-300">{prof?.council}</p>
          </div>
          {/* Sua câmera (picture-in-picture) */}
          <div className="absolute bottom-4 right-4 w-36 md:w-44 aspect-video rounded-2xl overflow-hidden bg-violet-950 border-2 border-white/30 grid place-items-center">
            <video ref={videoRef} autoPlay muted playsInline className={`size-full object-cover ${cam ? "" : "hidden"}`} />
            {!cam && <span className="text-white text-2xl">🧑</span>}
          </div>
          <span className="absolute top-4 left-4 chip !bg-emerald-500 !text-white">● Ao vivo</span>
        </div>

        {/* Chat da consulta */}
        <aside className="card !p-4 flex flex-col min-h-80">
          <strong className="text-sm">💬 Chat da consulta</strong>
          <div className="flex-1 overflow-auto grid gap-2.5 content-start mt-3 pr-1">
            {messages.map((m, i) => (
              <div key={i} className={`rounded-2xl px-3.5 py-2.5 text-sm max-w-[90%] ${m.from === "Você" ? "bg-brand text-white justify-self-end" : "bg-brand-soft"}`}>
                <strong className="block text-xs opacity-80">{m.from}</strong>{m.text}
              </div>
            ))}
          </div>
          <div className="flex gap-2 mt-3">
            <input className="input !py-2.5" value={draft} onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && send()} placeholder="Escreva uma mensagem…" />
            <button className="btn !px-4" onClick={send} aria-label="Enviar">➤</button>
          </div>
        </aside>
      </div>

      <div className="flex flex-wrap justify-center gap-3 mt-6">
        <button className="btn-ghost" onClick={() => setMic((v) => !v)}>{mic ? "🎙️ Mudo" : "🎙️ Ligar microfone"}</button>
        <button className="btn-ghost" onClick={toggleCam}>{cam ? "📷 Desligar câmera" : "📷 Ligar câmera"}</button>
        <button className="btn !bg-red-600 hover:!bg-red-700" onClick={end}>📞 Encerrar consulta</button>
      </div>
      <p className="text-xs text-slate-400 text-center mt-4">Motivo informado: {apt.reason}. A gravação só ocorre com consentimento, conforme a LGPD.</p>
    </div>
  );
}
