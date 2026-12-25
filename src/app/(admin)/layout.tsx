import type { Metadata } from "next";
import "../globals.css";

// Raiz própria da administração: não herda cabeçalho, rodapé, fundo ECG
// nem plantão da telemedicina. O guard do painel fica em (painel)/layout;
// /admin/entrar é a entrada separada, somente para administradores.
export const metadata: Metadata = {
  title: "Connect Med — Administração",
  description: "Painel administrativo separado do Connect Med.",
  robots: { index: false, follow: false },
};

export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className="admin-body">{children}</body>
    </html>
  );
}
