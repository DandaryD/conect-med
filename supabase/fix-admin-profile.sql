-- Connect Med — correção do redirecionamento pós-login do administrador.
-- Causa: a leitura de public.users no login falhava/voltava vazia e o app
-- rebaixava o usuário para "patient" em silêncio. Esta RPC security definer
-- lê o próprio perfil sem depender da policy users_self (que chama
-- current_role(), função que lê a própria tabela users).
create or replace function public.my_profile()
returns table (name text, role public.user_role, admin_role text, email text)
language sql stable security definer set search_path = public as $$
  select u.name, u.role, u.admin_role, u.email
  from public.users u
  where u.id = auth.uid();
$$;
revoke all on function public.my_profile() from public, anon;
grant execute on function public.my_profile() to authenticated;

-- Conferência: deve retornar 1 linha, role = admin.
select email, role, admin_role from public.users where email = 'https.ddry@gmail.com';
