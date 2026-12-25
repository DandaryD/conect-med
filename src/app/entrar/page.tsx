"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { notify, updateState } from "@/lib/store";
import { getSupabase, supabaseConfigured } from "@/lib/supabase";
import { fetchProfile, panelHrefFor, userFromProfile } from "@/lib/profile";
import type { Role } from "@/lib/types";
import { isValidEmail, uid } from "@/lib/utils";

// Login real pelo Supabase Auth quando configurado: o papel vem da tabela
// public.users (admin/professional/patient). Sem Supabase, modo demo.
const DEMO: { role: Role; label: string; name: string; email: string; href: string }[] = [
  { role: "patient", label: "🧑 Entrar como paciente demo", name: "Paciente Demo", email: "paciente@demo.com", href: "/paciente" },
  { role: "professional", label: "🩺 Entrar como profissional demo", name: "Dra. Ana Ribeiro", email: "ana@demo.com", href: "/profissional" },
  { role: "admin", label: "🛡️ Entrar como administrador demo", name: "Admin Connect Med", email: "admin@demo.com", href: "/admin" },
];

export default function Entrar() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  function login(id: string, name: string, mail: string, role: Role) {
    updateState((s) => ({ ...s, user: { id, name, email: mail, role } }));
    notify("Login realizado", `Você entrou como ${name}.`);
    router.push(panelHrefFor(role));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setInfo("");
    if (!isValidEmail(email)) return setError("Informe um e-mail válido.");
    if (password.length < 6) return setError("A senha precisa ter pelo menos 6 caracteres.");
    const supabase = getSupabase();
    if (!supabase) return login(uid("usr"), email.split("@")[0], email, "patient");
    setBusy(true);
    const { data, error: authError } = await supabase.auth.signInWithPassword({ email, password });
    if (authError || !data.user) { setBusy(false); return setError("E-mail ou senha inválidos."); }
    // Papel e nome vêm do perfil (RPC my_profile -> tabela por id/e-mail).
    // Erro de leitura NÃO vira paciente: mostra o erro e não entra.
    try {
      const profile = await fetchProfile(supabase as never, data.user.id, email);
      setBusy(false);
      if (!profile) return login(data.user.id, email.split("@")[0], email, "patient");
      const user = userFromProfile(data.user.id, email, profile);
      updateState((s) => ({ ...s, user }));
      notify("Login realizado", `Você entrou como ${user.name}.`);
      router.push(panelHrefFor(user.role));
    } catch {
      setBusy(false);
      setError("Login aceito, mas não foi possível ler seu perfil. Tente novamente.");
    }
  }

  async function forgot() {
    setError(""); setInfo("");
    if (!isValidEmail(email)) return setError("Informe seu e-mail acima para recuperar a conta.");
    const supabase = getSupabase();
    if (!supabase) return setError("Recuperação disponível com o Supabase ligado.");
    setBusy(true);
    await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/redefinir-senha` });
    setBusy(false);
    setInfo("Se a conta existir, enviamos um link para definir uma nova senha.");
  }

  return (
    <div className="max-w-md mx-auto py-14">
      <div className="card">
        <h1 className="text-2xl font-extrabold">Entrar no Connect <span className="text-brand">Med</span></h1>
        <p className="text-sm text-slate-600 mt-1">Acesse suas consultas, receitas e prontuário.</p>
        <form className="grid gap-4 mt-6" onSubmit={submit}>
          <div><label className="label" htmlFor="email">E-mail</label>
            <input id="email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@email.com" /></div>
          <div><label className="label" htmlFor="senha">Senha</label>
            <input id="senha" className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" /></div>
          {error && <p className="text-sm text-red-600 bg-red-50 rounded-2xl px-4 py-2.5">{error}</p>}
          {info && <p className="text-sm text-emerald-700 bg-emerald-50 rounded-2xl px-4 py-2.5">{info}</p>}
          <button className="btn w-full" disabled={busy}>Entrar</button>
          <button type="button" className="text-sm text-brand font-semibold" onClick={forgot} disabled={busy}>Esqueci minha senha</button>
        </form>
        {!supabaseConfigured && <>
          <div className="flex items-center gap-3 my-6 text-xs text-slate-400"><span className="h-px bg-violet-100 flex-1" />MODO DEMO<span className="h-px bg-violet-100 flex-1" /></div>
          <div className="grid gap-2.5">
            {DEMO.map((d) => (
              <button key={d.role} className="btn-ghost w-full" onClick={() => login(uid("usr"), d.name, d.email, d.role)}>{d.label}</button>
            ))}
          </div>
        </>}
        <p className="text-sm text-center mt-6">Ainda não tem conta? <Link href="/cadastrar" className="text-brand font-semibold">Criar conta grátis</Link></p>
      </div>
    </div>
  );
}
