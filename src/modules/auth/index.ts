// Módulo de Autenticação, Perfis e Roteamento
// Fronteira de domínio: sessão Supabase, papéis, cadastro separado (LGPD/CRM) e middleware.
export * as routes from "@/lib/routes";
export * as profile from "@/lib/profile";
export * as profiles from "@/lib/profiles";
export * as registration from "@/lib/registration";
export * as signOut from "@/lib/sign-out";
export * as supabaseClient from "@/lib/supabase";
export * as supabaseServer from "@/lib/supabase-server";
