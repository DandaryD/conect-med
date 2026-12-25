-- Conta administrativa do Connect Med: https.ddry@gmail.com
-- Passo 1 (painel): Supabase Dashboard -> Authentication -> Users -> Add user
--   -> Create new user: e-mail https.ddry@gmail.com, senha forte gerada
--   direto no painel (nunca pelo chat), marcar Auto Confirm User.
-- Passo 2: rode este SQL no SQL Editor para ligar o perfil admin.
insert into public.users (id, name, email, role)
select id, 'Lucas Dandary', email, 'admin'
from auth.users
where email = 'https.ddry@gmail.com'
on conflict (id) do update set role = 'admin', name = excluded.name;

-- Conferência (deve retornar 1 linha, role = admin):
select email, role from public.users where email = 'https.ddry@gmail.com';
