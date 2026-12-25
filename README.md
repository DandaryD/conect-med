# Connect Med 💜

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
| `/pronto-atendimento` | Realizar consulta agora: fila sequencial de plantonistas |
| `/sala-de-espera` | Teste de câmera/microfone antes da consulta |
| `/consulta/[id]` | Sala de vídeo + chat (LiveKit/Daily por variáveis; fallback visual) |
| `/paciente` | Minhas consultas, receitas, cancelamento |
| `/profissional` | Agenda, prontuário, receita com impressão/PDF |
| `/admin` | Aprovar profissionais, consultas e financeiro |

## Plantão e despacho da consulta agora

Profissional aprovado ativa o **plantão** em `/profissional` (heartbeat a cada
30s). O paciente pede **Realizar consulta agora** em `/pronto-atendimento` sem
escolher médico; após pagamento confirmado (ou perfil de teste liberado), o
Postgres despacha ofertas sequenciais de 25s aos plantonistas elegíveis da
especialidade, longest-idle-first, com espera global de 5 minutos, recusa com
redistribuição imediata, auto-pausa após 3 alertas sem resposta e auditoria em
`consultation_dispatch_events`. O alerta pré-aceite não traz nome/CPF/telefone
do paciente (LGPD). Constantes na migration
`supabase/migrations/20261225021000_plantao_despacho_fila.sql` (oferta 25s,
espera 300s, heartbeat 90s, 3 misses). O sweeper roda a cada polling das
telas; opcionalmente, `pg_cron` chamando `select public.sweep_dispatch();`
como rede de segurança.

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

### Conta administrativa (Connect Med)

1. Supabase Dashboard do projeto → **Authentication → Users → Add user →
   Create new user**: e-mail `https.ddry@gmail.com`, senha forte digitada
   direto no painel (nunca pelo chat), marcar **Auto Confirm User**.
2. **SQL Editor**: rodar `supabase/migrations/20261224215042_admin_https_ddry.sql` para ligar
   `role = 'admin'` em `public.users` e conferir a linha retornada.
3. Entrar em `/entrar` — o papel vem de `public.users` e abre `/admin`.
   Para trocar a senha, usar **Esqueci minha senha** na tela de login.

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

## Painel administrativo — Etapa 1

`/admin`: sidebar, visão geral com período, profissionais/pré-cadastros (aprovar, reprovar, correção, suspender/reativar), pacientes (CPF mascarado, sem acesso clínico), consultas/agenda (reagendar com anti-conflito, cancelar com justificativa), disponibilidade, central de suporte, auditoria, administradores/permissões e recuperação de senha por link. Com Supabase ligado exige login admin e usa RLS; sem Supabase é demo local rotulado. Migration: `supabase/migrations/20261224220211_admin_etapa1.sql` (rodar no SQL Editor). Etapas 2 (financeiro/planos/relatórios) e 3 (avaliações/monitoramento) ainda não implementadas.
