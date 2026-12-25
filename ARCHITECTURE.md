# Arquitetura — Connect Med

O **Connect Med** adota o padrão **Monólito Modular orientado a domínios**, combinado com **Ports & Adapters** nas integrações externas.

## Módulos de domínio (`src/modules/`)

- **`auth/`**: sessão Supabase, perfis (`patient`, `professional`, `admin`), roteamento seguro (`middleware.ts`), cadastro separado e LGPD.
- **`scheduling/`**: agendamento, pronto-atendimento, plantão (`ShiftPanel`) e fila de despacho em tempo real.
- **`teleconsultation/`**: vídeo/áudio WebRTC, sinalização privada (Supabase Realtime), chat recolhível, anexos privados (Storage) e perfil de saúde.
- **`prescriptions/`**: rascunhos, seções independentes de medicamentos e exames, catálogo Anvisa, geração de PDF e verificação pública.
- **`admin/`**: backoffice isolado (`/admin`), operações, aprovações, catálogo, editorial e auditoria.

## Regras de fronteira

1. **Segurança e integridade no banco**: permissões de acesso e transações críticas vivem no Postgres (Supabase RLS e RPCs), nunca apenas no cliente.
2. **Ports & Adapters para provedores externos**: integrações substituíveis (assinatura digital em `signature.ts`, mídia/TURN em `webrtc.ts`, checkout de pagamento em `integrations.ts`) ficam isoladas em adaptadores.
3. **Evolução incremental**: os arquivos existentes em `src/lib/` permanecem compatíveis com todos os imports e testes atuais; novos desenvolvimentos devem importar a partir de `src/modules/<domínio>`.
4. **Extração futura sob demanda**: caso algum domínio exija escala isolada no futuro (ex.: SFU de vídeo ou worker de PDF), apenas esse módulo é extraído sem reescrever o restante da aplicação.
