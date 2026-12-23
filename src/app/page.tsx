import Link from "next/link";
import { ProfessionalCard, SpecialtyCard } from "@/components/Cards";
import { PROFESSIONALS, SPECIALTIES } from "@/lib/data";

// Página principal do conect.MED.
// Estrutura inspirada nas páginas institucionais de saúde digital:
// hero grande, cartões por público, chamada para conversa, soluções,
// números, especialidades, profissionais e experiências de uso.
// Marca, textos e ilustrações são próprios do conect.MED.

const AUDIENCES = [
  {
    eyebrow: "Para pacientes",
    title: "Cuidado de saúde sem sair de casa",
    text: "Agende consultas, entre no pronto atendimento e receba receita digital com poucos toques.",
    href: "/agendar",
    tone: "from-violet-600 to-purple-500",
    icon: "🩺",
  },
  {
    eyebrow: "Para profissionais",
    title: "Sua agenda online, organizada em um só lugar",
    text: "Atenda por vídeo, registre o prontuário e acompanhe seus pacientes com segurança.",
    href: "/cadastrar",
    tone: "from-purple-700 to-fuchsia-500",
    icon: "👩‍⚕️",
  },
  {
    eyebrow: "Para empresas",
    title: "Saúde digital para o seu time",
    text: "Ofereça teleconsulta aos colaboradores e acompanhe o uso do benefício com clareza.",
    href: "/cadastrar",
    tone: "from-indigo-700 to-violet-500",
    icon: "🏢",
  },
];

const SOLUTIONS = [
  ["⚡", "Pronto atendimento", "Fila digital para falar com um profissional quando você precisa."],
  ["📅", "Consultas agendadas", "Escolha especialidade, profissional e horário que cabe no seu dia."],
  ["🧠", "Saúde mental", "Psicologia e psiquiatria online, com escuta acolhedora e sigilosa."],
  ["💊", "Receita digital", "Prescrição enviada ao final da consulta, pronta para usar."],
  ["🗂️", "Prontuário seguro", "Histórico, documentos e retornos guardados no seu painel."],
  ["🔔", "Acompanhamento", "Lembretes de consulta e notificações para não perder nenhum cuidado."],
];

const EXPERIENCES = [
  ["Consulta no intervalo do trabalho", "Agendar, pagar e entrar na sala de vídeo pelo celular, sem deslocamento e sem sala de espera cheia."],
  ["Cuidado contínuo para a família", "Pediatria, clínica geral e nutrição no mesmo lugar, com histórico organizado para cada paciente."],
  ["Terapia com constância", "Sessões recorrentes de psicologia online ajudam a manter o acompanhamento em dia, de onde estiver."],
];

export default function Home() {
  const featured = PROFESSIONALS.filter((p) => p.approved).slice(0, 3);

  return (
    <div className="pb-4">
      {/* HERO — painel grande em roxo profundo, como nas páginas institucionais do setor */}
      <section className="relative overflow-hidden rounded-[2.5rem] bg-[#2a0a5e] text-white mt-4">
        <div aria-hidden className="absolute -top-32 -right-32 size-96 rounded-full bg-violet-500/40 blur-3xl" />
        <div aria-hidden className="absolute -bottom-40 -left-24 size-96 rounded-full bg-fuchsia-500/30 blur-3xl" />
        <div className="relative grid lg:grid-cols-2 gap-10 items-center px-6 py-14 md:px-12 md:py-20">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/20 px-4 py-1.5 text-xs font-semibold">
              ● Profissionais online agora
            </span>
            <h1 className="text-4xl md:text-6xl font-extrabold leading-[1.05] mt-6">
              Conecte sua saúde a um <span className="text-violet-300">novo jeito de cuidar</span>
            </h1>
            <p className="text-lg text-violet-100 mt-5 max-w-xl">
              Teleconsulta com médicos, psicólogos, nutricionistas e outros profissionais verificados.
              Pronto atendimento, agendamento e receita digital em uma só plataforma.
            </p>
            <div className="flex flex-wrap gap-3 mt-8">
              <Link href="/agendar" className="inline-flex rounded-full bg-white text-[#2a0a5e] font-bold px-7 py-3.5 hover:bg-violet-100 transition">
                Agendar consulta
              </Link>
              <Link href="/pronto-atendimento" className="inline-flex rounded-full border border-white/40 font-semibold px-7 py-3.5 hover:bg-white/10 transition">
                ⚡ Pronto atendimento
              </Link>
            </div>
            <ul className="flex flex-wrap gap-x-6 gap-y-2 mt-8 text-sm text-violet-200">
              <li>✓ Registro profissional verificado</li>
              <li>✓ Sigilo e LGPD</li>
              <li>✓ Receita digital</li>
            </ul>
          </div>

          {/* Ilustração própria: tela de teleconsulta desenhada em CSS */}
          <div className="relative mx-auto w-full max-w-md">
            <div className="rounded-[2rem] bg-white text-ink shadow-2xl p-5 rotate-1">
              <div className="rounded-3xl bg-gradient-to-br from-violet-600 to-purple-400 text-white p-6 min-h-56 grid content-between">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="rounded-full bg-white/20 px-3 py-1">● Em consulta</span>
                  <span>12:34</span>
                </div>
                <div className="text-center py-6">
                  <div className="mx-auto grid place-items-center size-24 rounded-full bg-white/20 text-5xl">👩‍⚕️</div>
                  <p className="font-display font-bold text-lg mt-3">Dra. Ana Ribeiro</p>
                  <p className="text-violet-100 text-sm">Clínica Geral · CRM verificado</p>
                </div>
                <div className="flex justify-center gap-3 text-xl">
                  <span className="grid place-items-center size-11 rounded-full bg-white/20">🎙️</span>
                  <span className="grid place-items-center size-11 rounded-full bg-white/20">📹</span>
                  <span className="grid place-items-center size-11 rounded-full bg-red-500">📞</span>
                </div>
              </div>
              <div className="grid gap-2 mt-4 text-sm">
                <p className="rounded-2xl rounded-bl-md bg-brand-soft px-4 py-2.5 w-fit">Olá! Como você está se sentindo hoje?</p>
                <p className="rounded-2xl rounded-br-md bg-violet-600 text-white px-4 py-2.5 w-fit ml-auto">Melhor, obrigado! 🙏</p>
              </div>
            </div>
            <div className="absolute -bottom-5 -left-3 md:-left-8 rounded-2xl bg-white text-ink shadow-xl px-4 py-3 flex items-center gap-3 -rotate-2">
              <span className="grid place-items-center size-10 rounded-full bg-emerald-100 text-lg">💊</span>
              <span className="text-sm"><strong className="block">Receita digital</strong><span className="text-slate-500">enviada ao final</span></span>
            </div>
            <div className="absolute -top-4 -right-2 md:-right-6 rounded-2xl bg-white text-ink shadow-xl px-4 py-3 flex items-center gap-3 rotate-2">
              <span className="grid place-items-center size-10 rounded-full bg-violet-100 text-lg">⭐</span>
              <span className="text-sm"><strong className="block">4,9/5</strong><span className="text-slate-500">avaliação média</span></span>
            </div>
          </div>
        </div>
      </section>

      {/* PÚBLICOS — três cartões grandes, um para cada audiência */}
      <section className="grid md:grid-cols-3 gap-5 mt-6">
        {AUDIENCES.map((a) => (
          <article key={a.eyebrow} className={`rounded-[2rem] bg-gradient-to-br ${a.tone} text-white p-8 flex flex-col min-h-72 shadow-[0_18px_40px_rgba(109,40,217,0.25)]`}>
            <span className="text-4xl">{a.icon}</span>
            <p className="text-xs font-bold uppercase tracking-widest text-white/80 mt-6">{a.eyebrow}</p>
            <h2 className="text-2xl font-extrabold leading-snug mt-2">{a.title}</h2>
            <p className="text-white/85 mt-3 flex-1">{a.text}</p>
            <Link href={a.href} className="inline-flex w-fit mt-6 rounded-full bg-white text-[#2a0a5e] font-bold px-6 py-3 hover:bg-violet-50 transition">
              Saiba mais
            </Link>
          </article>
        ))}
      </section>

      {/* CHAMADA — faixa de conversa */}
      <section className="mt-6 rounded-[2rem] bg-brand-soft px-6 py-10 md:px-12 flex flex-col md:flex-row md:items-center gap-6">
        <div className="flex-1">
          <h2 className="text-2xl md:text-3xl font-extrabold">Fale com a gente e descubra!</h2>
          <p className="text-slate-600 mt-2">
            Veja como o conect.MED leva <strong>mais acesso, cuidado e resultado</strong> para você, sua família ou sua empresa.
          </p>
        </div>
        <Link href="/cadastrar" className="btn text-base shrink-0">Criar conta grátis</Link>
      </section>

      {/* SOLUÇÕES — ecossistema completo */}
      <section className="py-16">
        <p className="chip">Nossas soluções</p>
        <h2 className="text-3xl md:text-4xl font-extrabold leading-tight mt-4 max-w-3xl">
          Um ecossistema completo de promoção, prevenção e tratamento de saúde.
        </h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5 mt-10">
          {SOLUTIONS.map(([icon, title, text]) => (
            <article key={title} className="card hover:-translate-y-1 transition">
              <span className="grid place-items-center size-14 rounded-2xl bg-brand-soft text-2xl">{icon}</span>
              <h3 className="text-lg font-bold mt-4">{title}</h3>
              <p className="text-slate-600 text-sm mt-1.5">{text}</p>
            </article>
          ))}
        </div>
      </section>

      {/* NÚMEROS */}
      <section className="rounded-[2rem] bg-[#2a0a5e] text-white px-6 py-12 md:px-12 grid md:grid-cols-3 gap-8 text-center">
        {[
          ["12", "especialidades para começar"],
          ["24h", "pronto atendimento todos os dias"],
          ["4,9/5", "avaliação média dos pacientes"],
        ].map(([n, d]) => (
          <div key={d}>
            <p className="font-display text-4xl md:text-5xl font-extrabold text-violet-300">{n}</p>
            <p className="text-violet-100 mt-2">{d}</p>
          </div>
        ))}
      </section>

      {/* ESPECIALIDADES */}
      <section className="py-16">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="chip">Especialidades</p>
            <h2 className="text-3xl md:text-4xl font-extrabold mt-4">Quem cuida de você</h2>
          </div>
          <Link href="/especialidades" className="text-brand font-semibold text-sm shrink-0">Ver todas →</Link>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-8">
          {SPECIALTIES.slice(0, 8).map((s) => <SpecialtyCard key={s.id} s={s} />)}
        </div>
      </section>

      {/* PROFISSIONAIS EM DESTAQUE */}
      <section className="pb-16">
        <p className="chip">Profissionais</p>
        <h2 className="text-3xl md:text-4xl font-extrabold mt-4">Em destaque no conect.MED</h2>
        <div className="grid md:grid-cols-3 gap-4 mt-8">
          {featured.map((p) => <ProfessionalCard key={p.id} p={p} />)}
        </div>
      </section>

      {/* EXPERIÊNCIAS — cartões no espírito dos depoimentos institucionais */}
      <section className="rounded-[2rem] bg-brand-soft px-6 py-12 md:px-12">
        <p className="chip !bg-white">Quem usa, recomenda</p>
        <h2 className="text-3xl md:text-4xl font-extrabold mt-4">Cuidado que cabe na rotina</h2>
        <div className="grid md:grid-cols-3 gap-5 mt-8">
          {EXPERIENCES.map(([title, text]) => (
            <article key={title} className="card">
              <p className="text-amber-400 tracking-widest">★★★★★</p>
              <h3 className="font-bold text-lg mt-3">“{title}”</h3>
              <p className="text-slate-600 text-sm mt-2">{text}</p>
            </article>
          ))}
        </div>
      </section>

      {/* CTA FINAL */}
      <section className="relative overflow-hidden rounded-[2.5rem] bg-gradient-to-br from-violet-700 to-[#2a0a5e] text-white text-center px-6 py-16 mt-6">
        <h2 className="text-3xl md:text-5xl font-extrabold leading-tight max-w-2xl mx-auto">
          Sua próxima consulta pode ser agora.
        </h2>
        <p className="text-violet-100 mt-4">Sem fila, sem deslocamento, com profissionais verificados.</p>
        <div className="flex flex-wrap justify-center gap-3 mt-8">
          <Link href="/agendar" className="inline-flex rounded-full bg-white text-[#2a0a5e] font-bold px-7 py-3.5 hover:bg-violet-100 transition">Agendar consulta</Link>
          <Link href="/entrar" className="inline-flex rounded-full border border-white/40 font-semibold px-7 py-3.5 hover:bg-white/10 transition">Já tenho conta</Link>
        </div>
      </section>
    </div>
  );
}
