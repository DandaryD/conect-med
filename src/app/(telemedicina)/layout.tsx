import type { Metadata } from "next";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import EcgBackground from "@/components/EcgBackground";
import ShiftPanel, { ShiftProvider } from "@/components/ShiftPanel";
import { supabaseConfigured } from "@/lib/supabase";
import "../globals.css";

export const metadata: Metadata = {
  title: "Connect Med — Teleconsulta online",
  description: "Agende consultas online com médicos, psicólogos e outros profissionais de saúde verificados. Pronto atendimento, receita digital e prontuário.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        {/* Fundo ECG: grade em todas as telas; linha do batimento só na home e no login */}
        <EcgBackground />
        {/* Plantão global: heartbeat/oferta/modal do médico em todas as telas */}
        <ShiftProvider>
        <Header />
        <main className="mx-auto max-w-6xl px-4">{supabaseConfigured ? children : (
          <div className="py-16 text-center">
            <h1 className="text-2xl font-extrabold">Configuração incompleta</h1>
            <p className="text-slate-600 mt-2">O Connect Med precisa das variáveis do Supabase para funcionar com usuários reais. Configure NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY no servidor.</p>
          </div>
        )}</main>
        <Footer />
        <ShiftPanel />
        </ShiftProvider>
      </body>
    </html>
  );
}
