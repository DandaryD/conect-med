import AuthGuard from "@/components/AuthGuard";

// Rota protegida: somente ["admin"]. Middleware + AuthGuard conferem o papel.
export default function Layout({ children }: { children: React.ReactNode }) {
  return <AuthGuard roles={["admin"]}>{children}</AuthGuard>;
}
