# conect.MED 💜

Plataforma **original** de teleconsulta: agendamento, pronto atendimento, sala de
espera, consulta por vídeo, prontuário, receita digital e painéis de paciente,
profissional e administrador. Visual roxo `#6d28d9` sobre fundo claro, cartões
arredondados.

**Stack:** Next.js 15 (App Router) + TypeScript + Tailwind CSS v4, API routes no
próprio Next (deploy único e gratuito na Vercel), Supabase preparado por variáveis.

## Rodar localmente (modo demo, sem nenhuma variável)

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # testes unitários (vitest)
npm run build      # build de produção
```

Sem variáveis o app roda em **modo demo**: dados no `localStorage` do navegador,
checkout aprovado na hora (nada é cobrado) e vídeo com a câmera local. Use os
botões de login demo em `/entrar` para ver os três painéis.

## Páginas

| Rota | O que faz |
|---|---|
| `/` | Landing: proposta, especialidades, como funciona, destaques |
| `/entrar` | Login (demo: paciente / profissional / admin) |
| `/cadastrar` | Cadastro de paciente ou profissional (profissional aguarda aprovação) |
| `/especialidades` | Busca de especialidades e profissionais aprovados |
| `/agendar` | Fluxo em 4 passos até o pagamento Pix/cartão |
| `/pronto-atendimento` | Fila imediata com profissionais online |
| `/sala-de-espera` | Teste de câmera/microfone antes da consulta |
| `/consulta/[id]` | Sala de vídeo + chat (LiveKit/Daily por variáveis; fallback visual) |
| `/paciente` | Minhas consultas, receitas, cancelamento |
| `/profissional` | Agenda, prontuário, receita com impressão/PDF |
| `/admin` | Aprovar profissionais, consultas e financeiro |

Cabeçalho com **sino de notificações** em todas as páginas.

## API routes

`GET /api/health` · `GET /api/specialties` · `GET /api/professionals` ·
`GET|POST /api/appointments` · `GET /api/notifications` ·
`POST /api/auth/demo` · `POST /api/payments/checkout` · `GET /api/admin/overview`

## Ligar produção (tudo por variáveis — ver `.env.example`)

1. **Supabase** — crie o projeto, execute `supabase/schema.sql` no SQL Editor
   (tabelas `users`, `patients`, `professionals`, `specialties`, `appointments`,
   `payments`, `medical_records`, `prescriptions`, `notifications`, `audit_logs`,
   com RLS) e preencha `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   e `SUPABASE_SERVICE_ROLE_KEY`. Troque o estado demo (`src/lib/store.ts`) por
   consultas ao Supabase e o login por Supabase Auth.
2. **Vídeo** — LiveKit (`NEXT_PUBLIC_LIVEKIT_URL`, `LIVEKIT_API_KEY`,
   `LIVEKIT_API_SECRET`) **ou** Daily (`NEXT_PUBLIC_DAILY_DOMAIN`, `DAILY_API_KEY`).
   O token da sala deve ser emitido numa API route no servidor.
3. **Mercado Pago** — `MERCADO_PAGO_ACCESS_TOKEN` (+ chave pública e segredo do
   webhook). Com o token, `/api/payments/checkout` cria a preferência real
   (Pix + cartão) e redireciona; confirme o pagamento pelo webhook antes de
   liberar a consulta.

Segredos **nunca** vão para o código/chat: só nas variáveis da Vercel/servidor.

## Estrutura

```
src/app/          páginas + api/ (route handlers)
src/components/   Header (sino), Footer, cartões
src/lib/          types, data (seed), store (demo), supabase, integrations, utils
supabase/         schema.sql com RLS
tests/            testes vitest
```

## Avisos

- Teleconsulta não substitui emergência: o rodapé orienta ligar **192 (SAMU)**.
- Dados de saúde são sensíveis (LGPD): RLS, auditoria (`audit_logs`) e sigilo do
  prontuário já estão modelados; receita válida exige assinatura digital do
  profissional (ICP-Brasil) em produção.
