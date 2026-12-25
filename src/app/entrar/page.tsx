"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { updateState } from "@/lib/store";
import { getSupabase, supabaseConfigured } from "@/lib/supabase";
import { fetchProfile, userFromProfile } from "@/lib/profile";
import { safeNextPath } from "@/lib/routes";
import type { Role } from "@/lib/types";
import { isValidEmail, uid } from "@/lib/utils";

// Login real pelo Supabase Auth quando configurado: papel vem de public.users.
// Perfil ausente/inválido/suspenso encerra a sessão; nunca vira paciente.
// Sem Supabase, somente demo local rotulado.
const DEMO: { role: Role; label: string; name: string; email: string }[] = [
  { role: "patient", label: "🧑 Entrar como paciente demo", name: "Paciente Demo", email: "paciente@demo.com" },
  { role: "professional", label: "🩺 Entrar como profissional demo", name: "Dra. Ana Ribeiro", email: "ana@demo.com" },
  { role: "admin", label: "🛡️ Entrar como administrador demo", name: "Admin Connect Med", email: "admin@demo.com" },
];

export default function Entrar() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const [nextPath, setNextPath] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setNextPath(params.get("next"));
    if (params.get("erro") === "perfil") {
      setError("Sua conta não tem um perfil ativo no Connect Med. Entre novamente ou fale com o suporte.");
    } else if (params.get("erro") === "sessao") {
      setInfo("Entre para continuar na área solicitada.");
    }
    // Sessão válida já aberta não fica na tela de login.
    const sb = getSupabase();
    if (!sb) return;
    let alive = true;
    (async () => {
      const { data } = await sb.auth.getUser();
      if (!alive || !data.user?.email) return;
      try {
        const profile = await fetchProfile(sb as never, data.user.id, data.user.email);
        if (!profile) throw new Error("perfil ausente");
        const user = userFromProfile(data.user.id, data.user.email, profile);
        updateState((s) => ({ ...s, user, notifications: [] }));
        router.replace(safeNextPath(params.get("next"), user.role));
      } catch {
        await sb.auth.signOut();
        updateState((s) => ({ ...s, user: null, notifications: [] }));
        if (alive) setError("Sua conta não tem um perfil ativo no Connect Med.");
      }
    })();
    return () => { alive = false; };
  }, [router]);

  function loginDemo(name: string, mail: string, role: Role) {
    updateState((s) => ({ ...s, user: { id: uid("usr"), name, email: mail, role }, notifications: [] }));
    router.replace(safeNextPath(nextPath, role));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setInfo("");
    if (!isValidEmail(email)) return setError("Informe um e-mail válido.");
    if (password.length < 6) return setError("Informe sua senha.");
    const supabase = getSupabase();
    if (!supabase) return loginDemo(email.split("@")[0], email, "patient");
    setBusy(true);
    const { data, error: authError } = await supabase.auth.signInWithPassword({ email, password });
    if (authError || !data.user) { setBusy(false); return setError("E-mail ou senha inválidos."); }
    try {
      const profile = await fetchProfile(supabase as never, data.user.id, email);
      if (!profile) throw new Error("perfil ausente");
      const user = userFromProfile(data.user.id, email, profile);
      updateState((s) => ({ ...s, user, notifications: [] }));
      setBusy(false);
      router.replace(safeNextPath(nextPath, user.role));
      router.refresh();
    } catch {
      await supabase.auth.signOut();
      updateState((s) => ({ ...s, user: null, notifications: [] }));
      setBusy(false);
      setError("Login aceito, mas sua conta não tem um perfil ativo. Fale com o suporte.");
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
        <p className="text-sm text-slate-600 mt-1">Acesse somente a área do seu perfil.</p>
        <form className="grid gap-4 mt-6" onSubmit={submit}>
          <div><label className="label" htmlFor="email">E-mail</label>
            <input id="email" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@email.com" /></div>
          <div><label className="label" htmlFor="senha">Senha</label>
            <input id="senha" className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" /></div>
          {error && <p className="text-sm text-red-600 bg-red-50 rounded-2xl px-4 py-2.5">{error}</p>}
          {info && <p className="text-sm text-emerald-700 bg-emerald-50 rounded-2xl px-4 py-2.5">{info}</p>}
          <button className="btn w-full" disabled={busy}>Entrar</button>
          <button type="button" className="text-sm text-brand font-semibold" onClick={forgot} disabled={busy}>Esqueci minha senha</button>
        </form>
        {!supabaseConfigured && <>
          <div className="flex items-center gap-3 my-6 text-xs text-slate-400"><span className="h-px bg-violet-100 flex-1" />MODO DEMO<span className="h-px bg-violet-100 flex-1" /></div>
          <div className="grid gap-2.5">
            {DEMO.map((d) => (
              <button key={d.role} className="btn-ghost w-full" onClick={() => loginDemo(d.name, d.email, d.role)}>{d.label}</button>
            ))}
          </div>
        </>}
        <p className="text-sm text-center mt-6">Ainda não tem conta? <Link href="/cadastrar" className="text-brand font-semibold">Criar conta grátis</Link></p>
      </div>
    </div>
  );
}
