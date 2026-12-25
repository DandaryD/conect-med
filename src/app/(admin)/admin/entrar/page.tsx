import LoginForm from "@/components/LoginForm";

// Entrada administrativa separada da telemedicina. Pacientes e
// profissionais são bloqueados aqui; somente role=admin prossegue.
export default function AdminEntrar() {
  return <LoginForm audience="admin" />;
}
