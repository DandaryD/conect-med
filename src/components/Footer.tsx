import Link from "next/link";
// Rodapé institucional. Em emergência, o caminho é o 192 (SAMU) — aviso obrigatório em telemedicina.
export default function Footer() {
  return (
    <footer className="border-t border-violet-100 bg-white mt-16">
      <div className="mx-auto max-w-6xl px-4 py-10 grid gap-8 md:grid-cols-3 text-sm">
        <div>
          <p className="font-display font-extrabold text-lg">conect<span className="text-brand">.MED</span></p>
          <p className="text-slate-600 mt-2">Teleconsulta com profissionais verificados, sem sair de casa. Receita digital e prontuário no seu painel.</p>
        </div>
        <nav className="grid gap-2 content-start">
          <strong>Atendimento</strong>
          <Link href="/especialidades" className="text-slate-600 hover:text-brand">Especialidades</Link>
          <Link href="/agendar" className="text-slate-600 hover:text-brand">Agendar consulta</Link>
          <Link href="/pronto-atendimento" className="text-slate-600 hover:text-brand">Pronto atendimento</Link>
          <Link href="/cadastrar" className="text-slate-600 hover:text-brand">Trabalhe conosco</Link>
        </nav>
        <div className="rounded-3xl bg-red-50 border border-red-100 p-4">
          <strong className="text-red-700">🚨 Emergência?</strong>
          <p className="text-slate-700 mt-1">Dor no peito, falta de ar intensa ou risco de vida: ligue <strong>192 (SAMU)</strong> ou procure o pronto-socorro mais próximo. Teleconsulta não substitui atendimento de emergência.</p>
        </div>
      </div>
      <p className="text-center text-xs text-slate-400 pb-6">conect.MED — plataforma original de teleconsulta. Seus dados de saúde são protegidos (LGPD).</p>
    </footer>
  );
}
