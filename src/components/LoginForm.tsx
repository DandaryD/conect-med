"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { updateState } from "@/lib/store";
import { getSupabase } from "@/lib/supabase";
import { fetchProfile, userFromProfile } from "@/lib/profile";
import { ADMIN_LOGIN_PATH, CLINICAL_LOGIN_PATH, safeNextPath } from "@/lib/routes";
import { isValidEmail } from "@/lib/utils";

// Login real pelo Supabase Auth. As superfícies são separadas:
// - clinical (/entrar): somente paciente e profissional;
// - admin (/admin/entrar): somente administrador.
// Perfil da outra superfície é bloqueado e a sessão recém-aberta é encerrada.
export default function LoginForm({ audience }: { audience: "clinical" | "admin" }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const [nextPath, setNextPath] = useState<string | null>(null);
  const isAdmin = audience === "admin";
  const loginPath = isAdmin ? ADMIN_LOGIN_PATH : CLINICAL_LOGIN_PATH;

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setNextPath(params.get("next"));
    if (params.get("erro") === "perfil") {
      setError("Sua conta não tem um perfil ativo no Connect Med. Entre novamente ou fale com o suporte.");
    } else if (params.get("erro") === "sessao") {
      setInfo(isAdmin ? "Entre com uma conta administrativa para continuar." : "Entre para continuar na área solicitada.");
    }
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
        if ((user.role === "admin") !== isAdmin) {
          await sb.auth.signOut();
          updateState((s) => ({ ...s, user: null, notifications: [] }));
          if (alive) {
            setError(isAdmin
              ? "Esta entrada é somente para administradores. Pacientes e profissionais entram pela área clínica."
              : "Administradores não entram por esta tela. Use a entrada administrativa separada.");
          }
          return;
        }
        updateState((s) => ({ ...s, user, notifications: [] }));
        router.replace(safeNextPath(params.get("next"), user.role));
      } catch {
        await sb.auth.signOut();
        updateState((s) => ({ ...s, user: null, notifications: [] }));
        if (alive) setError("Sua conta não tem um perfil ativo no Connect Med.");
      }
    })();
    return () => { alive = false; };
  }, [isAdmin, router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setInfo("");
    if (!isValidEmail(email)) return setError("Informe um e-mail válido.");
    if (password.length < 6) return setError("Informe sua senha.");
    const supabase = getSupabase();
    if (!supabase) return setError("Configuração do servidor incompleta. Tente novamente mais tarde.");
    setBusy(true);
    const { data, error: authError } = await supabase.auth.signInWithPassword({ email, password });
    if (authError || !data.user) { setBusy(false); return setError("E-mail ou senha inválidos."); }
    try {
      const profile = await fetchProfile(supabase as never, data.user.id, email);
      if (!profile) throw new Error("perfil ausente");
      const user = userFromProfile(data.user.id, email, profile);
      if ((user.role === "admin") !== isAdmin) {
        await supabase.auth.signOut();
        updateState((s) => ({ ...s, user: null, notifications: [] }));
        setBusy(false);
        return setError(isAdmin
          ? "Esta entrada é somente para administradores. Pacientes e profissionais entram pela área clínica."
          : "Administradores não entram por esta tela. Use a entrada administrativa separada.");
      }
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
    if (!supabase) return setError("Configuração do servidor incompleta. Tente novamente mais tarde.");
    setBusy(true);
    await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/redefinir-senha?next=${encodeURIComponent(loginPath)}`,
    });
    setBusy(false);
    setInfo("Se a conta existir, enviamos um link para definir uma nova senha.");
  }

  return (
    <div className="max-w-md mx-auto py-14 px-4">
      <div className="card">
        <h1 className="text-2xl font-extrabold">
          {isAdmin ? <>Administração Connect <span className="text-brand">Med</span></> : <>Entrar no Connect <span className="text-brand">Med</span></>}
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          {isAdmin ? "Entrada exclusiva de administradores." : "Área de pacientes e profissionais."}
        </p>
        <form className="grid gap-4 mt-6" onSubmit={submit}>
          <div><label className="label" htmlFor="email">E-mail</label>
            <input id="email" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@email.com" /></div>
          <div><label className="label" htmlFor="senha">Senha</label>
            <input id="senha" className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" /></div>
          {error && <p className="text-sm text-red-600 bg-red-50 rounded-2xl px-4 py-2.5">{error}</p>}
          {info && <p className="text-sm text-emerald-700 bg-emerald-50 rounded-2xl px-4 py-2.5">{info}</p>}
          <button className="btn w-full" disabled={busy}>{isAdmin ? "Entrar na administração" : "Entrar"}</button>
          <button type="button" className="text-sm text-brand font-semibold" onClick={forgot} disabled={busy}>Esqueci minha senha</button>
        </form>
        {!isAdmin && (
          <p className="text-sm text-center mt-6">Ainda não tem conta? <Link href="/cadastrar" className="text-brand font-semibold">Criar conta grátis</Link></p>
        )}
      </div>
    </div>
  );
}
