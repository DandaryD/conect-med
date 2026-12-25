"use client";
import Link from "next/link";
import Icon from "@/components/Icon";
import { usePathname } from "next/navigation";
// Rodapé institucional amplo, no mesmo desenho da referência: ajuda,
// colunas de conteúdo/institucional, app e aviso de emergência.
const COLS: [string, [string, string][]][] = [
  ["Conteúdo", [["Connect Med News", "/"], ["Hub de conteúdo", "/especialidades"], ["Blog de saúde", "/especialidades"]]],
  ["Oferta para empresas", [["Para empregadores", "/cadastrar"], ["Para operadoras de saúde", "/cadastrar"], ["Para parceiros de saúde", "/cadastrar"]]],
  ["Profissionais de saúde", [["Login", "/entrar"], ["Venha fazer parte", "/cadastrar/profissional"], ["Suporte para profissionais", "/entrar"]]],
  ["Institucional", [["Trabalhe conosco", "/cadastrar"], ["Ouvidoria", "/entrar"], ["Políticas e termos", "/entrar"]]],
];
export default function Footer() {
  // Rodapé só na página principal: nenhum perfil (admin/profissional/
  // paciente) nem outra rota mostra o rodapé institucional.
  const pathname = usePathname();
  if (pathname !== "/") return null;
  return (
    <footer className="bg-[#041526] text-white mt-0">
      <div className="mx-auto max-w-7xl px-5 md:px-10 py-16 grid gap-12 lg:grid-cols-[1.2fr_2fr]">
        <div>
          <p className="font-display font-extrabold text-3xl">Connect <span className="text-[#a98afb]">Med</span></p>
          <p className="text-white/65 mt-4 max-w-sm leading-relaxed">Precisa de ajuda? Suporte 24h por dia, 7 dias por semana, no app ou com o nosso time.</p>
          <div className="flex flex-wrap gap-3 mt-7">
            <span className="rounded-2xl bg-white text-[#041526] font-bold px-5 py-3"> App Store <span className="inline-flex items-center gap-1 text-amber-500"><Icon name="star" className="size-4" /> 4,8</span></span>
            <span className="rounded-2xl bg-white text-[#041526] font-bold px-5 py-3">Google Play</span>
          </div>
          <div className="rounded-3xl bg-red-500/10 border border-red-400/30 p-5 mt-8 max-w-sm">
            <strong className="inline-flex items-center gap-1.5 text-red-300"><Icon name="alert" className="size-4" /> Emergência?</strong>
            <p className="text-white/75 text-sm mt-1.5 leading-relaxed">Dor no peito, falta de ar intensa ou risco de vida: ligue <strong>192 (SAMU)</strong>. Teleconsulta não substitui atendimento de emergência.</p>
          </div>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-10">
          {COLS.map(([title, links]) => (
            <nav key={title} className="grid gap-3.5 content-start text-sm">
              <strong className="text-base">{title}</strong>
              {links.map(([label, href]) => (
                <Link key={label} href={href} className="text-white/60 hover:text-white transition">{label}</Link>
              ))}
            </nav>
          ))}
        </div>
      </div>
      <div className="border-t border-white/10">
        <p className="mx-auto max-w-7xl px-5 md:px-10 py-6 text-xs text-white/45 flex flex-wrap gap-x-6 gap-y-2 justify-between">
          <span>Connect Med — plataforma de teleconsulta. Seus dados de saúde são protegidos (LGPD).</span>
          <span>Segurança certificada · Preferências de cookies</span>
        </p>
      </div>
    </footer>
  );
}
