# Connect Med 

Plataforma **original** de teleconsulta: agendamento, pronto atendimento, sala de
espera, consulta por vídeo, prontuário, receita digital e painéis de paciente,
profissional e administrador. Visual roxo `#6d28d9` sobre fundo claro, cartões
arredondados.

**Stack:** Next.js 15 (App Router) + TypeScript + Tailwind CSS v4, API routes no
próprio Next (deploy único e gratuito na Vercel), Supabase (Auth, Postgres com RLS e Realtime).

## Rodar localmente

```bash
npm install
cp .env.example .env.local   # preencha as variáveis do Supabase
npm run dev        # http://localhost:3000
npm test           # testes unitários (vitest)
npm run build      # build de produção
```

Não existe modo demo: sem as variáveis do Supabase o app mostra erro de
configuração. Usuários, profissionais, consultas e pagamentos são sempre
reais (banco com RLS); nada fictício é exibido nem aprovado sem cobrança.

## Páginas

| Rota | O que faz |
|---|---|
| `/` | Landing: proposta, especialidades, como funciona, destaques |
| `/entrar` | Login clínico: somente paciente e profissional |
| `/admin/entrar` | Login administrativo separado: somente administrador |
| `/cadastrar` | Cadastro de paciente ou profissional (profissional aguarda aprovação) |
| `/especialidades` | Busca de especialidades e profissionais aprovados |
| `/agendar` | Fluxo em 4 passos até o pagamento Pix/cartão |
| `/pronto-atendimento` | Realizar consulta agora: fila sequencial de plantonistas |
| `/sala-de-espera` | Teste de câmera/microfone antes da consulta |
| `/consulta/[id]` | Sala de vídeo WebRTC ponto a ponto + chat sincronizado |
| `/paciente` | Minhas consultas, receitas, cancelamento |
| `/profissional` | Agenda, prontuário, receita com impressão/PDF |
| `/admin` | Painel administrativo separado (sem sessão cai em `/admin/entrar`) |

Subdomínio administrativo: o código já trata host `admin.*` servindo só a
administração. Para ativar, ligar um domínio próprio na Vercel e apontar
`admin.<domínio>` para o mesmo projeto; sem domínio, usar `/admin/entrar`.

## Plantão e despacho da consulta agora

Profissional aprovado ativa o **plantão** (global, em qualquer tela;
heartbeat a cada 10s, polling da oferta a cada 1s + Realtime). O paciente pede
**Realizar consulta agora** em `/pronto-atendimento` sem escolher médico; após
pagamento confirmado (ou perfil isento de pagamento), o Postgres despacha
ofertas sequenciais de 25s aos plantonistas elegíveis da especialidade,
longest-idle-first, com espera global de 5 minutos, recusa com redistribuição
imediata, auto-pausa após 3 alertas sem resposta e auditoria em
`consultation_dispatch_events`. **Exceção do único profissional:** se só
houver um elegível, a notificação dele fica aberta sem prazo (sem 25s/5min,
sem miss/auto-pausa) até o paciente cancelar, ele aceitar ou recusar
explicitamente; se outro elegível entrar, volta a fila normal. O alerta
pré-aceite não traz nome/CPF/telefone do paciente (LGPD). Migrations
`20261225021000_plantao_despacho_fila.sql`,
`20261225050000_plantao_tempo_real.sql` e
`20261225053000_unico_profissional_notificacao_persistente.sql`. O sweeper
roda a cada polling das telas; opcionalmente, `pg_cron` chamando
`select public.sweep_dispatch();` como rede de segurança.

## Prescrição médica

Rascunho durante a consulta (sala de vídeo/painel do profissional),
invisível ao paciente, com busca fuzzy no catálogo de medicamentos
(`pg_trgm`) + item livre/exames e revisão manual obrigatória. Ao assinar,
o PDF é gerado no servidor (`pdf-lib`, QR de verificação) e a receita fica
imutável (correção = revogar + nova). Paciente baixa em "Minhas receitas";
verificação pública em `/verificar/<código>` sem dados sensíveis.
Assinatura plugável: `SIGNATURE_PROVIDER=dev_local` é só teste (PDF marcado
sem validade jurídica); validade real exige provedor ICP-Brasil a plugar.
Migration: `supabase/migrations/20261225040000_prescricoes.sql`.

Catálogo Anvisa (importador idempotente, sem dados inventados):

```bash
SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
node scripts/import-anvisa-catalog.mjs --file medicamentos.csv \
  --source-version anvisa-AAAA-MM [--encoding latin1] [--map '{...}']
```

Atualizações periódicas usam upsert por `anvisa_registry`; itens que saem
da fonte são desativados (`is_active=false`), nunca apagados.

## API routes

`GET /api/health` · `GET /api/specialties` · `GET /api/professionals` ·
`POST /api/payments/checkout` · `GET /api/admin/overview` ·
`GET /api/medicamentos/busca` · `POST /api/prescricoes/:id/assinar` ·
`GET /api/prescricoes/:id/pdf` · `GET /api/prescricoes/verificar/:code`

## Ligar produção (tudo por variáveis — ver `.env.example`)

1. **Supabase** — projeto com as migrations de `supabase/migrations/` aplicadas
   (tabelas com RLS, RPCs de agendamento/despacho e canal privado de
   sinalização `20261225030000_realtime_consulta_privado.sql`) e variáveis
   `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` na Vercel.
2. **Vídeo** — WebRTC ponto a ponto próprio, sem provedor externo: mídia
   direta entre os navegadores, sinalização e chat pelo Supabase Realtime
   Broadcast no canal da consulta. STUN público por padrão; TURN opcional
   por `NEXT_PUBLIC_TURN_URLS`/`NEXT_PUBLIC_TURN_USERNAME`/
   `NEXT_PUBLIC_TURN_CREDENTIAL` — sem TURN, redes com NAT simétrico/CGNAT
   podem não conectar (próximo passo: TURN gratuito limitado ou pago).
   Ao encerrar a consulta, os dois lados param todas as tracks e fecham a
   conexão, liberando câmera e microfone dos aparelhos.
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
src/components/   Header, Footer, cartões
src/lib/          types, data (especialidades), store (sessão real), supabase, webrtc, integrations, utils
supabase/         schema.sql com RLS
tests/            testes vitest
```

## Avisos

- Teleconsulta não substitui emergência: o rodapé orienta ligar **192 (SAMU)**.
- Dados de saúde são sensíveis (LGPD): RLS, auditoria (`audit_logs`) e sigilo do
  prontuário já estão modelados; receita válida exige assinatura digital do
  profissional (ICP-Brasil) em produção.

## Painel administrativo — Etapa 1

`/admin`: sidebar, visão geral com período, profissionais/pré-cadastros (aprovar, reprovar, correção, suspender/reativar), pacientes (CPF mascarado, sem acesso clínico), consultas/agenda (reagendar com anti-conflito, cancelar com justificativa), disponibilidade, central de suporte, auditoria, administradores/permissões e recuperação de senha por link. Exige login admin real e usa RLS. Migration: `supabase/migrations/20261224220211_admin_etapa1.sql` (rodar no SQL Editor). Etapas 2 (financeiro/planos/relatórios) e 3 (avaliações/monitoramento) ainda não implementadas.

## Pagamento e isenção

Único perfil isento de pagamento, como regra permanente: a conta autenticada
`lucasdpaulaferreira@gmail.com`, conferida no banco pelo e-mail do usuário autenticado
(`create_booking` e `request_urgent_consultation`), nunca por campo do
cliente. A isenção é **silenciosa**: nenhuma tela menciona gratuidade, teste
ou valor zero — o fluxo e os rótulos são idênticos aos de uma consulta paga.
Todos os demais só avançam com pagamento real confirmado; enquanto
o Mercado Pago não estiver ligado, ficam em estado honesto de aguardando
pagamento, sem cobrança e sem aprovação simulada.
