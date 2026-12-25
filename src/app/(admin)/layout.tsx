import type { Metadata } from "next";
import AdminShell from "@/components/AdminShell";
import AuthGuard from "@/components/AuthGuard";
import { supabaseConfigured } from "@/lib/supabase";
import "../globals.css";

// Raiz própria do painel administrativo: não herda cabeçalho, rodapé,
// fundo ECG nem plantão da telemedicina. Acesso somente de administradores;
// middleware (servidor) e AuthGuard (cliente) conferem sessão e papel.
export const metadata: Metadata = {
  title: "Connect Med — Administração",
  description: "Painel administrativo separado do Connect Med.",
  robots: { index: false, follow: false },
};

export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className="admin-body">
        <AuthGuard roles={["admin"]}>
          <AdminShell>
            {supabaseConfigured ? children : (
              <div className="py-16 text-center">
                <h1 className="text-2xl font-extrabold">Configuração incompleta</h1>
                <p className="mt-2 text-slate-600">
                  O painel administrativo precisa das variáveis do Supabase configuradas no servidor.
                </p>
              </div>
            )}
          </AdminShell>
        </AuthGuard>
      </body>
    </html>
  );
}
