"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { getSupabase } from "@/lib/supabase";

// Destino do link "Esqueci minha senha" do Supabase Auth: define a nova
// senha da conta (a sessão de recuperação vem na URL, tratada pelo cliente).
export default function RedefinirSenha() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (password.length < 8) return setError("A nova senha precisa ter pelo menos 8 caracteres.");
    if (password !== confirm) return setError("As senhas não conferem.");
    const supabase = getSupabase();
    if (!supabase) return setError("Supabase não configurado.");
    setBusy(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (updateError) return setError("Link expirado ou inválido. Peça um novo em Esqueci minha senha.");
    // Volta à entrada da própria superfície (clínica ou administrativa)
    // e encerra a sessão de recuperação para exigir login novo.
    const next = new URLSearchParams(window.location.search).get("next");
    await supabase.auth.signOut();
    router.replace(next === "/admin/entrar" ? "/admin/entrar" : "/entrar");
  }

  return (
    <div className="max-w-md mx-auto py-14">
      <div className="card">
        <h1 className="text-2xl font-extrabold">Definir nova senha</h1>
        <form className="grid gap-4 mt-6" onSubmit={submit}>
          <div><label className="label" htmlFor="nova">Nova senha</label>
            <input id="nova" className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
          <div><label className="label" htmlFor="confirma">Confirmar nova senha</label>
            <input id="confirma" className="input" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></div>
          {error && <p className="text-sm text-red-600 bg-red-50 rounded-2xl px-4 py-2.5">{error}</p>}
          <button className="btn w-full" disabled={busy}>Salvar nova senha</button>
        </form>
      </div>
    </div>
  );
}
