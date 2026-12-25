import RegisterForm from "@/components/RegisterForm";

// Cadastro exclusivo de paciente: conta ativa, sem aprovação administrativa.
export default function CadastrarPaciente() {
  return <RegisterForm kind="patient" />;
}
