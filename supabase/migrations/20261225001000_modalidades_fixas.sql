-- Connect Med — modalidades fixas: toda consulta tem videochamada e chat.
-- O profissional não escolhe modalidades no cadastro.
alter table public.professionals
  alter column modalities set default array['video', 'chat'];
update public.professionals set modalities = array['video', 'chat'];
