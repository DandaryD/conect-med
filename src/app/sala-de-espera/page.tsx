"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { specialtyById } from "@/lib/data";
import { updateState, useDemoState } from "@/lib/store";
import { formatDateBR } from "@/lib/utils";
import { fetchAppointmentById } from "@/lib/appointments";
import { bookingStateLabel, isPaymentCleared } from "@/lib/booking";
import { supabaseConfigured } from "@/lib/supabase";

// Sala de espera: testa câmera/microfone e aguarda o profissional chamar.
function SalaInner() {
  const id = useSearchParams().get("consulta") ?? "";
  const state = useDemoState();
  const demoApt = state.appointments.find((a) => a.id === id && state.user?.role === "patient" && a.patientEmail === state.user.email);
  const [remoteApt, setRemoteApt] = useState<Awaited<ReturnType<typeof fetchAppointmentById>>>(null);
  const [remoteLoading, setRemoteLoading] = useState(supabaseConfigured);
  const apt = supabaseConfigured ? remoteApt ?? undefined : demoApt;
  const prof = state.professionals.find((p) => p.id === apt?.professionalId);
  const profName: string = prof?.name ?? (apt && "professionalName" in apt ? (apt.professionalName as string | undefined) : undefined) ?? "profissional";
  const [cam, setCam] = useState(false);
  const [mic, setMic] = useState(true);
  const [seconds, setSeconds] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Consulta real: carrega do banco (RLS) e acompanha o aceite do médico.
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
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => { clearInterval(t); streamRef.current?.getTracks().forEach((tr) => tr.stop()); };
  }, []);

  async function toggleCam() {
    if (cam) {
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null; setCam(false); return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: mic });
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
      setCam(true);
    } catch { setCam(false); } // sem permissão: segue com avatar
  }

  if (remoteLoading) return <p className="py-16 text-center text-slate-500">Carregando sua consulta…</p>;
  if (!apt) return <p className="py-16 text-center text-slate-500">Consulta não encontrada ou sem acesso. <Link className="text-brand font-semibold" href="/paciente">Minhas consultas</Link></p>;

  return (
    <div className="py-12 max-w-2xl mx-auto text-center">
      <span className="chip">Sala de espera</span>
      <h1 className="text-3xl font-extrabold mt-3">Quase lá, {apt.patientName.split(" ")[0]}!</h1>
      <p className="text-slate-600 mt-2">
        {specialtyById(apt.specialtyId)?.name} com <strong>{profName}</strong> · {formatDateBR(apt.date)} às {apt.time}
      </p>

      <div className="relative card !p-0 overflow-hidden mt-8 aspect-video bg-ink grid place-items-center">
        <video ref={videoRef} autoPlay muted playsInline className={`absolute inset-0 size-full object-cover ${cam ? "" : "hidden"}`} />
        {!cam && <div className="text-white"><p className="text-6xl">🎥</p><p className="text-sm text-violet-200 mt-2">Câmera desligada — teste antes de entrar</p></div>}
        <span className="absolute top-4 left-4 chip !bg-white/90">⏱ Aguardando há {String(Math.floor(seconds / 60)).padStart(2, "0")}:{String(seconds % 60).padStart(2, "0")}</span>
      </div>

      <div className="flex justify-center gap-3 mt-6">
        <button className="btn-ghost" onClick={toggleCam}>{cam ? "📷 Desligar câmera" : "📷 Testar câmera"}</button>
        <button className="btn-ghost" onClick={() => setMic((v) => !v)}>{mic ? "🎙️ Microfone ligado" : "🔇 Microfone mudo"}</button>
      </div>

      {supabaseConfigured && (
        <p className="mt-6"><span className="chip">{bookingStateLabel(apt.kind, apt.status, apt.paymentStatus)}</span></p>
      )}
      {(!supabaseConfigured || (isPaymentCleared(apt.paymentStatus) && apt.status !== "waiting")) ? (
        <Link href={`/consulta/${apt.id}`} className="btn mt-8 text-base px-10"
          onClick={() => { if (!supabaseConfigured) updateState((s) => ({ ...s, appointments: s.appointments.map((a) => a.id === apt.id ? { ...a, status: "in_progress" } : a) })); }}>
          Entrar na consulta →
        </Link>
      ) : (
        <p className="text-sm text-slate-600 mt-8">
          {isPaymentCleared(apt.paymentStatus)
            ? "Pedido enviado ao médico online. Assim que ele aceitar, o botão de entrar aparece aqui."
            : "Sua consulta está aguardando pagamento; o médico só é chamado depois da confirmação."}
        </p>
      )}
      <p className="text-sm text-slate-500 mt-4">Procure um lugar silencioso e bem iluminado. Tenha exames e receitas anteriores à mão.</p>
    </div>
  );
}

export default function SalaDeEspera() {
  return <Suspense fallback={<p className="py-16 text-center text-slate-500">Preparando sala…</p>}><SalaInner /></Suspense>;
}
