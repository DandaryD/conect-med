"use client";
// Página principal do Connect Med — reconstruída seção a seção na mesma
// ordem, proporção e movimento da referência institucional indicada por Sudo,
// trocando marca, textos e imagens por Connect Med próprios.
import Link from "next/link";
import Icon from "@/components/Icon";
import { useEffect, useRef, useState } from "react";
import { SPECIALTIES, professionalSpecialtyNames, specialtyById } from "@/lib/data";
import { useApprovedProfessionals } from "@/lib/store";
import HealthMotion from "@/components/HealthMotion";

/* Revelação ao rolar: cada bloco entra subindo, como na referência. */
function useReveal() {
  useEffect(() => {
    const els = document.querySelectorAll(".reveal:not(.is-visible)");
    const io = new IntersectionObserver(
      (es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("is-visible"); io.unobserve(e.target); } }),
      { threshold: 0.12 },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
}

const ROTATING = ["suas consultas", "seus exames", "sua vida"];
const AUDIENCES = [
  { eyebrow: "Para empregadores", title: "O benefício de saúde que o RH consegue medir", text: "Melhor experiência para colaboradores e eficiência de verdade para a gestão.", grad: "from-[#6e25d4] to-[#8e64fc]", icon: "building" },
  { eyebrow: "Para operadoras", title: "Lidere a transformação digital na saúde", text: "Menos sinistralidade, mais satisfação e vantagem competitiva para o seu portfólio.", grad: "from-[#102740] to-[#1f3c59]", icon: "shield" },
  { eyebrow: "Para parceiros", title: "Agregue valor às suas ofertas com a nossa inteligência", text: "Ideal para corretoras, revendedoras, cartões de saúde ou benefícios.", grad: "from-[#501c96] to-[#dc224f]", icon: "handshake" },
];
const RESOURCES = [
  ["stethoscope", "Cuidado completo", "Especialidades médicas disponíveis para agendar ainda hoje."],
  ["brain", "Cuidado multidisciplinar", "Psicólogos, nutricionistas, enfermeiros e mais, no mesmo lugar."],
  ["user", "Equipe capacitada", "Profissionais treinados para o atendimento online."],
  ["phone", "Tecnologia própria", "Plataforma segura, amigável e sempre atualizada."],
  ["bot", "Inteligência artificial", "Assistente que ajuda a organizar sintomas, exames e rotina."],
  ["microscope", "Rigor científico", "Protocolos próprios com resultados acompanhados de perto."],
  ["pill", "Programa de benefícios", "Medicamentos e exames por menos, ou até de graça."],
];
const SOLUTIONS = [
  ["Hospital digital Connect Med", "Jornadas de saúde contínuas, com a melhor experiência para pacientes e eficiência para empresas.", "hospital"],
  ["Pronto atendimento", "Atendimento ágil de demanda espontânea, disponível 24h por dia, 7 dias por semana.", "bolt"],
  ["Gestão populacional", "Inteligência de dados que garante visão completa do cuidado e otimização de custos.", "chart"],
  ["Atenção primária", "Linhas de cuidado especiais para pacientes crônicos, com foco em qualidade de vida.", "heart"],
  ["Saúde mental", "Psicologia e psiquiatria online integradas à jornada de cuidado.", "brain"],
];
const STORIES = [
  ["Privacidade", "Sua consulta é só sua.", "Vídeo ponto a ponto entre paciente e profissional, sem gravação e com acesso restrito aos participantes da consulta.", "lock", "Compromisso Connect Med"],
  ["Profissionais verificados", "Só atende quem foi aprovado.", "Todo profissional passa por análise da administração antes de aparecer para agendamento e pronto atendimento.", "check", "Compromisso Connect Med"],
  ["Sem sair de casa", "Consulta, chat e receita no mesmo lugar.", "Agende, entre na sala de vídeo, converse pelo chat e receba orientações e receita ao final do atendimento.", "heart", "Compromisso Connect Med"],
];
const NEWS = [
  ["Lançamento", "Pronto atendimento digital com espera média de poucos minutos", "Como organizamos a fila para o paciente falar com um profissional sem sair de casa.", "from-[#6e25d4] to-[#a98afb]"],
  ["Produto", "Receita digital e prontuário agora no mesmo painel", "Documentos, retornos e histórico organizados para paciente e profissional.", "from-[#102740] to-[#5a7896]"],
  ["Connect Med na mídia", "Saúde digital brasileira em destaque internacional", "O ecossistema de teleconsulta do país segue entre os mais reconhecidos do mundo.", "from-[#dc224f] to-[#f76e85]"],
];

/* Notebook com sequência de telas próprias do Connect Med trocando ao rolar. */
const NOTEBOOK_FRAMES = [
  ["Início", "Olá! Como podemos cuidar de você hoje?", "Pronto atendimento", "from-[#310f66] to-[#6e25d4]"],
  ["Especialidades", "Escolha a especialidade ideal para o seu momento.", "12 especialidades", "from-[#102740] to-[#5a7896]"],
  ["Agendamento", "Horários disponíveis hoje e nos próximos dias.", "Hoje · 15h30", "from-[#501c96] to-[#8e64fc]"],
  ["Sala de espera", "Teste câmera e microfone antes de entrar.", "Tudo pronto", "from-[#0f766e] to-[#2dd4bf]"],
  ["Videochamada", "Converse com o profissional sem sair de casa.", "Consulta ao vivo", "from-[#1e3a8a] to-[#60a5fa]"],
  ["Chat seguro", "Envie exames e mensagens durante o atendimento.", "Mensagem enviada", "from-[#6e25d4] to-[#dc224f]"],
  ["Receita digital", "Receba orientações e receita ao final da consulta.", "Receita disponível", "from-[#b45309] to-[#f59e0b]"],
  ["Seu histórico", "Consultas, documentos e retornos sempre à mão.", "Cuidado em dia", "from-[#065f46] to-[#34d399]"],
] as const;

function NotebookSequence() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    let ticking = false;
    const update = () => {
      ticking = false;
      const el = wrapRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const total = Math.max(1, el.offsetHeight - window.innerHeight);
      const progress = Math.min(1, Math.max(0, -rect.top / total));
      const next = Math.min(NOTEBOOK_FRAMES.length - 1, Math.floor(progress * NOTEBOOK_FRAMES.length));
      setFrame((f) => (f === next ? f : next));
    };
    const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => { window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); };
  }, []);
  const [title] = NOTEBOOK_FRAMES[frame];
  return (
    <div ref={wrapRef} className="relative mt-16 h-[280vh]" aria-label="Telas da plataforma Connect Med ao rolar a página">
      <div className="sticky top-24 md:top-28">
        <div className="mx-auto max-w-5xl">
          <div className="rounded-t-[1.8rem] md:rounded-t-[2.4rem] bg-[#102740] p-2.5 md:p-3 shadow-[0_50px_100px_-35px_rgba(4,21,38,.55)]">
            <div className="relative aspect-[1280/907] overflow-hidden rounded-t-[1.3rem] md:rounded-t-[1.9rem] bg-[#fafcff]">
              {NOTEBOOK_FRAMES.map(([t, tx, b, g], i) => (
                <div key={t} aria-hidden={i !== frame}
                  className={`absolute inset-0 bg-gradient-to-br ${g} text-white transition-opacity duration-300 ${i === frame ? "opacity-100" : "opacity-0"}`}>
                  <div className="absolute -right-24 -top-24 size-80 rounded-full bg-white/15" />
                  <div className="absolute -bottom-32 -left-20 size-96 rounded-full bg-black/15" />
                  <div className="relative flex h-full flex-col p-7 md:p-14">
                    <div className="flex items-center justify-between gap-4">
                      <span className="font-display text-lg md:text-2xl font-extrabold">Connect Med</span>
                      <span className="rounded-full glass-dark px-4 py-1.5 text-xs md:text-sm font-bold">{b}</span>
                    </div>
                    <div className="my-auto max-w-2xl">
                      <p className="text-xs md:text-sm font-bold uppercase tracking-[.3em] text-white/70">{String(i + 1).padStart(2, "0")} · {t}</p>
                      <p className="font-display mt-4 text-3xl md:text-6xl font-extrabold leading-[1.03] tracking-tight">{tx}</p>
                    </div>
                    <div className="grid grid-cols-3 gap-3 md:gap-5">
                      {["Consulta", "Documentos", "Retorno"].map((item) => (
                        <span key={item} className="rounded-2xl md:rounded-3xl glass-dark px-4 py-3 md:py-5 text-center text-xs md:text-base font-bold">{item}</span>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="mx-auto h-3 md:h-4 w-[104%] -translate-x-[2%] rounded-b-[2rem] bg-gradient-to-b from-[#cfdae5] to-[#8fa9bf] shadow-[0_25px_45px_-20px_rgba(4,21,38,.5)]" />
          <div className="mt-7 flex items-center justify-center gap-2" aria-hidden>
            {NOTEBOOK_FRAMES.map(([t], i) => (
              <span key={t} className={`h-2 w-10 origin-left rounded-full transition-[transform,opacity,background-color] duration-200 ease-out ${i === frame ? "scale-x-100 bg-[rgb(239,68,101)]" : "scale-x-[0.2] bg-[rgb(163,184,204)]"}`} />
            ))}
          </div>
          <p className="mt-3 text-center text-sm font-semibold text-[rgb(90,120,150)]">{title} · continue rolando</p>
        </div>
      </div>
    </div>
  );
}

export default function Home() {
  useReveal();
  const [word, setWord] = useState(0);
  const [solution, setSolution] = useState(0);
  const [story, setStory] = useState(0);
  const resourcesRef = useRef<HTMLDivElement>(null);

  // Avanço automático interrompível: cada troca (manual ou automática)
  // reinicia a contagem, então clique rápido nunca dessincroniza a barra
  // de progresso; aba oculta ou reduced-motion pausa tudo.
  const [tick, setTick] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setPaused(document.hidden || mq.matches);
    sync();
    document.addEventListener("visibilitychange", sync);
    mq.addEventListener("change", sync);
    return () => { document.removeEventListener("visibilitychange", sync); mq.removeEventListener("change", sync); };
  }, []);
  useEffect(() => { if (paused) return; const id = setTimeout(() => setWord((w) => (w + 1) % ROTATING.length), 2600); return () => clearTimeout(id); }, [word, paused]);
  useEffect(() => { if (paused) return; const id = setTimeout(() => setSolution((s) => (s + 1) % SOLUTIONS.length), 5000); return () => clearTimeout(id); }, [solution, tick, paused]);
  useEffect(() => { if (paused) return; const id = setTimeout(() => setStory((s) => (s + 1) % STORIES.length), 6000); return () => clearTimeout(id); }, [story, tick, paused]);
  const pickSolution = (i: number) => { setSolution(i); setTick((t) => t + 1); };
  const pickStory = (i: number) => { setStory(i); setTick((t) => t + 1); };

  // Destaque só com profissionais reais aprovados e online (banco).
  const approvedProfessionals = useApprovedProfessionals();
  const featured = approvedProfessionals.filter((p) => p.online).slice(0, 4);

  return (
    <div className="full-bleed overflow-x-clip text-[#102740]">
      <HealthMotion />
      {/* ===== HERO — título gigante com palavra girando + celular flutuante ===== */}
      <section className="relative overflow-hidden">
        <div aria-hidden data-health-parallax="18" className="blob absolute -top-40 -right-40 size-[34rem] bg-gradient-to-br from-[#ded6fe] to-[#c6b4fe] opacity-70" />
        <div aria-hidden data-health-parallax="12" className="blob absolute top-72 -left-52 size-[28rem] bg-gradient-to-br from-[#ebf1f7] to-[#cfdae5]" />
        <div className="relative mx-auto max-w-7xl px-5 md:px-10 pt-14 md:pt-24 pb-16 grid lg:grid-cols-[1.05fr_.95fr] gap-14 items-center">
          <div>
            <span className="reveal inline-flex items-center gap-2 rounded-full glass px-4 py-2 text-sm font-semibold">
              <Icon name="heart" className="size-4 text-[#6e25d4]" /> Teleconsulta com profissionais verificados
            </span>
            <h1 className="reveal reveal-d1 font-display font-extrabold tracking-tight leading-[0.98] text-[3.4rem] md:text-[5.6rem] mt-8">
              Saúde<br />que conecta<br />
              <span className="block h-[1.05em] overflow-hidden text-[#6e25d4]" style={{ perspective: 600 }}>
                <span key={word} className="rotating-word">{ROTATING[word]}</span>
              </span>
            </h1>
            <p className="reveal reveal-d2 text-lg md:text-xl text-[#5a7896] mt-7 max-w-xl leading-relaxed">
              Cuidado médico digital de qualidade, oferecido pelas melhores empresas e parceiros de saúde.
            </p>
            <div className="reveal reveal-d3 flex flex-wrap gap-4 mt-10">
              <Link href="/cadastrar/paciente" className="rounded-full bg-[#6e25d4] text-white font-bold text-lg px-9 py-4 shadow-[0_18px_40px_-10px_rgba(110,37,212,.6)] transition hover:bg-[#501c96] hover:-translate-y-0.5">Sou paciente</Link>
              <Link href="/cadastrar/profissional" className="rounded-full bg-white font-bold text-lg px-9 py-4 border-2 border-[#cfdae5] transition hover:border-[#6e25d4] hover:text-[#6e25d4] hover:-translate-y-0.5">Sou profissional</Link>
            </div>
          </div>

          {/* Celular com a tela do app, flutuando, com selos ao redor */}
          <div className="reveal reveal-d2 relative mx-auto w-full max-w-sm">
            <div className="floaty relative rounded-[3rem] bg-[#041526] p-3 shadow-[0_50px_100px_-30px_rgba(4,21,38,.55)]" style={{ "--r": "2deg" } as React.CSSProperties}>
              <div className="rounded-[2.5rem] overflow-hidden bg-[#fafcff]">
                <div className="bg-gradient-to-br from-[#310f66] to-[#6e25d4] text-white px-6 pt-8 pb-6">
                  <p className="text-sm text-white/75">Olá, como você está?</p>
                  <p className="font-display font-extrabold text-2xl mt-1">Pronto atendimento</p>
                  <span className="inline-flex mt-3 items-center gap-2 rounded-full glass-dark px-3 py-1 text-xs font-semibold"><span className="size-2 rounded-full bg-emerald-300 animate-pulse" /> Profissionais online agora</span>
                </div>
                <div className="p-5 grid gap-3">
                  {featured.length === 0 && SPECIALTIES.slice(0, 3).map((sp) => (
                    <div key={sp.id} className="flex items-center gap-3 rounded-3xl glass p-3">
                      <span className="grid place-items-center size-12 rounded-2xl bg-[#f5f3ff] text-2xl"><Icon name={sp.icon} className="size-6" /></span>
                      <span className="flex-1 min-w-0">
                        <strong className="block truncate text-sm">{sp.name}</strong>
                        <span className="text-xs text-[#5a7896]">{sp.description}</span>
                      </span>
                      <span className="rounded-full bg-[#6e25d4] text-white text-xs font-bold px-3 py-1.5">Ver</span>
                    </div>
                  ))}
                  {featured.slice(0, 3).map((p) => (
                    <div key={p.id} className="flex items-center gap-3 rounded-3xl glass p-3">
                      <span className="grid place-items-center size-12 rounded-2xl bg-[#f5f3ff] text-2xl"><Icon name={specialtyById(p.specialtyId)?.icon} className="size-6" /></span>
                      <span className="flex-1 min-w-0">
                        <strong className="block truncate text-sm">{p.name}</strong>
                        <span className="text-xs text-[#5a7896]">{professionalSpecialtyNames(p)} · Nota {p.rating.toFixed(1).replace(".", ",")}</span>
                      </span>
                      <span className="rounded-full bg-[#6e25d4] text-white text-xs font-bold px-3 py-1.5">Entrar</span>
                    </div>
                  ))}
                  <div className="rounded-3xl glass-soft p-4 text-sm flex items-center gap-3">
                    <span className="text-[#6e25d4]"><Icon name="pill" className="size-6" /></span>
                    <span><strong className="block">Receita digital</strong><span className="text-[#5a7896]">enviada ao final da consulta</span></span>
                  </div>
                </div>
              </div>
            </div>
            <div data-health-parallax="22" className="floaty absolute -left-6 md:-left-16 top-24 rounded-3xl glass px-5 py-4" style={{ "--r": "-3deg", animationDelay: ".8s" } as React.CSSProperties}>
              <p className="text-xs font-bold uppercase tracking-widest text-[#5a7896]">Consulta agora</p>
              <p className="font-display font-extrabold text-3xl text-[#6e25d4]">online</p>
            </div>
            <div data-health-parallax="16" className="floaty absolute -right-3 md:-right-12 bottom-16 rounded-3xl glass px-5 py-4 flex items-center gap-3" style={{ "--r": "3deg", animationDelay: "1.6s" } as React.CSSProperties}>
              <span className="grid place-items-center size-11 rounded-full bg-emerald-100 text-emerald-700"><Icon name="check" className="size-5" /></span>
              <span className="text-sm"><strong className="block">Consulta confirmada</strong><span className="text-[#5a7896]">hoje, às 15h30</span></span>
            </div>
          </div>
        </div>
      </section>

      {/* ===== HERO AGENDAMENTO ÁGIL — selo, título, botão e notebook ===== */}
      <section className="mx-auto max-w-7xl px-5 md:px-10 py-20 md:py-28 text-center">
        <span className="reveal inline-flex items-center justify-center rounded-[22px] border border-[rgb(163,184,204)] bg-[rgba(250,252,255,0)] px-5 py-2 text-sm font-bold uppercase tracking-[.18em] text-[rgb(90,120,150)]">
          Agendamento ágil
        </span>
        <h2 className="reveal reveal-d1 mx-auto mt-8 max-w-5xl text-center font-display text-4xl font-medium leading-[1.05] tracking-tight text-[rgb(90,120,150)] md:text-6xl">
          <strong className="font-extrabold">Nunca mais espere 2&nbsp;meses</strong> para ser atendido
        </h2>
        <p className="reveal reveal-d2 mx-auto mt-6 max-w-2xl text-center text-lg leading-relaxed text-[rgb(90,120,150)]">
          Atendimento por videochamada com profissionais capacitados, disponível em todo o Brasil pelo Connect Med.
        </p>
        <Link href="/cadastrar" className="reveal reveal-d3 mt-9 inline-flex items-center gap-3 rounded-[32px] bg-[rgb(239,68,101)] px-9 py-4 font-sora text-base font-semibold text-[rgb(250,252,255)] shadow-[0_18px_40px_-14px_rgba(185,23,66,.65)] pressable hover:bg-[rgb(220,34,79)]">
          Ativar minha conta <span aria-hidden className="text-xl leading-none">→</span>
        </Link>

        <NotebookSequence />

        <div className="grid md:grid-cols-2 gap-6 mt-20 text-left">
          <article className="reveal card-lift relative overflow-hidden rounded-[2.5rem] bg-gradient-to-br from-[#310f66]/90 via-[#501c96]/85 to-[#8149f2]/80 backdrop-blur-md border border-white/25 shadow-[0_24px_60px_-20px_rgba(80,28,150,.55)] text-white p-10 min-h-80 flex flex-col">
            <div aria-hidden className="blob absolute -right-24 -top-24 size-72 bg-white/15" />
            <p className="relative text-sm font-bold uppercase tracking-[.25em] text-white/75">Pronto atendimento digital</p>
            <p className="relative font-display font-extrabold leading-none mt-auto pt-16 text-6xl md:text-7xl">sem sair <span className="text-[#c6b4fe]">de casa</span></p>
            <p className="relative text-white/70 text-sm mt-5">A fila chama os profissionais de plantão da especialidade, um a um, até alguém aceitar.</p>
            <Link href="/pronto-atendimento" className="relative inline-flex w-fit mt-7 rounded-full bg-white text-[#310f66] font-bold px-7 py-3.5 transition hover:-translate-y-0.5">Entrar agora</Link>
          </article>
          <article className="reveal reveal-d1 card-lift relative overflow-hidden rounded-[2.5rem] glass-soft p-10 min-h-80 flex flex-col">
            <div aria-hidden className="blob absolute -right-24 -bottom-24 size-72 bg-[#cfdae5]" />
            <p className="relative text-sm font-bold uppercase tracking-[.25em] text-[#5a7896]">Teleconsultas de especialidades</p>
            <p className="relative font-display font-extrabold leading-tight mt-auto pt-16 text-4xl md:text-5xl">ainda hoje, com um encaixe,<br />ou de <span className="text-[#6e25d4]">2 a 5 dias</span></p>
            <p className="relative text-[#5a7896] text-sm mt-5">*Verifique a disponibilidade de encaixes na agenda de cada profissional.</p>
            <Link href="/especialidades" className="relative inline-flex w-fit mt-7 rounded-full bg-[#102740] text-white font-bold px-7 py-3.5 transition hover:bg-[#6e25d4] hover:-translate-y-0.5">Ver especialidades</Link>
          </article>
        </div>
      </section>

      {/* Letreiro infinito de especialidades */}
      <div className="marquee overflow-hidden border-y border-[#ebf1f7] bg-white py-6" aria-label="Especialidades">
        <div className="marquee-track gap-4 pr-4">
          {[...SPECIALTIES, ...SPECIALTIES].map((s, i) => (
            <Link key={`${s.id}-${i}`} href={`/agendar?especialidade=${s.id}`} className="flex items-center gap-3 shrink-0 rounded-full border border-[#ebf1f7] bg-[#fafcff] px-6 py-3.5 font-semibold transition hover:border-[#6e25d4] hover:text-[#6e25d4]">
              <Icon name={s.icon} className="size-5" />{s.name}
            </Link>
          ))}
        </div>
      </div>

      {/* ===== PLANOS / BENEFÍCIO ===== */}
      <section className="mx-auto max-w-7xl px-5 md:px-10 py-20 md:py-28 grid lg:grid-cols-2 gap-12 items-center">
        <div>
          <p className="reveal text-sm font-bold uppercase tracking-[.25em] text-[#6e25d4]">Oferecida pelos melhores planos e benefícios</p>
          <h2 className="reveal reveal-d1 font-display font-extrabold tracking-tight leading-[1.02] text-4xl md:text-6xl mt-5">Você pode já ter acesso ao Connect Med</h2>
          <p className="reveal reveal-d2 text-lg text-[#5a7896] mt-6 max-w-xl">Muitas empresas e operadoras já oferecem teleconsulta como benefício. Crie sua conta e descubra em minutos.</p>
          <Link href="/cadastrar" className="reveal reveal-d3 inline-flex mt-9 rounded-full bg-[#6e25d4] text-white font-bold px-9 py-4 transition hover:bg-[#501c96] hover:-translate-y-0.5">Verificar meu acesso</Link>
        </div>
        <div className="reveal reveal-d1 relative">
          <div className="img-zoom overflow-hidden rounded-[2.5rem] bg-gradient-to-br from-[#102740] to-[#1f3c59] text-white p-10 min-h-96 flex flex-col justify-end shadow-[0_40px_80px_-30px_rgba(4,21,38,.5)]">
            <div className="zoom-inner absolute inset-0 opacity-40" aria-hidden>
              <div className="blob absolute -top-20 right-10 size-80 bg-[#6e25d4]" />
              <div className="blob absolute bottom-0 -left-16 size-64 bg-[#dc224f]" />
            </div>
            <div className="relative">
              <p><Icon name="stethoscope" className="size-16" /></p>
              <p className="font-display font-extrabold text-3xl mt-6 leading-tight">Consulta, receita e retorno<br />sem sair de casa.</p>
              <p className="text-white/75 mt-3">Profissionais verificados, sigilo garantido e histórico sempre à mão.</p>
            </div>
          </div>
        </div>
      </section>

      {/* ===== MUITO ALÉM DE CONSULTAS — carrossel de recursos ===== */}
      <section className="bg-white border-y border-[#ebf1f7] py-20 md:py-28 overflow-hidden">
        <div className="mx-auto max-w-7xl px-5 md:px-10 flex flex-wrap items-end justify-between gap-6">
          <div>
            <h2 className="reveal font-display font-extrabold tracking-tight leading-[1.02] text-4xl md:text-6xl">Muito além de consultas</h2>
            <p className="reveal reveal-d1 text-lg text-[#5a7896] mt-5 max-w-xl">Temos os melhores recursos para uma jornada integral de saúde.</p>
          </div>
          <div className="reveal reveal-d2 flex gap-3">
            {[-1, 1].map((d) => (
              <button key={d} aria-label={d < 0 ? "Anterior" : "Próximo"} onClick={() => resourcesRef.current?.scrollBy({ left: d * 380, behavior: "smooth" })}
                className="grid place-items-center size-14 rounded-full border-2 border-[#cfdae5] text-xl font-bold transition hover:border-[#6e25d4] hover:text-[#6e25d4] cursor-pointer">{d < 0 ? "←" : "→"}</button>
            ))}
          </div>
        </div>
        <div ref={resourcesRef} className="no-scrollbar mt-14 flex gap-6 overflow-x-auto snap-x snap-mandatory px-5 md:px-[max(2.5rem,calc((100vw-80rem)/2+2.5rem))] pb-4">
          {RESOURCES.map(([icon, title, text], i) => (
            <article key={title} className="card-lift snap-start shrink-0 w-[19rem] md:w-[22rem] rounded-[2.5rem] glass-soft p-9 min-h-80 flex flex-col">
              <span className="grid place-items-center size-16 rounded-3xl bg-[#f5f3ff] text-[#6e25d4]"><Icon name={icon} className="size-8" /></span>
              <p className="text-xs font-bold uppercase tracking-[.25em] text-[#5a7896] mt-8">{String(i + 1).padStart(2, "0")}</p>
              <h3 className="font-display font-extrabold text-2xl mt-2">{title}</h3>
              <p className="text-[#5a7896] mt-3 leading-relaxed">{text}</p>
            </article>
          ))}
        </div>
        <div className="mx-auto max-w-7xl px-5 md:px-10 mt-10">
          <Link href="/cadastrar" className="reveal inline-flex rounded-full bg-[#102740] text-white font-bold px-8 py-4 transition hover:bg-[#6e25d4] hover:-translate-y-0.5">Saiba como ativar</Link>
        </div>
      </section>

      {/* ===== APP ===== */}
      <section className="relative overflow-hidden bg-[#041526] text-white">
        <div aria-hidden className="blob absolute -top-32 left-1/3 size-[30rem] bg-[#310f66] opacity-80" />
        <div className="relative mx-auto max-w-7xl px-5 md:px-10 py-20 md:py-28 grid lg:grid-cols-2 gap-14 items-center">
          <div>
            <h2 className="reveal font-display font-extrabold tracking-tight leading-[1.02] text-4xl md:text-6xl">
              Sua saúde ainda<br />mais <span className="text-[#a98afb]">conectada</span><br />no nosso app
            </h2>
            <p className="reveal reveal-d1 text-lg text-white/70 mt-6 max-w-lg">Agende, entre na consulta, receba a receita e acompanhe seu histórico de onde estiver.</p>
            <div className="reveal reveal-d2 flex flex-wrap gap-4 mt-10">
              {["App Store", "Google Play"].map((s) => (
                <span key={s} className="inline-flex items-center gap-2 rounded-2xl glass text-[#041526] font-bold px-6 py-3.5">{s}<span className="inline-flex items-center gap-1 text-amber-500"><Icon name="star" className="size-4" /> 4,8</span></span>
              ))}
            </div>
          </div>
          <div className="reveal reveal-d1 relative mx-auto w-full max-w-xs">
            <div className="floaty rounded-[3rem] glass-dark p-3" style={{ "--r": "-2deg" } as React.CSSProperties}>
              <div className="rounded-[2.5rem] bg-[#fafcff] text-[#102740] p-6 min-h-[30rem] flex flex-col">
                <p className="font-display font-extrabold text-xl">Connect <span className="text-[#6e25d4]">Med</span></p>
                <p className="text-sm text-[#5a7896] mt-1">Suas próximas consultas</p>
                <div className="mt-6 rounded-3xl bg-gradient-to-br from-[#6e25d4] to-[#8e64fc] text-white p-5">
                  <p className="text-xs font-bold uppercase tracking-widest text-white/75">Hoje · 15h30</p>
                  <p className="font-display font-extrabold text-xl mt-2">Clínica Geral</p>
                  <p className="text-white/80 text-sm">Dra. Ana Ribeiro</p>
                  <span className="pulse-ring inline-flex mt-4 rounded-full bg-white text-[#501c96] font-bold text-sm px-5 py-2.5">Entrar na sala</span>
                </div>
                <div className="grid grid-cols-3 gap-3 mt-5 text-center text-xs font-semibold">
                  {[["bolt", "Pronto"], ["calendar", "Agendar"], ["pill", "Receitas"]].map(([i, t]) => (
                    <span key={t} className="rounded-3xl glass-soft py-4"><span className="mb-1 grid place-items-center text-[#6e25d4]"><Icon name={i} className="size-6" /></span>{t}</span>
                  ))}
                </div>
                <p className="mt-auto text-center text-xs text-[#5a7896] pt-8">Suporte 24h, 7 dias por semana</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ===== PARA EMPRESAS — hero escuro + três públicos ===== */}
      <section className="mx-auto max-w-7xl px-5 md:px-10 pt-20 md:pt-28">
        <div className="reveal img-zoom relative overflow-hidden rounded-[2.5rem] bg-[#102740] text-white min-h-[30rem] flex items-end shadow-[0_40px_80px_-30px_rgba(4,21,38,.5)]">
          <div className="zoom-inner absolute inset-0" aria-hidden>
            <div className="blob absolute -top-24 right-0 size-[26rem] bg-[#6e25d4] opacity-70" />
            <div className="blob absolute bottom-0 left-1/4 size-72 bg-[#dc224f] opacity-50" />
            <div className="absolute right-10 top-14 hidden md:grid place-items-center size-56 rounded-full bg-white/10 border border-white/20 "><Icon name="stethoscope" className="size-28" /></div>
          </div>
          <div className="relative p-10 md:p-16 max-w-3xl">
            <p className="text-sm font-bold uppercase tracking-[.25em] text-[#a98afb]">Connect Med para empresas</p>
            <h2 className="font-display font-extrabold tracking-tight leading-[1.02] text-4xl md:text-6xl mt-5">
              <strong className="text-[#c6b4fe]">Conecte seu negócio</strong> a um novo jeito de cuidar da saúde
            </h2>
            <Link href="/cadastrar" className="inline-flex mt-9 rounded-full bg-white text-[#102740] font-bold px-8 py-4 transition hover:-translate-y-0.5">Saiba mais</Link>
          </div>
        </div>

        <div className="grid md:grid-cols-3 gap-6 mt-6">
          {AUDIENCES.map((a, i) => (
            <article key={a.eyebrow} className={`reveal reveal-d${i} card-lift img-zoom relative overflow-hidden rounded-[2.5rem] bg-gradient-to-br ${a.grad} text-white p-10 min-h-96 flex flex-col`}>
              <div className="zoom-inner absolute -right-16 -top-16 size-56 rounded-full bg-white/15" aria-hidden />
              <Icon name={a.icon} className="relative size-12" />
              <p className="relative text-sm font-bold uppercase tracking-[.25em] text-white/75 mt-10">{a.eyebrow}</p>
              <h3 className="relative font-display font-extrabold text-[1.7rem] leading-snug mt-3">{a.title}</h3>
              <p className="relative text-white/85 mt-4 flex-1 leading-relaxed">{a.text}</p>
              <Link href="/cadastrar" className="relative inline-flex w-fit mt-8 rounded-full bg-white text-[#102740] font-bold px-7 py-3.5 transition hover:-translate-y-0.5">Saiba mais</Link>
            </article>
          ))}
        </div>

        {/* Faixa de conversa */}
        <div className="reveal mt-6 rounded-[2.5rem] bg-[#ebf1f7] px-10 py-12 md:px-16 flex flex-col md:flex-row md:items-center gap-8">
          <div className="flex-1">
            <h2 className="font-display font-extrabold text-3xl md:text-4xl">Fale com a gente e descubra!</h2>
            <p className="text-[#5a7896] text-lg mt-3">Saiba como o Connect Med oferece <strong className="text-[#102740]">mais acesso, cuidado e resultados</strong> para o seu negócio.</p>
          </div>
          <Link href="/cadastrar" className="shrink-0 rounded-full bg-[#6e25d4] text-white font-bold text-lg px-9 py-4 transition hover:bg-[#501c96] hover:-translate-y-0.5">Falar com especialista</Link>
        </div>
      </section>

      {/* ===== NOSSAS SOLUÇÕES — acordeão numerado que avança sozinho ===== */}
      <section className="mx-auto max-w-7xl px-5 md:px-10 py-20 md:py-28">
        <p className="reveal text-sm font-bold uppercase tracking-[.25em] text-[#6e25d4]">Nossas soluções</p>
        <h2 className="reveal reveal-d1 font-display font-extrabold tracking-tight leading-[1.05] text-4xl md:text-6xl mt-5 max-w-4xl">
          Somos um ecossistema completo de promoção, prevenção e tratamento de saúde.
        </h2>
        <div className="mt-16 border-t border-[#cfdae5]">
          {SOLUTIONS.map(([title, text, icon], i) => {
            const open = solution === i;
            return (
              <div key={title} className="border-b border-[#cfdae5]">
                <button onClick={() => pickSolution(i)} className="w-full flex items-center gap-6 md:gap-10 py-7 text-left cursor-pointer group">
                  <span className={`font-display font-extrabold text-lg ${open ? "text-[#6e25d4]" : "text-[#b8c8d9]"}`}>{String(i + 1).padStart(2, "0")}</span>
                  <span className={`font-display font-extrabold tracking-tight text-2xl md:text-4xl flex-1 transition group-hover:text-[#6e25d4] ${open ? "text-[#6e25d4]" : ""}`}>{title}</span>
                  <span className={`grid place-items-center size-12 shrink-0 rounded-full border-2 text-xl transition-transform duration-200 ease-out ${open ? "rotate-45 border-[#6e25d4] text-[#6e25d4]" : "border-[#cfdae5]"}`}>+</span>
                </button>
                <div className={`accordion-panel ${open ? "open" : ""}`}>
                  <div>
                    <div className="pb-10 pl-12 md:pl-24 pr-2 grid md:grid-cols-[1fr_auto] gap-8 items-center">
                      <p className="text-lg text-[#5a7896] leading-relaxed max-w-2xl">{text}</p>
                      <span className="hidden md:grid place-items-center size-32 rounded-[2rem] bg-[#f5f3ff] text-[#6e25d4]"><Icon name={icon} className="size-16" /></span>
                    </div>
                    {open && <div key={`bar-${solution}-${tick}`} className="progress-anim h-1 bg-[#6e25d4] rounded-full" />}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Número grande */}
        <div className="reveal mt-24 text-center">
          <p className="font-display font-extrabold tracking-tight leading-none text-[5rem] md:text-[9rem] text-[#102740]">
            {SPECIALTIES.length}
          </p>
          <p className="text-xl md:text-2xl text-[#5a7896] mt-4"><strong className="text-[#102740]">especialidades</strong> para cuidar da sua saúde com o Connect Med</p>
        </div>
      </section>

      {/* ===== COMUNIDADE RECOMENDA — carrossel de histórias ===== */}
      <section className="bg-[#102740] text-white overflow-hidden">
        <div className="mx-auto max-w-7xl px-5 md:px-10 py-20 md:py-28">
          <div className="flex flex-wrap items-end justify-between gap-8">
            <div>
              <p className="reveal inline-flex rounded-full glass-dark px-4 py-1.5 text-sm font-bold">Nossos compromissos</p>
              <h2 className="reveal reveal-d1 font-display font-extrabold tracking-tight leading-[1.02] text-4xl md:text-6xl mt-6">Cuidado com responsabilidade</h2>
              <p className="reveal reveal-d2 text-white/65 text-lg mt-4">Privacidade, profissionais verificados e atendimento sem sair de casa.</p>
            </div>
            <div className="flex gap-3">
              {[-1, 1].map((d) => (
                <button key={d} aria-label={d < 0 ? "História anterior" : "Próxima história"}
                  onClick={() => pickStory((story + d + STORIES.length) % STORIES.length)}
                  className="grid place-items-center size-14 rounded-full border-2 border-white/25 text-xl font-bold transition hover:border-white cursor-pointer">{d < 0 ? "←" : "→"}</button>
              ))}
            </div>
          </div>

          <div key={story} className="ticker-up mt-14 grid lg:grid-cols-[auto_1fr] gap-10 items-center rounded-[2.5rem] glass-dark p-10 md:p-14">
            <div className="flex lg:flex-col items-center gap-5">
              <span className="grid place-items-center size-24 md:size-32 rounded-full bg-gradient-to-br from-[#8e64fc] to-[#dc224f] font-display font-extrabold text-3xl md:text-4xl">{STORIES[story][3]}</span>
              <span className="text-center">
                <strong className="block">{STORIES[story][0]}</strong>
                <span className="text-white/60 text-sm">{STORIES[story][4]}</span>
              </span>
            </div>
            <div>
              <h3 className="font-display font-extrabold text-3xl md:text-4xl leading-tight mt-4">{STORIES[story][1]}</h3>
              <p className="text-white/75 text-lg leading-relaxed mt-5 max-w-3xl">{STORIES[story][2]}</p>
            </div>
          </div>
          <div className="flex justify-center gap-2.5 mt-9">
            {STORIES.map((_, i) => (
              <button key={i} aria-label={`História ${i + 1}`} onClick={() => pickStory(i)}
                className={`pressable h-2.5 w-10 origin-left rounded-full transition-[transform,opacity,background-color] duration-200 ease-out cursor-pointer ${i === story ? "scale-x-100 bg-white" : "scale-x-[0.25] bg-white/30 hover:bg-white/60"}`} />
            ))}
          </div>
        </div>
      </section>

      {/* ===== NEWS ===== */}
      <section className="mx-auto max-w-7xl px-5 md:px-10 py-20 md:py-28">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <h2 className="reveal font-display font-extrabold tracking-tight text-4xl md:text-6xl">Connect Med News</h2>
            <p className="reveal reveal-d1 text-lg text-[#5a7896] mt-4">Fique por dentro dos principais acontecimentos e conteúdos.</p>
          </div>
          <span className="reveal reveal-d2 font-bold text-[#6e25d4]">Ver tudo →</span>
        </div>
        <div className="grid md:grid-cols-3 gap-6 mt-14">
          {NEWS.map(([tag, title, text, grad], i) => (
            <article key={title} className={`reveal reveal-d${i} card-lift overflow-hidden rounded-[2.5rem] glass`}>
              <div className={`img-zoom relative h-56 bg-gradient-to-br ${grad} overflow-hidden`}>
                <div className="zoom-inner absolute inset-0" aria-hidden>
                  <div className="blob absolute -right-10 -top-10 size-48 bg-white/25" />
                  <span className="absolute left-8 bottom-6 text-white"><Icon name={["news", "phone", "trophy"][i]} className="size-16" /></span>
                </div>
                <span className="absolute left-6 top-6 rounded-full bg-white px-4 py-1.5 text-xs font-bold">{tag}</span>
              </div>
              <div className="p-8">
                <h3 className="font-display font-extrabold text-xl leading-snug">{title}</h3>
                <p className="text-[#5a7896] mt-3 leading-relaxed">{text}</p>
              </div>
            </article>
          ))}
        </div>

        {/* CTA final */}
        <div className="reveal relative overflow-hidden rounded-[2.5rem] bg-gradient-to-br from-[#310f66] to-[#6e25d4] text-white text-center px-8 py-16 md:py-20 mt-20">
          <div aria-hidden className="blob absolute -top-24 left-10 size-72 bg-white/15" />
          <div aria-hidden className="blob absolute -bottom-24 right-10 size-72 bg-[#dc224f]/40" />
          <h2 className="relative font-display font-extrabold tracking-tight leading-[1.05] text-4xl md:text-6xl max-w-3xl mx-auto">Sua próxima consulta pode ser agora.</h2>
          <p className="relative text-white/75 text-lg mt-5">Sem fila, sem deslocamento, com profissionais verificados.</p>
          <div className="relative flex flex-wrap justify-center gap-4 mt-10">
            <Link href="/agendar" className="rounded-full bg-white text-[#310f66] font-bold text-lg px-9 py-4 transition hover:-translate-y-0.5">Agendar consulta</Link>
            <Link href="/pronto-atendimento" className="rounded-full border-2 border-white/40 font-bold text-lg px-9 py-4 transition hover:bg-white/10 hover:-translate-y-0.5">Pronto atendimento</Link>
          </div>
        </div>
      </section>
    </div>
  );
}
