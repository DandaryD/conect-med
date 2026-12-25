"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { professionalSpecialtyNames } from "@/lib/data";
import { professionalStatusInfo } from "@/lib/registration";
import { fetchMyAppointments } from "@/lib/appointments";
import { bookingStateLabel, canProfessionalAccept, isPaymentCleared } from "@/lib/booking";
import type { Appointment } from "@/lib/types";
import { updateState, useDemoState } from "@/lib/store";
import { getSupabase, supabaseConfigured } from "@/lib/supabase";
import type { Professional } from "@/lib/types";
import { formatBRL, formatDateBR, splitPayment, STATUS_LABEL } from "@/lib/utils";

// Painel do profissional: status de aprovação sempre visível. Agenda,
// atendimento, prontuário e receita só depois de aprovado pela administração.
export default function Profissional() {
  const state = useDemoState();
  const [remoteMe, setRemoteMe] = useState<Professional | null>(null);
  const [loadingRemote, setLoadingRemote] = useState(supabaseConfigured);
  const [remoteError, setRemoteError] = useState("");

  useEffect(() => {
    if (!supabaseConfigured) return;
    let active = true;
    (async () => {
      const sb = getSupabase();
      if (!sb) { if (active) { setRemoteError("Não foi possível carregar seu cadastro."); setLoadingRemote(false); } return; }
      const { data: auth } = await sb.auth.getUser();
      if (!auth.user) { if (active) { setRemoteError("Entre com sua conta de profissional."); setLoadingRemote(false); } return; }
      const [{ data: row, error }, { data: profile }] = await Promise.all([
        sb.from("professionals").select("*").eq("user_id", auth.user.id).maybeSingle(),
        sb.from("users").select("name,email,phone").eq("id", auth.user.id).maybeSingle(),
      ]);
      if (!active) return;
      if (error || !row) {
        setRemoteError("Cadastro profissional ainda não encontrado para esta conta.");
      } else {
        setRemoteMe({
          id: row.id,
          name: profile?.name ?? auth.user.email?.split("@")[0] ?? "Profissional",
          email: profile?.email ?? auth.user.email,
          phone: profile?.phone ?? undefined,
          specialtyId: row.specialty_id,
          specialtyIds: Array.isArray(row.specialty_ids) && row.specialty_ids.length ? row.specialty_ids : [row.specialty_id].filter(Boolean),
          council: row.council || [row.council_type, row.council_state, row.council_number].filter(Boolean).join(" "),
          bio: row.bio ?? "",
          rating: Number(row.rating ?? 0),
          reviews: Number(row.reviews ?? 0),
          priceCents: Number(row.price_cents ?? 0),
          approved: Boolean(row.approved),
          online: Boolean(row.online),
          nextSlots: [],
          category: row.category ?? undefined,
          status: row.status ?? (row.approved ? "approved" : "pending"),
          createdAt: row.created_at,
          modalities: ["video", "chat"],
          reviewNote: row.review_note ?? undefined,
        });
      }
      setLoadingRemote(false);
    })();
    return () => { active = false; };
  }, []);

  // Somente o próprio profissional: nunca cai para o primeiro da lista.
  const localMe = state.user?.role === "professional"
    ? state.professionals.find((p) => p.email === state.user!.email || p.name === state.user!.name)
    : undefined;
  const me = supabaseConfigured ? remoteMe ?? undefined : localMe;
  const statusInfo = me ? professionalStatusInfo(me.status, me.approved) : null;
  const [remoteAppointments, setRemoteAppointments] = useState<Appointment[]>([]);
  const [respondError, setRespondError] = useState("");
  useEffect(() => {
    if (!supabaseConfigured || !me?.approved) return;
    let active = true;
    const load = () => fetchMyAppointments()
      .then((rows) => { if (active) setRemoteAppointments(rows); })
      .catch(() => {});
    load();
    const t = setInterval(load, 10000);
    return () => { active = false; clearInterval(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.id, me?.approved]);
  const mine = supabaseConfigured
    ? remoteAppointments
    : me ? state.appointments.filter((a) => a.professionalId === me.id) : [];
  const urgentWaiting = mine.filter((a) => canProfessionalAccept(a.kind, a.status, a.paymentStatus));

  async function respondUrgent(id: string, accept: boolean) {
    setRespondError("");
    if (supabaseConfigured) {
      const sb = getSupabase();
      const { error } = sb
        ? await sb.rpc("professional_respond_urgent", { p_appointment_id: id, p_accept: accept })
        : { error: new Error("sem sessão") };
      if (error) { setRespondError(error.message); return; }
      setRemoteAppointments((rows) => rows.map((a) => a.id === id
        ? { ...a, status: accept ? "in_progress" : "cancelled" } : a));
      return;
    }
    updateState((st) => ({ ...st, appointments: st.appointments.map((a) => a.id === id
      ? { ...a, status: accept ? "in_progress" : "cancelled" } : a) }));
  }
  const [selectedId, setSelectedId] = useState("");
  const selected = mine.find((a) => a.id === selectedId) ?? mine[0];
  const [record, setRecord] = useState("");
  const [prescription, setPrescription] = useState("");
  const earned = state.payments
    .filter((p) => p.status === "paid" && mine.some((a) => a.id === p.appointmentId))
    .reduce((sum, p) => sum + splitPayment(p.amountCents).professionalCents, 0);

  if (!me) {
    return (
      <div className="py-12">
        <div className="card max-w-xl">
          <h1 className="text-2xl font-extrabold">Painel do profissional</h1>
          <p className="text-slate-600 mt-2">
            {loadingRemote ? "Carregando seu cadastro e o status de aprovação…" : remoteError || "Entre com sua conta de profissional para acompanhar sua aprovação."}
          </p>
          {!loadingRemote && <Link href="/entrar" className="btn mt-5">Entrar</Link>}
        </div>
      </div>
    );
  }

  // Antes da aprovação, a tela mostra somente o andamento do cadastro.
  if (!statusInfo?.approved) {
    return (
      <div className="py-12">
        <div className="card max-w-3xl">
          <p className="text-sm font-bold uppercase tracking-wider text-brand">Status de aprovação</p>
          <h1 className="mt-2 text-3xl font-extrabold">{me.name}</h1>
          <p className="mt-1 text-slate-600">
            {[me.category, professionalSpecialtyNames(me), me.council].filter(Boolean).join(" · ")}
          </p>
          <div className="mt-6 rounded-3xl bg-amber-50 px-5 py-4 text-amber-900">
            <strong className="text-lg">⏳ {statusInfo?.label}</strong>
            <p className="mt-1 text-sm">{statusInfo?.description}</p>
            {me.reviewNote && <p className="mt-3 text-sm"><strong>Observação da administração:</strong> {me.reviewNote}</p>}
          </div>
          <dl className="mt-6 grid gap-4 text-sm sm:grid-cols-2">
            <div><dt className="font-bold">E-mail</dt><dd className="text-slate-600">{me.email ?? "—"}</dd></div>
            <div><dt className="font-bold">Telefone / WhatsApp</dt><dd className="text-slate-600">{me.phone ?? "—"}</dd></div>
            <div><dt className="font-bold">Modalidades</dt><dd className="text-slate-600">Videochamada e chat</dd></div>
            <div><dt className="font-bold">Cadastro enviado em</dt><dd className="text-slate-600">{me.createdAt ? new Date(me.createdAt).toLocaleString("pt-BR") : "—"}</dd></div>
          </dl>
          <p className="mt-6 text-sm text-slate-500">Você pode sair e voltar quando quiser para conferir esta tela. Agenda e atendimentos aparecem aqui somente depois da aprovação.</p>
        </div>
      </div>
    );
  }

  function saveClinical() {
    if (!selected) return;
    updateState((s) => ({
      ...s,
      appointments: s.appointments.map((a) => a.id === selected.id
        ? { ...a, record: record || a.record, prescription: prescription || a.prescription, status: "completed" }
        : a),
    }));
  }

  return (
    <div className="py-12">
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex-1">
          <h1 className="text-3xl font-extrabold">{me.name}</h1>
          <p className="text-slate-600 mt-1">{professionalSpecialtyNames(me)} · {me.council} · ⭐ {me.rating.toFixed(1).replace(".", ",")} ({me.reviews})</p>
        </div>
        <span className="chip !bg-emerald-100 !text-emerald-800">✓ {statusInfo.label}</span>
        <button className="btn-ghost !py-2.5 text-sm" onClick={async () => {
          const online = !me.online;
          if (supabaseConfigured) {
            const sb = getSupabase();
            const { error } = sb
              ? await sb.from("professionals").update({ online }).eq("id", me.id)
              : { error: new Error("indisponível") };
            if (!error) setRemoteMe((current) => current ? { ...current, online } : current);
          } else {
            updateState((s) => ({ ...s, professionals: s.professionals.map((p) => p.id === me.id ? { ...p, online } : p) }));
          }
        }}>
          {me.online ? "🟢 Online — ficar offline" : "⚪ Offline — ficar online"}
        </button>
      </div>

      <div className="grid sm:grid-cols-3 gap-4 mt-8">
        {[["Consultas na agenda", String(mine.length)], ["Concluídas", String(mine.filter((a) => a.status === "completed").length)], ["A receber (líquido)", formatBRL(earned)]].map(([label, value]) => (
          <div key={label} className="card !p-5"><p className="text-sm text-slate-500">{label}</p><p className="font-display text-2xl font-extrabold text-brand mt-1">{value}</p></div>
        ))}
      </div>

      {urgentWaiting.length > 0 && (
        <section className="card mt-8 !border-emerald-200 bg-emerald-50/60">
          <h2 className="text-xl font-extrabold">⚡ Consulta agora aguardando você ({urgentWaiting.length})</h2>
          <p className="text-sm text-slate-600 mt-1">Pagamento confirmado ou consulta de teste liberada. Aceite para iniciar o atendimento.</p>
          {respondError && <p className="text-sm text-red-600 mt-3">{respondError}</p>}
          <div className="grid gap-3 mt-4">
            {urgentWaiting.map((a) => (
              <article key={a.id} className="card !p-5 flex flex-wrap items-center gap-3">
                <div className="flex-1 min-w-48">
                  <strong>{a.patientName}</strong>
                  <p className="text-sm text-slate-600">{a.reason || "Consulta agora"} · {bookingStateLabel(a.kind, a.status, a.paymentStatus)}</p>
                </div>
                <button className="btn !py-2.5 text-sm" onClick={() => respondUrgent(a.id, true)}>Aceitar consulta</button>
                <button className="btn-ghost !py-2.5 text-sm !text-red-600 !border-red-200" onClick={() => respondUrgent(a.id, false)}>Recusar</button>
              </article>
            ))}
          </div>
        </section>
      )}

      <div className="grid lg:grid-cols-2 gap-6 mt-8 items-start">
        <section>
          <h2 className="text-xl font-extrabold">Minha agenda</h2>
          <div className="grid gap-3 mt-4">
            {mine.map((a) => (
              <article key={a.id} className={`card !p-5 cursor-pointer transition ${selected?.id === a.id ? "!border-brand ring-4 ring-violet-100" : ""}`} onClick={() => { setSelectedId(a.id); setRecord(a.record ?? ""); setPrescription(a.prescription ?? ""); }}>
                <div className="flex items-start gap-3">
                  <div className="flex-1">
                    <strong>{a.patientName}</strong>
                    <p className="text-sm text-slate-600">{formatDateBR(a.date)} às {a.time} · {a.reason}</p>
                  </div>
                  <span className="chip">{supabaseConfigured ? bookingStateLabel(a.kind, a.status, a.paymentStatus) : STATUS_LABEL[a.status]}</span>
                </div>
                {a.status !== "completed" && a.status !== "cancelled" && (!supabaseConfigured || isPaymentCleared(a.paymentStatus)) && (
                  <Link href={`/consulta/${a.id}`} className="btn !py-2 text-sm mt-3" onClick={(e) => e.stopPropagation()}>🎥 Iniciar atendimento</Link>
                )}
              </article>
            ))}
            {mine.length === 0 && <div className="card text-slate-600">Nenhuma consulta na sua agenda ainda.</div>}
          </div>
        </section>

        <section className="card">
          <h2 className="text-xl font-extrabold">Prontuário e receita</h2>
          {selected ? (
            <>
              <p className="text-sm text-slate-600 mt-1">Paciente: <strong>{selected.patientName}</strong> · {formatDateBR(selected.date)} às {selected.time}</p>
              <div className="mt-5"><label className="label">Evolução / prontuário (sigiloso)</label>
                <textarea className="input" rows={4} value={record} onChange={(e) => setRecord(e.target.value)} placeholder="Queixa, exame, hipótese diagnóstica, conduta…" /></div>
              <div className="mt-4"><label className="label">Receita digital</label>
                <textarea className="input" rows={3} value={prescription} onChange={(e) => setPrescription(e.target.value)} placeholder={"Ex.: Dipirona 500mg — 1 comprimido de 6/6h por 3 dias"} /></div>
              <div className="flex flex-wrap gap-2.5 mt-5">
                <button className="btn !py-2.5 text-sm" onClick={saveClinical}>Salvar e concluir consulta</button>
                <button className="btn-ghost !py-2.5 text-sm" onClick={() => window.print()}>🖨️ Imprimir / salvar PDF</button>
              </div>

              {/* Documento imprimível (receita) — CSS @media print mostra só esta área */}
              <div className="print-area card !shadow-none mt-6">
                <p className="font-display font-extrabold text-lg">Connect <span className="text-brand">Med</span> <span className="text-sm font-sans font-medium text-slate-500">· Receita digital</span></p>
                <hr className="border-violet-100 my-4" />
                <p className="text-sm"><strong>Paciente:</strong> {selected.patientName}<br />
                <strong>Profissional:</strong> {me.name} — {me.council}<br />
                <strong>Data:</strong> {formatDateBR(selected.date)} às {selected.time}</p>
                <p className="mt-4 whitespace-pre-line min-h-16">{prescription || selected.prescription || "— receita a preencher —"}</p>
                <p className="text-xs text-slate-400 mt-8">Documento gerado eletronicamente pelo Connect Med. Assinatura digital do profissional conforme ICP-Brasil em produção.</p>
              </div>
            </>
          ) : <p className="text-slate-500 mt-3">Selecione uma consulta da agenda.</p>}
        </section>
      </div>
    </div>
  );
}
