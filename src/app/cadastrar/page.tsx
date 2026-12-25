import Link from "next/link";
import Icon from "@/components/Icon";

// Entrada do cadastro: cada perfil tem sua própria tela e seus dados.
export default function Cadastrar() {
  return (
    <div className="mx-auto max-w-3xl py-14">
      <div className="text-center">
        <h1 className="text-3xl font-extrabold">Criar conta</h1>
        <p className="mt-2 text-slate-600">Escolha como você vai usar o Connect Med.</p>
      </div>
      <div className="mt-8 grid gap-5 sm:grid-cols-2">
        <Link href="/cadastrar/paciente" className="card block transition hover:-translate-y-0.5 hover:border-brand">
          <span className="text-[#6e25d4]"><Icon name="user" className="size-10" /></span>
          <h2 className="mt-4 text-2xl font-extrabold">Sou paciente</h2>
          <p className="mt-2 text-slate-600">Cadastre-se e entre direto, sem aprovação, para agendar e fazer consultas.</p>
          <span className="btn mt-6">Cadastrar como paciente</span>
        </Link>
        <Link href="/cadastrar/profissional" className="card block transition hover:-translate-y-0.5 hover:border-brand">
          <span className="text-[#6e25d4]"><Icon name="stethoscope" className="size-10" /></span>
          <h2 className="mt-4 text-2xl font-extrabold">Sou profissional</h2>
          <p className="mt-2 text-slate-600">Envie seus dados e registro profissional para aprovação e acompanhe o status na sua tela.</p>
          <span className="btn mt-6">Cadastrar como profissional</span>
        </Link>
      </div>
      <p className="mt-7 text-center text-sm">Já tem conta? <Link href="/entrar" className="font-semibold text-brand">Entrar</Link></p>
    </div>
  );
}
