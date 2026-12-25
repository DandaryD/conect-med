"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SPECIALTIES } from "@/lib/data";
import { fetchProfile, panelHrefFor, userFromProfile } from "@/lib/profile";
import { updateState } from "@/lib/store";
import { getSupabase, supabaseConfigured } from "@/lib/supabase";
import { isValidEmail, uid } from "@/lib/utils";

// Cadastro real pelo Supabase Auth em produção. O banco cria o perfil por
// trigger e aceita somente paciente/profissional pendente — nunca admin.
// Sem Supabase, cadastro demo local rotulado.
export default function Cadastrar() {
  const router = useRouter();
  const [kind, setKind] = useState<"patient" | "professional">("patient");
  const [form, setForm] = useState({ name: "", email: "", password: "", specialtyId: "clinica-geral", council: "" });
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setInfo("");
    if (form.name.trim().length < 3) return setError("Informe seu nome completo.");
    if (!isValidEmail(form.email)) return setError("Informe um e-mail válido.");
    if (form.password.length < 8) return setError("A senha precisa ter pelo menos 8 caracteres.");
    if (kind === "professional" && form.council.trim().length < 5) {
      return setError("Informe seu registro profissional (ex.: CRM-SP 123.456).");
    }
    const spec = SPECIALTIES.find((s) => s.id === form.specialtyId)!;

    if (!supabaseConfigured) {
      if (kind === "professional") {
        updateState((s) => ({
          ...s,
          user: { id: uid("usr"), name: form.name, email: form.email, role: "professional" },
          notifications: [],
          professionals: [...s.professionals, {
            id: uid("prof"), name: form.name, email: form.email, specialtyId: form.specialtyId,
            council: form.council, bio: "Profissional recém-cadastrado no Connect Med.",
            rating: 5, reviews: 0, priceCents: spec.priceCents, approved: false,
            online: false, nextSlots: ["09:00", "10:30", "14:00", "15:30", "17:00"],
          }],
        }));
        router.replace("/profissional");
      } else {
        updateState((s) => ({ ...s, user: { id: uid("usr"), name: form.name, email: form.email, role: "patient" }, notifications: [] }));
        router.replace("/paciente");
      }
      return;
    }

    const sb = getSupabase();
    if (!sb) return setError("Cadastro indisponível no momento.");
    setBusy(true);
    const { data, error: signUpError } = await sb.auth.signUp({
      email: form.email,
      password: form.password,
      options: {
        emailRedirectTo: `${window.location.origin}/entrar`,
        data: {
          name: form.name.trim(),
          requested_role: kind,
          specialty_id: kind === "professional" ? form.specialtyId : null,
          council: kind === "professional" ? form.council.trim() : null,
          price_cents: kind === "professional" ? spec.priceCents : null,
        },
      },
    });
    if (signUpError || !data.user) {
      setBusy(false);
      return setError("Não foi possível criar a conta. Confira os dados ou tente entrar.");
    }
    if (!data.session) {
      setBusy(false);
      setInfo("Conta criada. Confirme o e-mail recebido e depois entre no Connect Med.");
      return;
    }
    try {
      const profile = await fetchProfile(sb as never, data.user.id, form.email);
      if (!profile) throw new Error("perfil ausente");
      const user = userFromProfile(data.user.id, form.email, profile);
      updateState((s) => ({ ...s, user, notifications: [] }));
      router.replace(panelHrefFor(user.role));
      router.refresh();
    } catch {
      await sb.auth.signOut();
      setError("Conta criada, mas o perfil ainda não foi liberado. Confirme o e-mail e tente entrar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-lg mx-auto py-14">
      <div className="card">
        <h1 className="text-2xl font-extrabold">Criar conta</h1>
        <div className="grid grid-cols-2 gap-2 mt-5 p-1.5 rounded-full bg-brand-soft">
          {([["patient", "🧑 Sou paciente"], ["professional", "🩺 Sou profissional"]] as const).map(([k, label]) => (
            <button key={k} onClick={() => setKind(k)}
              className={`rounded-full py-2.5 text-sm font-semibold cursor-pointer transition ${kind === k ? "bg-brand text-white" : "text-brand-dark"}`}>{label}</button>
          ))}
        </div>
        <form className="grid gap-4 mt-6" onSubmit={submit}>
          <div><label className="label">Nome completo</label>
            <input className="input" autoComplete="name" value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="Seu nome" /></div>
          <div><label className="label">E-mail</label>
            <input className="input" type="email" autoComplete="email" value={form.email} onChange={(e) => set("email", e.target.value)} placeholder="voce@email.com" /></div>
          <div><label className="label">Senha</label>
            <input className="input" type="password" autoComplete="new-password" value={form.password} onChange={(e) => set("password", e.target.value)} placeholder="Mínimo 8 caracteres" /></div>
          {kind === "professional" && (
            <>
              <div><label className="label">Especialidade</label>
                <select className="input" value={form.specialtyId} onChange={(e) => set("specialtyId", e.target.value)}>
                  {SPECIALTIES.map((s) => <option key={s.id} value={s.id}>{s.icon} {s.name}</option>)}
                </select></div>
              <div><label className="label">Registro profissional</label>
                <input className="input" value={form.council} onChange={(e) => set("council", e.target.value)} placeholder="Ex.: CRM-SP 123.456 / CRP 06/123.456" />
                <p className="text-xs text-slate-500 mt-1.5">Seu perfil passa por verificação antes de aparecer para pacientes.</p></div>
            </>
          )}
          {error && <p className="text-sm text-red-600 bg-red-50 rounded-2xl px-4 py-2.5">{error}</p>}
          {info && <p className="text-sm text-emerald-700 bg-emerald-50 rounded-2xl px-4 py-2.5">{info}</p>}
          <button className="btn w-full" disabled={busy}>{kind === "professional" ? "Cadastrar e enviar para análise" : "Criar conta grátis"}</button>
        </form>
        <p className="text-sm text-center mt-6">Já tem conta? <Link href="/entrar" className="text-brand font-semibold">Entrar</Link></p>
      </div>
    </div>
  );
}
