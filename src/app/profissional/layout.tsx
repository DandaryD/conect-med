import AuthGuard from "@/components/AuthGuard";

// Rota protegida: somente ["professional"]. Middleware + AuthGuard conferem o papel.
export default function Layout({ children }: { children: React.ReactNode }) {
  return <AuthGuard roles={["professional"]}>{children}</AuthGuard>;
}
