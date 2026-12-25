"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SPECIALTIES } from "@/lib/data";
import { notify, updateState } from "@/lib/store";
import { isValidEmail, uid } from "@/lib/utils";

// Cadastro de paciente ou profissional. Profissional entra como "aguardando
// aprovação" e só aparece para agendamento após o admin aprovar (/admin).
export default function Cadastrar() {
  const router = useRouter();
  const [kind, setKind] = useState<"patient" | "professional">("patient");
  const [form, setForm] = useState({ name: "", email: "", password: "", specialtyId: "clinica-geral", council: "" });
  const [error, setError] = useState("");
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (form.name.trim().length < 3) return setError("Informe seu nome completo.");
    if (!isValidEmail(form.email)) return setError("Informe um e-mail válido.");
    if (form.password.length < 6) return setError("A senha precisa ter pelo menos 6 caracteres.");
    if (kind === "professional" && form.council.trim().length < 5) return setError("Informe seu registro profissional (ex.: CRM-SP 123.456).");

    if (kind === "professional") {
      const spec = SPECIALTIES.find((s) => s.id === form.specialtyId)!;
      updateState((s) => ({
        ...s,
        user: { id: uid("usr"), name: form.name, email: form.email, role: "professional" },
        professionals: [...s.professionals, {
          id: uid("prof"), name: form.name, specialtyId: form.specialtyId, council: form.council,
          bio: "Profissional recém-cadastrado no Connect Med.", rating: 5, reviews: 0,
          priceCents: spec.priceCents, approved: false, online: false,
          nextSlots: ["09:00", "10:30", "14:00", "15:30", "17:00"],
        }],
      }));
      notify("Cadastro em análise", "Seu perfil profissional aguarda aprovação do administrador.", "/profissional");
      router.push("/profissional");
    } else {
      updateState((s) => ({ ...s, user: { id: uid("usr"), name: form.name, email: form.email, role: "patient" } }));
      notify("Conta criada 🎉", "Agora você já pode agendar sua primeira consulta.", "/agendar");
      router.push("/paciente");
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
            <input className="input" value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="Seu nome" /></div>
          <div><label className="label">E-mail</label>
            <input className="input" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} placeholder="voce@email.com" /></div>
          <div><label className="label">Senha</label>
            <input className="input" type="password" value={form.password} onChange={(e) => set("password", e.target.value)} placeholder="Mínimo 6 caracteres" /></div>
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
          <button className="btn w-full">{kind === "professional" ? "Cadastrar e enviar para análise" : "Criar conta grátis"}</button>
        </form>
        <p className="text-sm text-center mt-6">Já tem conta? <Link href="/entrar" className="text-brand font-semibold">Entrar</Link></p>
      </div>
    </div>
  );
}
