-- 009 — Perfil "Escritório" e exclusão de usuário
begin;
alter table public.gr_usuarios drop constraint if exists gr_usuarios_perfil_check;
alter table public.gr_usuarios add constraint gr_usuarios_perfil_check
  check (perfil in ('Administrador','Veterinário','Gerente','Escritório','Técnico de campo'));

-- cadastro aceita o perfil novo (muda só a lista de perfis da função)
do $do$
declare d text := pg_get_functiondef('public.gr_criar_usuario(text,text,text,jsonb,text,text[])'::regprocedure);
        de text := $x$('Administrador','Veterinário','Gerente','Técnico de campo')$x$;
begin
  if position('''Escritório''' in d) = 0 then
    if position(de in d) = 0 then raise exception 'gr_criar_usuario diferente do esperado'; end if;
    execute replace(d, de, $x$('Administrador','Veterinário','Gerente','Escritório','Técnico de campo')$x$);
  end if;
end $do$;

-- tabela de permissões do perfil (o Administrador muda em Configurações > Perfis de acesso)
update public.gr_config set cfg = jsonb_set(cfg, '{perfis,Escritório}',
  '{"painel":true,"agenda":true,"vercal":true,"vergav":true,"verest":false,"rel":false,"lote":false,"editar":false,"corrigir":false,"ia":false,"dg":false,"dgf":false,"cal":false,"excluir":false,"enviar":false,"estoque":false,"cfg":false,"usu":false}'::jsonb), atualizado_em = now()
 where id = 1 and cfg ? 'perfis' and not (cfg -> 'perfis' ? 'Escritório');

create or replace function public.gr_excluir_usuario(p_id uuid)
 returns void language plpgsql security definer set search_path to 'public'
as $function$
begin
  if coalesce(public.gr_meu_perfil(), '') <> 'Administrador' then raise exception 'Só o Administrador exclui usuários' using errcode = '42501'; end if;
  if p_id = auth.uid() then raise exception 'Você não pode excluir o seu próprio usuário'; end if;
  if not exists (select 1 from public.gr_usuarios where id = p_id) then raise exception 'Usuário não encontrado'; end if;
  if exists (select 1 from public.mp_usuarios where id = p_id) then
    delete from public.gr_usuarios where id = p_id; -- a mesma conta também entra no app Pastos: tira só o acesso a este app
  else
    delete from auth.users where id = p_id; -- apaga a conta; gr_usuarios vai junto
  end if;
end $function$;
revoke execute on function public.gr_excluir_usuario(uuid) from public, anon;
grant execute on function public.gr_excluir_usuario(uuid) to authenticated;
commit;
