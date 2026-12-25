## 2026-12-25 — Assinatura de teste e CID opcional
- SIGNATURE_PROVIDER=dev_local ligado na Vercel (produção, só teste; PDF marcado sem validade jurídica) para assinar receitas no site publicado.
- CID explicitamente opcional na receita (rótulo, trim, PDF sem linha quando vazio); migration 20261225085000 garante cid_code nullable. Prontuário não exige CID.

## 2026-12-25 — Troca da conta isenta
- Isenção silenciosa passa para lucasdpaulaferreira@gmail.com no banco e no espelho do cliente; migration 20261225083000_troca_isencao_exclui_sudosuddry.sql confere a nova conta paciente ativa antes de trocar e exclui sudosuddry@gmail.com somente sem histórico clínico (com consultas/prescrições, preserva e reporta bloqueio).

## 2026-12-25 — Excluir paciente e médico no admin
- Botão Excluir nas listas de pacientes e médicos, com justificativa, confirmação e auditoria; RPC `admin_delete_account` só da Superadministradora. Com consultas no histórico a exclusão é bloqueada (suspender preserva prontuário/financeiro).

## 2026-12-25 — Correção do cadastro de paciente
- `validate_patient_signup()` declarava variável `cpf` e consultava
  `where cpf=cpf`: referência ambígua no PL/pgSQL fazia o Supabase Auth
  recusar todo cadastro novo de paciente ("Database error saving new user").
  Variável renomeada para `v_cpf` com coluna qualificada; migration corretiva
  `20261225081000_fix_cadastro_paciente_cpf_ambiguo.sql`.

## 2026-12-25 — Cadastro paciente LGPD, perfil de saúde e exames
- Cadastro novo de paciente exige nome/sobrenome, CPF válido único, nascimento,
  sexo biológico/gestação condicional, celular, contato de emergência, senha
  confirmada e 3 aceites obrigatórios versionados (append-only no banco).
- Consulta agora mostra popup não bloqueante se perfil/saúde incompleto, sem
  alterar fila/despacho. "Meu perfil e saúde" ganhou endereço (ViaCEP opcional),
  histórico, físicos, complementares e exames por câmera/arquivo em bucket
  privado `patient-exams` (URL assinada, RLS paciente/médico vinculado).
- Migration `20261225080000_cadastro_paciente_lgpd_perfil_saude.sql`, colunas
  nullable para não quebrar contas legadas.

## 2026-12-25 — Isenção de teste silenciosa na tela
- A conta isenta de pagamento (regra permanente no banco) passa pelo
  fluxo normal de agendamento e consulta agora: nenhuma tela menciona
  "isento", "teste" ou "R$ 0,00 (teste)"; o resumo mostra o preço normal
  e a confirmação não cita gratuidade. Rótulos de consulta (`bookingStateLabel`,
  `STATUS_LABEL`) exibem a isenção como pagamento normal.
- A concessão continua exclusivamente no banco (`create_booking` e
  `request_urgent_consultation` conferem o e-mail autenticado); nada muda
  para os demais perfis. Testes atualizados para garantir o silêncio.

## 2026-12-25 — Logout não trava mais no guard
- Sair de qualquer perfil (paciente, médico, Superadministradora) vai
  direto à tela de login correspondente (`/entrar` ou `/admin/entrar`)
  com navegação direta (`lib/sign-out.ts`, timeout + saída local de
  reserva). Antes, `router.replace` + `router.refresh` brigavam com o
  AuthGuard e a tela ficava travada em "Conferindo seu acesso…".

## 2026-12-25 — 3 perfis fechados
- Paciente, Médico CRM/RQE e Superadministradora única; RBAC múltiplo removido, consentimentos versionados e migration `20261225070000_tres_perfis.sql`.

# Changelog — Connect Med

## 2026-12-25 — Login administrativo separado

- Administrador não loga mais na rota clínica: entrada própria em
  `/admin/entrar` (somente `role=admin`); `/entrar` aceita somente
  paciente e profissional. Perfil da outra superfície é bloqueado e a
  sessão recém-aberta é encerrada. Sem sessão, `/admin` cai em
  `/admin/entrar`; sair do painel volta para `/admin/entrar`.
- Suporte a subdomínio `admin.*`: nesse host só a administração é
  servida (rotas clínicas redirecionam à entrada administrativa).
  Pendência: ligar domínio próprio na Vercel/DNS — sem domínio, a
  entrada oficial continua `/admin/entrar` no endereço atual.

## 2026-12-25 — Backoffice separado

- APIs `/api/admin/*` com RBAC deny-by-default, schemas `audit`/`editorial`, auditoria append-only, operação ao vivo agregada, catálogo, metadados de prescrições e editorial. Sem Express/Socket/Redis/pgvector/planos inexistentes. 2FA TOTP pendente de MFA, sem bypass.

## 2026-12-25 — Painel administrativo separado

- Administração separada da telemedicina por route groups com raízes
  próprias: `(admin)` serve `/admin` com layout, topo e sidebar próprios,
  fundo neutro e sem cabeçalho/rodapé do paciente, grade/linha ECG ou
  plantão médico; `(telemedicina)` mantém home, login, paciente,
  profissional e consulta com ECG, cabeçalho, rodapé e plantão.
- Acesso do admin continua somente para administradores (middleware no
  servidor + AuthGuard no cliente), com os mesmos dados reais e funções
  da Etapa 1. URLs públicas não mudaram.

## 2026-12-25 — Visual liquid glass

- Auditoria de cobertura total: alertas, seleções, chat, tabelas,
  seções, rodapé, modal e botões primários também receberam o material
  liquid glass, mantendo cor semântica e legibilidade.

- CSS liquid glass de Sudo aplicado com as variáveis exatas
  (`--lg-opacity: 0.00`, blur 5.5px, saturate 200%, brightness 1.06,
  contrast 1.04, bordas e especular em 1.00) e as classes
  `.liquid-glass`, `.glass-card`, `.glass-pill`, `.glass-search` e
  `.glass-segmented` (card 24px; pill/search/segmented 9999px).
- Material estendido aos cartões, painéis, cabeçalho, sidebar dos três
  perfis, modal do plantão, pílula flutuante, buscas, abas segmentadas,
  chips, botões ghost e campos. Como a opacidade pedida é zero,
  superfícies com texto têm véu claro/escuro de leitura; especular fica
  atrás do conteúdo, rolagem da sidebar/tabelas/autocomplete e posição
  sticky/fixa preservadas. ECG e grade de fundo intactos.

## 2026-12-25 — Único profissional: notificação fica aberta

- Regra nova: se só houver um profissional elegível para a consulta
  agora, a oferta/modal dele não expira em 25s e a busca do paciente
  não encerra em 5min — a notificação fica aberta até o paciente
  cancelar, o médico aceitar ou recusar explicitamente, sem miss nem
  auto-pausa. Modal mostra "Aguardando sua resposta" sem contagem.
- Condição dinâmica, reconciliada a cada sweep: outro elegível entra
  e a oferta volta a ser normal (25s, espera global 300s) ou é
  redistribuída se o médico atual saiu/ocupou; os outros saem/recusam
  e sobra só o médico da oferta, ela vira persistente antes de expirar.
- Recusa explícita encerra a oferta daquele médico e redistribui; sem
  outro elegível, a busca continua aberta até o paciente cancelar ou
  outro entrar. Desligar o plantão esconde o modal persistente e ele
  volta ao religar. Com 2+ elegíveis, a fila sequencial não muda.
- Migration `20261225053000_unico_profissional_notificacao_persistente.sql`
  (`search_persistent`/`is_persistent`, `expires_at` anulável,
  dispatcher/sweeper/aceite/recusa/plantão e status do paciente).
  Rodar no SQL Editor; o front novo tolera o banco antigo até lá.

## 2026-12-25 — Plantão em tempo real (correção: janela não abria)

- Causa raiz: o painel de plantão só existia na seção "Início" do
  profissional; ao trocar de seção/página ele desmontava, o heartbeat
  parava e em 90s o médico saía da fila — a consulta agora do paciente
  nunca abria a janela para ele. Erros de heartbeat/polling também eram
  engolidos em silêncio e a vitrine "online" podia estar velha.
- Plantão virou global (`ShiftProvider` no layout): heartbeat a cada
  10s, polling da oferta a cada 1s e modal de alerta em qualquer tela
  do médico, com pílula flutuante de estado/liga-desliga fora da sala.
  Realtime (`postgres_changes` em `consultation_offers`) dispara a
  busca na hora; foco/volta à aba/reconexão também. Erros aparecem.
- Paciente: "profissionais de plantão agora" atualiza a cada 5s e usa
  o online verdadeiro do banco (plantão + livre + heartbeat fresco,
  RPC `online_professional_ids`); acompanhamento da busca a cada 1s
  com erro visível.
- Migration `20261225050000_plantao_tempo_real.sql`: reconcilia
  `is_busy` travado sem consulta em andamento (sweeper, heartbeat e
  ligar plantão), sincroniza `professionals.online` nos dois sentidos,
  oferta só com consulta aguardando/paga ou liberada/viva, RPC de
  online verdadeiro e `consultation_offers` na publicação Realtime.
  Rodar no SQL Editor; sem ela, o front já corrige a janela e a API
  cai para a coluna `online` como antes.

## 2026-12-25 — Sem emojis no sistema

- Todos os emojis removidos da interface (home, login, cadastro,
  paciente, profissional, admin, sala de consulta, prescrição e
  textos de status). No lugar: ícones vetoriais próprios em SVG
  (`src/components/Icon.tsx`), pontos de status em CSS e texto limpo
  (ex.: "Nota 4,8" em vez de estrela).
- Especialidades e menus guardam nome semântico de ícone
  (`stethoscope`, `calendar` etc.), inclusive no seed do banco.
- Teste de regressão `tests/no-emoji.test.ts` varre `src/` e falha
  se algum emoji voltar.

## 2026-12-25 — ECG: linha só na home e no login

- Animação da linha de batimento cardíaco mantida apenas na página
  home (`/`) e na tela de login (`/entrar`).
- Após o login, em todos os perfis e telas logadas (admin,
  profissional, paciente, agendamento, pronto atendimento, sala de
  espera e consulta), a linha some e o fundo mantém só a grade
  quadriculada vermelha suave. Nas demais telas públicas também fica
  só a grade.
- Sem canvas nem animação rodando fora da home/login
  (`showEcgLine` em `src/lib/routes.ts`, com teste de regressão).

## 2026-12-25 — Sidebar lateral abre/fecha nos três perfis

- Novo `ProfileSidebar` compartilhado (paciente, profissional e admin):
  lateral esquerda clara e bem arredondada, item ativo em pílula preta,
  perfil (iniciais, nome e função) embaixo, identidade Connect Med.
- Desktop: botão recolhe para trilho de ícones e expande de volta.
  Mobile: botão abre gaveta lateral sobre o conteúdo (fecha no fundo,
  no item ou com Esc).
- Conteúdo e permissões de cada perfil mantidos: paciente com as 6
  seções; profissional aprovado com Início/plantão, Agenda, Prontuário
  e receita e Financeiro (antes da aprovação, só Status); admin com as
  10 seções e papéis de sempre.

## 2026-12-25 — Painel do paciente (sala + portal)

- Sala de teleconsulta do paciente com painel lateral enxuto em 3 abas
  (recolhível no desktop, gaveta inferior no mobile, vídeo como foco):
  Chat e anexos, Documentos e Resumo. Chat continua o padrão ao abrir.
- Anexos reais em storage privado: bucket `consulta-anexos` (foto/PDF até
  10 MB), tabela `consultation_attachments` com RLS de participante e
  download só por URL assinada de 5 min. Migration
  `20261225043000_anexos_consulta_privados.sql` (rodar no SQL Editor);
  sem ela, a tela mostra estado verdadeiro de indisponível, sem demo.
- Documentos da consulta: começa "Nenhum documento emitido ainda" e
  atualiza por polling de 10s quando o médico assina; só `signed`/`revoked`
  (rascunho, nota interna e CID nunca aparecem ao paciente), com Baixar
  PDF e código de verificação.
- Resumo: nome, especialidade e CRM/UF do médico, cronômetro e queixa
  informada; rodapé com qualidade da conexão (RTT real do WebRTC),
  câmera/microfone e troca de aparelho, Reconectar (restart ICE),
  suporte e aviso de emergência SAMU 192.
- Portal do paciente com menu lateral: Início/Consulta agora, Minhas
  consultas (com documentos de cada consulta), Receitas e documentos,
  Meus exames e anexos, Meu perfil e saúde (telefone/alergias do próprio
  paciente) e Financeiro e ajuda (pagamentos reais; sem plano inventado).
- Testes 77/77 (novos: anexo, caminho privado, filtro signed/revoked,
  qualidade de conexão), typecheck limpo.

## 2026-12-25 — Prescrição médica eletrônica

- Módulo de prescrição adaptado ao Connect Med real (Next.js + Supabase,
  RPCs + RLS, sem Express/Socket.IO): rascunho durante a consulta (sala de
  vídeo e painel do profissional) ou após concluir, invisível ao paciente;
  busca fuzzy no catálogo de medicamentos (`pg_trgm`) com autocomplete +
  item livre/exames; posologia de referência da bula editável com revisão
  manual obrigatória; CID manual; optimistic locking no rascunho.
- Assinatura ao finalizar: PDF gerado no servidor com `pdf-lib` + QR Code
  de verificação, `SignatureProvider` plugável — provedor local só para
  teste, marcado "SEM VALIDADE JURÍDICA" no PDF/metadados, e bloqueado em
  produção salvo ligação explícita `SIGNATURE_PROVIDER=dev_local`;
  ICP-Brasil (PAdES) é o ponto de extensão para validade jurídica.
  SHA-256 dos bytes finais gravado; fluxo draft -> signing -> signed com
  rollback e auditoria em `prescription_audit_events`.
- Assinada é imutável no banco (trigger): correção = revogar (com motivo)
  e emitir nova. Paciente vê/baixa em "Minhas receitas" só após assinar.
  Verificação pública `/verificar/<código>` sem PII (status, data,
  conselho, iniciais, hash parcial), com rate-limit na API.
- Catálogo: tabela `medications_catalog` + importador CLI idempotente
  `scripts/import-anvisa-catalog.mjs` (CSV/JSON oficial da Anvisa, upsert
  por registro, sem dados inventados; fixture de teste rotulada).
- Migration `20261225040000_prescricoes.sql` (rodar no SQL Editor).
  Testes 69/69, typecheck limpo, build verde.
- Corretiva `20261225041000_fix_prescricoes_colunas.sql`: o erro relatado
  ("patient_id does not exist") é incompatível com a migration executada
  integralmente (a coluna é criada antes dos índices) — provável colagem
  parcial no SQL Editor. A corretiva garante tabela/colunas antes de
  índices/policies/funções e é reexecutável em qualquer estado parcial;
  rodar ela inteira, de uma vez, no lugar da original.
- Corretiva 2 `20261225042000_fix_prescricoes_schema_divergente.sql`: a
  conferência no banco mostrou schema divergente do código publicado
  (colunas extras como `prescription_number`/`signature_hash`/
  `revoke_reason`, faltando `pdf_sha256`, `signature_provider`,
  `clinical_notes`, `cid_code`, `version`, `revoked_reason`, e funções/
  triggers com outros nomes). A corretiva é idempotente, não apaga dados
  (colunas/tabelas extras ficam, com mapeamento para as do código),
  remove só triggers/policies/constraints/funções divergentes e recria
  tabelas, colunas, RLS e RPCs conforme o código publicado. Rodar
  inteira, de uma vez, no SQL Editor; conferência final lista colunas e
  as 12 funções.

## 2026-12-25 — Painel do paciente sem saudação

- Removido, a pedido de Sudo, o bloco de saudação do painel do paciente
  ("Olá, {nome} " / "Suas consultas, receitas e histórico em um só
  lugar."). Botões Marcar horário e Consulta agora mantidos.

## 2026-12-25 — Vídeo real sincronizado, fim do demo e isenção permanente

- **Causa raiz das câmeras não sincronizadas:** a sala só abria a câmera
  local (`getUserMedia`) e mostrava avatar do outro lado; não havia WebRTC
  nenhum e o selo dizia "demo (câmera local)".
- **Videochamada real:** WebRTC ponto a ponto paciente <-> profissional,
  sinalização e chat pelo Supabase Realtime Broadcast no canal da consulta
  (privado com RLS de participante pela migration
  `20261225030000_realtime_consulta_privado.sql`; enquanto ela não for
  aplicada, canal pelo UUID da consulta). Perfect negotiation (paciente
  polite), fila de ICE, presence/hello, reconexão ao recarregar, câmera e
  microfone automáticos ao entrar, vídeo remoto na tela grande e local no
  PiP, mudo/câmera atuando nas tracks reais. STUN público por padrão; TURN
  opcional por `NEXT_PUBLIC_TURN_*` (sem TURN, NAT simétrico/CGNAT pode
  falhar).
- **Encerrar libera câmera e microfone dos dois lados:** quem encerra avisa
  pelo canal; os dois param todas as tracks (`readyState` ended), limpam os
  vídeos, fecham a conexão e saem do canal. O mesmo vale ao navegar, voltar
  ou fechar a aba, e na sala de espera.
- **Nada de demo em todo o sistema:** removidos store demo com seed
  fictício/localStorage, login demo, `/api/auth/demo`, consultas em memória,
  checkout que aprovava sem cobrar, catálogo de profissionais fictícios,
  respostas automáticas e textos/números fictícios da home. Sem variáveis
  do Supabase, erro de configuração. Sem Mercado Pago, estado honesto de
  aguardando pagamento, sem cobrança nem aprovação simulada.
- **Isenção permanente:** somente `sudosuddry@gmail.com` é isento de
  pagamento, conferido no banco pelo e-mail autenticado nos dois fluxos
  (marcar horário e consulta agora). Nenhum outro bypass.

## 2026-12-25 — Correção: consulta agora travava com erro no banco

- Ao clicar **Realizar consulta agora**, o paciente via
  `column reference "payment_status" is ambiguous` e não saía da tela.
  Causa: `request_urgent_consultation` retorna
  `TABLE (appointment_id, payment_status, amount_cents)` e a checagem de
  busca em andamento referenciava a coluna `payment_status` sem
  qualificar, conflitando com a variável de saída da função.
- Correção na raiz: colunas qualificadas com alias (`ap.payment_status`)
  na migration original e migration corretiva
  `20261225022400_fix_request_urgent_ambiguous.sql` para produção
  (rodar no SQL Editor do Supabase). Teste de regressão em
  `tests/dispatch.test.ts`.

## 2026-12-25 — Plantão médico e despacho sequencial da consulta agora

- Novo módulo de plantão: profissional aprovado liga o switch **Ativar
  plantão** no painel, heartbeat a cada 30s e entra na fila das suas
  especialidades. Paciente em **Realizar consulta agora** não escolhe mais
  o médico: depois do pagamento confirmado (ou perfil de teste liberado),
  o banco chama os plantonistas um a um, longest-idle-first, 25s por
  alerta, espera global de 5 minutos.
- Recusa (indisponível/fora do perfil/pausa) redistribui na hora; 3
  alertas sem resposta pausam o plantão; desligar o plantão com alerta
  tocando cancela a oferta e chama o próximo; finalizar a consulta
  libera o médico e varre a fila.
- Concorrência no Postgres: travas parciais únicas (1 oferta ativa por
  consulta e por médico), locks em ordem fixa, `SKIP LOCKED`, sweeper
  persistente acionado pelo polling (sem `setTimeout` em memória) e
  trilha de auditoria `consultation_dispatch_events`.
- LGPD: alerta do médico traz só especialidade, queixa resumida
  sanitizada (≤120 caracteres), tentativa e contagem do servidor — nome
  e dados do paciente só depois do aceite. Nada automatiza prescrição
  ou diagnóstico; prontuário/receita seguem manuais do médico.
- Adaptado à arquitetura real Next.js + Supabase (sem Express/Socket.IO):
  realtime por polling curto das RPCs `set_doctor_shift`,
  `doctor_heartbeat`, `request_urgent_consultation`, `get_my_offer`,
  `accept_offer`, `reject_offer`, `get_urgent_status`,
  `cancel_urgent_search`, `finish_consultation`, `sweep_dispatch`.
- Migration `20261225021000_plantao_despacho_fila.sql` precisa ser rodada
  no SQL Editor do Supabase para a fila valer em produção.

## 2026-12-25 — Teste sem pagamento só para sudosuddry@gmail.com

- Exceção segura de teste: somente o paciente `sudosuddry@gmail.com`
  cria consulta (agendada ou agora) sem pagamento, com
  `payment_status='waived'`, valor zero e sem linha de pagamento. A
  decisão é do banco (`create_booking` confere o e-mail do usuário
  autenticado); o cliente não consegue se liberar. Qualquer outro
  perfil continua aguardando pagamento confirmado.
- Médico aceita a consulta agora liberada para teste
  (`professional_respond_urgent` aceita `paid` ou `waived`) e consultas
  pendentes já criadas por esse perfil são liberadas pela migration.
- Telas de agendar/consulta agora não mostram cobrança para esse
  perfil; sala de espera e sala de consulta leem a consulta real do
  banco e acompanham o aceite do médico.
- Migration `20261225015200_teste_sem_pagamento.sql` precisa ser rodada
  no SQL Editor do Supabase para a exceção valer em produção.

## 2026-12-25 — Marcar horário e consulta agora

- Correção: profissional aprovado vinha sem horários (`nextSlots: []`) e
  não aparecia opção de marcar. Agora a grade de horários é real
  (RPC `professional_slots`, padrão 08:00–19:30 a cada 30 min ou a
  disponibilidade cadastrada), sem horários ocupados ou já passados.
- Paciente marca horário em `/agendar` e a consulta é reservada no banco
  (`create_booking`) com pagamento pendente.
- Nova **consulta agora** em `/pronto-atendimento`: paciente escolhe
  especialidade e profissional online, paga e só então o médico recebe o
  pedido para aceitar/recusar no painel (`professional_respond_urgent`,
  somente com pagamento confirmado).
- Pagamento real ainda não ligado: sem Mercado Pago, checkout responde
  pendente, nenhuma cobrança é feita e a consulta fica "Aguardando
  pagamento" em Minhas consultas. Painéis de paciente e profissional
  leem as consultas reais do Supabase.
- Migration `20261225003000_agendamento_consulta_agora.sql` precisa ser
  rodada no SQL Editor do Supabase.

## 2026-12-25 — Erro de cadastro: limite de e-mail de confirmação

- Profissional não escolhe modalidades: a plataforma sempre oferece
  videochamada e chat durante a consulta. Opção removida do cadastro e
  migration `20261225001000_modalidades_fixas.sql` fixa
  `modalities = {video,chat}` para profissionais existentes e novos.

- Causa raiz do “Não foi possível criar a conta” em paciente/profissional:
  confirmação de e-mail ligada no Supabase Auth com o e-mail embutido do
  plano gratuito; ao estourar o limite de envio, o cadastro retorna
  `over_email_send_rate_limit` (429) e a conta não é criada.
- A tela de cadastro agora mostra a causa (limite de e-mails, e-mail já
  cadastrado, senha fraca) em vez da mensagem genérica.
- Correção definitiva: desligar **Confirm email** em Authentication →
  Providers → Email no painel do Supabase (paciente entra direto e
  profissional acompanha o status), ou ligar SMTP próprio e manter a
  confirmação. `supabase/config.jsonc` já reflete isso
  (`enable_confirmations: false`, `site_url` de produção) para um futuro
  `supabase config push`.

## 2026-12-24 — Cadastros separados de paciente e profissional

- Barra superior sem os botões Para Empresas, Profissionais e Pacientes.
- Página principal com dois botões: **Sou paciente** (`/cadastrar/paciente`)
  e **Sou profissional** (`/cadastrar/profissional`), cada um com tela e
  dados específicos; `/cadastrar` virou a escolha entre os dois perfis.
- Paciente informa telefone, nascimento, CPF opcional e alergias opcionais
  e entra ativo, sem aprovação. Profissional informa categoria,
  especialidade, conselho/número/UF, modalidades e resumo, entra pendente e
  acompanha o status de aprovação na tela do profissional; agenda e
  atendimento só são liberados depois da aprovação administrativa.
- Migration `20261225000500_cadastros_separados.sql` amplia o trigger de
  cadastro para gravar os dados específicos mantendo paciente ativo e
  profissional pendente, sem autopromoção nem autoaprovação.

## 2026-12-24 — Home logada e botão voltar

- A home passou a validar a sessão no servidor: admin, profissional e
  paciente logados são redirecionados ao próprio painel, sem ver a landing
  com atalho “Olá, nome” ao usar o botão voltar.
- Home, telas de autenticação e áreas protegidas respondem `no-store`;
  páginas restauradas do bfcache revalidam sessão/papel antes de mostrar
  conteúdo protegido.
- Login/cadastro substituem a entrada no histórico e o logout revoga a
  sessão globalmente, limpa o estado local e volta para `/entrar`.

## 2026-12-24 — Cabeçalho logado, notificações desligadas e roteamento seguro

- Com qualquer perfil logado, o cabeçalho não mostra mais Para Empresas,
  Profissionais e Pacientes; esses links são somente do visitante.
- Sino/notificações desativados por enquanto: sem ícone, contador, geração,
  API ou acesso à tabela; resíduo local antigo é purgado.
- Roteamento protegido no servidor (middleware com sessão Supabase em
  cookie + papel/status em `public.users`) e no cliente (`AuthGuard`):
  admin só `/admin`, profissional só `/profissional`, paciente só
  `/paciente`, `/agendar`, `/pronto-atendimento` e `/sala-de-espera`;
  `/consulta/[id]` só paciente/profissional participantes.
- Cadastro em produção virou real pelo Supabase Auth, com trigger que cria
  somente paciente ou profissional pendente — nunca admin. RLS/grants
  impedem autopromoção, autoaprovação e escrita cruzada; APIs demo e
  pagamento demo ficam indisponíveis em produção.

## 2026-12-24 — Correção do conflito demo x produção

- Com Supabase configurado, produção usa **somente dados reais**: painel
  administrativo monta listas/métricas das tabelas (RLS), seed demo não entra
  no estado local e resíduo demo antigo do navegador é purgado. Demo completo
  só sem Supabase, rotulado na interface.
- APIs `/api/admin/overview` e `/api/professionals` não devolvem catálogo demo
  em produção; página principal não destaca profissional demo.
- Migration `supabase/fix-admin-rls.sql`: grants para `authenticated`/`anon`,
  policies explícitas de admin e conta administrativa como superadministrador
  (rodar no SQL Editor do Supabase).

## 2026-12-24 — Nome Connect Med e conta administrativa

- Marca alterada de conect.MED para **Connect Med** na interface, títulos,
  textos, e-mails/mensagens geradas e documentação. URL
  (`conect-med.vercel.app`), repositório (`sudosuddry/conect-med`), banco e
  identificadores internos foram mantidos para não quebrar o que já funciona.
- Login real pelo Supabase Auth com **Esqueci minha senha** e página
  `/redefinir-senha`; conta administrativa `https.ddry@gmail.com` preparada
  em `supabase/admin-https-ddry.sql` (criação do usuário no painel do
  Supabase, senha forte direto no painel, nunca pelo chat).

## 1.1.0 — 2026-12-23

- **Página principal refeita** na estrutura institucional pedida por Sudo: hero
  grande em roxo profundo com ilustração própria de teleconsulta, cartões por
  público (pacientes, profissionais e empresas), faixa de conversa, soluções,
  números, especialidades, profissionais em destaque, experiências de uso e
  chamada final. Marca, textos e ilustrações próprios do Connect Med.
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
- Seção com selo em pílula, título central, botão rosa e notebook com sequência de telas próprias do Connect Med trocando ao rolar.

- Cartões com efeito glassmorphism.
- Transição direcional entre os passos do agendamento e popover de notificações nascendo do sino (badge com pop, Esc/clique fora fecham), respeitando `prefers-reduced-motion`.

## Painel administrativo Etapa 1
- Sidebar, visão geral, profissionais/pré-cadastros, pacientes, agenda, disponibilidade, suporte, auditoria e permissões; migration `supabase/admin-etapa1.sql`; admin sem acesso a prontuário/receita.
