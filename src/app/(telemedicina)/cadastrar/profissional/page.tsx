import RegisterForm from "@/components/RegisterForm";

// Cadastro exclusivo de médico: entra pendente e acompanha a aprovação
// na tela do médico; atendimento só depois de aprovado.
export default function CadastrarProfissional() {
  return <RegisterForm kind="professional" />;
}
