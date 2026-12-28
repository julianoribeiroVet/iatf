-- 007 — Só o Administrador cria, altera ou troca a senha de outro Administrador
-- Antes: quem tivesse a permissão "Cadastrar usuários" podia criar um Administrador ou trocar a senha de um.
create or replace function public.gr_usuarios_guarda()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
begin
  if auth.uid() is null or coalesce(public.gr_meu_perfil(), '') = 'Administrador' then return new; end if;
  -- primeiro acesso do sistema (gr_registrar): ainda não existe Administrador ativo
  if tg_op = 'INSERT' and new.id = auth.uid()
     and not exists (select 1 from public.gr_usuarios where perfil = 'Administrador' and ativo) then return new; end if;
  if tg_op = 'INSERT' then
    if new.perfil = 'Administrador' then raise exception 'Só o Administrador cadastra outro Administrador' using errcode = '42501'; end if;
    return new;
  end if;
  if new.id = auth.uid() and new.perfil = old.perfil and new.permissoes is not distinct from old.permissoes and new.retiros is not distinct from old.retiros then
    return new; -- a própria pessoa trocando a senha provisória
  end if;
  if new.perfil = 'Administrador' or old.perfil = 'Administrador' then
    raise exception 'Só o Administrador altera um Administrador' using errcode = '42501';
  end if;
  return new;
end $function$;
revoke execute on function public.gr_usuarios_guarda() from public, anon, authenticated;
drop trigger if exists gr_usuarios_guarda on public.gr_usuarios;
create trigger gr_usuarios_guarda before insert or update on public.gr_usuarios for each row execute function public.gr_usuarios_guarda();
-- gr_redefinir_senha grava em auth.users e depois em gr_usuarios (troca_senha = true) na mesma transação:
-- quando o alvo é Administrador, o gatilho recusa e a senha também não muda.
