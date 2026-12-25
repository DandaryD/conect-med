import type { Metadata } from "next";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import EcgBackground from "@/components/EcgBackground";
import "./globals.css";

export const metadata: Metadata = {
  title: "Connect Med — Teleconsulta online",
  description: "Agende consultas online com médicos, psicólogos e outros profissionais de saúde verificados. Pronto atendimento, receita digital e prontuário.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        {/* Batimento ECG vermelho rolando no fundo, sobre o fundo atual do site */}
        <EcgBackground />
        <Header />
        <main className="mx-auto max-w-6xl px-4">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
