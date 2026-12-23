"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { notify, updateState } from "@/lib/store";
import type { Role } from "@/lib/types";
import { isValidEmail, uid } from "@/lib/utils";

// Login. Em modo demo, qualquer e-mail válido entra; os botões rápidos
// mostram os três painéis. Com Supabase, trocar por supabase.auth.signInWithPassword.
const DEMO: { role: Role; label: string; name: string; email: string; href: string }[] = [
  { role: "patient", label: "🧑 Entrar como paciente demo", name: "Paciente Demo", email: "paciente@demo.com", href: "/paciente" },
  { role: "professional", label: "🩺 Entrar como profissional demo", name: "Dra. Ana Ribeiro", email: "ana@demo.com", href: "/profissional" },
  { role: "admin", label: "🛡️ Entrar como administrador demo", name: "Admin conect.MED", email: "admin@demo.com", href: "/admin" },
];

export default function Entrar() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  function login(name: string, mail: string, role: Role, href: string) {
    updateState((s) => ({ ...s, user: { id: uid("usr"), name, email: mail, role } }));
    notify("Login realizado", `Você entrou como ${name}.`);
    router.push(href);
  }

  return (
    <div className="max-w-md mx-auto py-14">
      <div className="card">
        <h1 className="text-2xl font-extrabold">Entrar no conect<span className="text-brand">.MED</span></h1>
        <p className="text-sm text-slate-600 mt-1">Acesse suas consultas, receitas e prontuário.</p>
        <form className="grid gap-4 mt-6" onSubmit={(e) => {
          e.preventDefault();
          if (!isValidEmail(email)) return setError("Informe um e-mail válido.");
          if (password.length < 6) return setError("A senha precisa ter pelo menos 6 caracteres.");
          login(email.split("@")[0], email, "patient", "/paciente");
        }}>
          <div><label className="label" htmlFor="email">E-mail</label>
            <input id="email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@email.com" /></div>
          <div><label className="label" htmlFor="senha">Senha</label>
            <input id="senha" className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" /></div>
          {error && <p className="text-sm text-red-600 bg-red-50 rounded-2xl px-4 py-2.5">{error}</p>}
          <button className="btn w-full">Entrar</button>
        </form>
        <div className="flex items-center gap-3 my-6 text-xs text-slate-400"><span className="h-px bg-violet-100 flex-1" />MODO DEMO<span className="h-px bg-violet-100 flex-1" /></div>
        <div className="grid gap-2.5">
          {DEMO.map((d) => (
            <button key={d.role} className="btn-ghost w-full" onClick={() => login(d.name, d.email, d.role, d.href)}>{d.label}</button>
          ))}
        </div>
        <p className="text-sm text-center mt-6">Ainda não tem conta? <Link href="/cadastrar" className="text-brand font-semibold">Criar conta grátis</Link></p>
      </div>
    </div>
  );
}
