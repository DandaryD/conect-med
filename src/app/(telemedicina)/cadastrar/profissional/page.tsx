import RegisterForm from "@/components/RegisterForm";

// Cadastro exclusivo de profissional: entra pendente e acompanha a aprovação
// na tela do profissional; atendimento só depois de aprovado.
export default function CadastrarProfissional() {
  return <RegisterForm kind="professional" />;
}
