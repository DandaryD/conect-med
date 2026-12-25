import AdminShell from "@/components/AdminShell";
import AuthGuard from "@/components/AuthGuard";
import { supabaseConfigured } from "@/lib/supabase";

// Somente o painel (/admin) fica atrás do guard + shell. A entrada
// /admin/entrar fica fora deste grupo para não exigir sessão prévia.
export default function AdminPanelLayout({ children }: { children: React.ReactNode }) {
  return (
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
  );
}
