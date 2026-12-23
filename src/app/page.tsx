import Link from "next/link";
import { ProfessionalCard, SpecialtyCard } from "@/components/Cards";
import { PROFESSIONALS, SPECIALTIES } from "@/lib/data";

// Landing page: proposta de valor, especialidades, como funciona e profissionais em destaque.
export default function Home() {
  const featured = PROFESSIONALS.filter((p) => p.approved).slice(0, 3);
  return (
    <div>
      <section className="grid md:grid-cols-2 gap-10 items-center py-14">
        <div>
          <span className="chip">● Profissionais online agora</span>
          <h1 className="text-4xl md:text-5xl font-extrabold leading-tight mt-4">
            Consulta médica online, <span className="text-brand">sem fila e sem sair de casa.</span>
          </h1>
          <p className="text-lg text-slate-600 mt-4">
            Agende com médicos, psicólogos, nutricionistas e mais. Pagamento por Pix ou cartão,
            receita digital e prontuário guardado no seu painel.
          </p>
          <div className="flex flex-wrap gap-3 mt-7">
            <Link href="/agendar" className="btn text-base">Agendar consulta</Link>
            <Link href="/pronto-atendimento" className="btn-ghost text-base">⚡ Pronto atendimento</Link>
          </div>
          <ul className="flex flex-wrap gap-x-6 gap-y-2 mt-7 text-sm text-slate-600">
            <li>✓ Registro profissional verificado</li>
            <li>✓ Sigilo e LGPD</li>
            <li>✓ Receita digital</li>
          </ul>
        </div>
        <div className="card !p-8 bg-gradient-to-br from-brand to-violet-500 text-white">
          <p className="text-violet-200 text-sm font-semibold">COMO FUNCIONA</p>
          <ol className="grid gap-5 mt-4">
            {[
              ["1", "Escolha a especialidade", "Veja profissionais, avaliações e preços transparentes."],
              ["2", "Agende e pague", "Horário que cabe no seu dia, Pix ou cartão."],
              ["3", "Entre na sala de vídeo", "Atendimento pelo celular ou computador, com receita digital ao final."],
            ].map(([n, t, d]) => (
              <li key={n} className="flex gap-4">
                <span className="grid place-items-center size-10 shrink-0 rounded-full bg-white/20 font-display font-extrabold">{n}</span>
                <span><strong className="block">{t}</strong><span className="text-violet-100 text-sm">{d}</span></span>
              </li>
            ))}
          </ol>
          <Link href="/especialidades" className="inline-flex mt-7 rounded-full bg-white text-brand-dark font-semibold px-6 py-3 hover:bg-violet-50">Ver especialidades →</Link>
        </div>
      </section>

      <section className="py-8">
        <div className="flex items-end justify-between gap-4">
          <h2 className="text-2xl md:text-3xl font-extrabold">Especialidades</h2>
          <Link href="/especialidades" className="text-brand font-semibold text-sm">Ver todas →</Link>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
          {SPECIALTIES.slice(0, 8).map((s) => <SpecialtyCard key={s.id} s={s} />)}
        </div>
      </section>

      <section className="py-8">
        <h2 className="text-2xl md:text-3xl font-extrabold">Profissionais em destaque</h2>
        <div className="grid md:grid-cols-3 gap-4 mt-6">
          {featured.map((p) => <ProfessionalCard key={p.id} p={p} />)}
        </div>
      </section>

      <section className="card my-10 grid md:grid-cols-3 gap-6 text-center">
        {[["+40", "especialidades e áreas de saúde"], ["4,9/5", "avaliação média dos pacientes"], ["24h", "pronto atendimento todos os dias"]].map(([n, d]) => (
          <div key={d}><p className="font-display text-3xl font-extrabold text-brand">{n}</p><p className="text-sm text-slate-600 mt-1">{d}</p></div>
        ))}
      </section>
    </div>
  );
}
