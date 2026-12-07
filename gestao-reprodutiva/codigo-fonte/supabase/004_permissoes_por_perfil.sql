-- =====================================================================
--  GESTÃO REPRODUTIVA IATF — permissões definidas POR PERFIL
--  O Administrador marca em Configurações → Perfis de acesso o que cada perfil
--  pode ver e fazer; fica em gr_config.cfg->'perfis'. Um usuário só tem
--  permissões próprias se o administrador personalizar (gr_usuarios.permissoes
--  não vazio). Administrador sempre pode tudo.
--  Aplicar depois de 003_faltas.sql
-- =====================================================================

-- Padrões (usados enquanto o administrador não salvar a tabela de perfis)
create or replace function public.gr_permissoes_padrao(p_perfil text)
returns jsonb language sql immutable set search_path = public as $$
  select case p_perfil
    when 'Administrador'    then '{"painel":true,"agenda":true,"rel":true,"lote":true,"ia":true,"dg":true,"dgf":true,"excluir":true,"enviar":true,"cfg":true,"usu":true}'
    when 'Veterinário'      then '{"painel":true,"agenda":true,"rel":true,"lote":true,"ia":true,"dg":true,"dgf":true,"excluir":true,"enviar":true,"cfg":false,"usu":false}'
    when 'Gerente'          then '{"painel":true,"agenda":true,"rel":true,"lote":true,"ia":true,"dg":false,"dgf":false,"excluir":false,"enviar":true,"cfg":false,"usu":false}'
    else                         '{"painel":true,"agenda":true,"rel":false,"lote":true,"ia":true,"dg":false,"dgf":false,"excluir":false,"enviar":true,"cfg":false,"usu":false}'
  end::jsonb
$$;

-- Usuários (exceto Administrador) passam a seguir o perfil
update public.gr_usuarios set permissoes = '{}'::jsonb where perfil <> 'Administrador';

-- Permissão efetiva: personalizada do usuário > tabela de perfis > padrão do perfil
create or replace function public.gr_pode(p text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select case
      when u.perfil = 'Administrador' then true
      when u.permissoes <> '{}'::jsonb then coalesce((u.permissoes ->> p)::boolean, false)
      when (select c.cfg -> 'perfis' -> u.perfil from public.gr_config c where c.id = 1) is not null
        then coalesce(((select c.cfg -> 'perfis' -> u.perfil from public.gr_config c where c.id = 1) ->> p)::boolean, false)
      else coalesce((public.gr_permissoes_padrao(u.perfil) ->> p)::boolean, false)
    end
    from public.gr_usuarios u where u.id = auth.uid() and u.ativo and not u.troca_senha), false)
$$;

-- Só o Administrador muda a tabela de perfis (quem tem "configurações" muda o resto)
create or replace function public.gr_config_guarda()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and (new.cfg -> 'perfis') is distinct from (old.cfg -> 'perfis')
     and coalesce(public.gr_meu_perfil(), '') <> 'Administrador' then
    raise exception 'Somente o Administrador altera as permissões dos perfis' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists gr_config_guarda on public.gr_config;
create trigger gr_config_guarda before update on public.gr_config for each row execute function public.gr_config_guarda();
revoke all on function public.gr_config_guarda() from public, anon, authenticated;
