import AuthGuard from "@/components/AuthGuard";

// Rota protegida: somente ["patient"]. Middleware + AuthGuard conferem o papel.
export default function Layout({ children }: { children: React.ReactNode }) {
  return <AuthGuard roles={["patient"]}>{children}</AuthGuard>;
}
