# Changelog — conect.MED

## 1.1.0 — 2026-12-23

- **Página principal refeita** na estrutura institucional pedida por Sudo: hero
  grande em roxo profundo com ilustração própria de teleconsulta, cartões por
  público (pacientes, profissionais e empresas), faixa de conversa, soluções,
  números, especialidades, profissionais em destaque, experiências de uso e
  chamada final. Marca, textos e ilustrações próprios do conect.MED.
- **Ícone da aba** (`icon.svg`) adicionado, corrigindo o 404 do favicon.

## 1.0.0 — 2026-12-23

Primeira versão completa, construída do zero (identidade original roxa `#6d28d9`).

- **Páginas:** landing, entrar, cadastrar (paciente/profissional), especialidades
  com busca, agendar em 4 passos, pronto atendimento com fila, sala de espera com
  teste de câmera/microfone, consulta por vídeo com chat, painéis de paciente,
  profissional (agenda, prontuário, receita imprimível/PDF) e admin (aprovação de
  profissionais, consultas, financeiro com taxa de 10%).
- **Notificações:** sino no cabeçalho com contador de não lidas.
- **API routes** no próprio Next: health, specialties, professionals, appointments,
  notifications, auth/demo, payments/checkout, admin/overview.
- **Modo demo** sem variáveis: estado em `localStorage`, checkout Pix/cartão
  aprovado na hora sem cobrança, vídeo com câmera local (fallback visual).
- **Produção preparada por variáveis:** Supabase (`supabase/schema.sql` com 10
  tabelas + RLS + seed), vídeo LiveKit ou Daily, pagamento Mercado Pago
  (preferência Pix/cartão criada no servidor). `.env.example` sem segredos.
- **Qualidade:** código comentado em português, testes vitest das regras puras e
  do catálogo, build de produção verde.

## 2026-12-24 — Hero Agendamento ágil
- Seção com selo em pílula, título central, botão rosa e notebook com sequência de telas próprias do conect.MED trocando ao rolar.

- Cartões com efeito glassmorphism.
- Transição direcional entre os passos do agendamento e popover de notificações nascendo do sino (badge com pop, Esc/clique fora fecham), respeitando `prefers-reduced-motion`.
