import LoginForm from "@/components/LoginForm";

// Login clínico: somente pacientes e profissionais. Administradores são
// bloqueados aqui e usam a entrada separada em /admin/entrar.
export default function Entrar() {
  return <LoginForm audience="clinical" />;
}
