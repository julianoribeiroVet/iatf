-- =====================================================================
--  GESTÃO REPRODUTIVA IATF — acesso aos lotes
--  1. "Cadastrar lotes" (lote) separado de "Editar lotes" (editar)
--  2. Retiros por usuário: gr_usuarios.retiros vazio = todos os retiros
--  3. Lote já diagnosticado (DG1/DG2 ou DG geral lançado) fica travado:
--     só quem tem "Corrigir lote diagnosticado" (corrigir) altera ou exclui
--  Aplicar depois de 004_permissoes_por_perfil.sql
-- =====================================================================

-- ---------- 1 e 3: novas permissões ----------
create or replace function public.gr_permissoes_padrao(p_perfil text)
returns jsonb language sql immutable set search_path = public as $$
  select case p_perfil
    when 'Administrador'    then '{"painel":true,"agenda":true,"rel":true,"lote":true,"editar":true,"corrigir":true,"ia":true,"dg":true,"dgf":true,"excluir":true,"enviar":true,"cfg":true,"usu":true}'
    when 'Veterinário'      then '{"painel":true,"agenda":true,"rel":true,"lote":true,"editar":true,"corrigir":false,"ia":true,"dg":true,"dgf":true,"excluir":true,"enviar":true,"cfg":false,"usu":false}'
    when 'Gerente'          then '{"painel":true,"agenda":true,"rel":true,"lote":true,"editar":false,"corrigir":false,"ia":true,"dg":false,"dgf":false,"excluir":false,"enviar":true,"cfg":false,"usu":false}'
    else                         '{"painel":true,"agenda":true,"rel":false,"lote":true,"editar":false,"corrigir":false,"ia":true,"dg":false,"dgf":false,"excluir":false,"enviar":true,"cfg":false,"usu":false}'
  end::jsonb
$$;

-- Quem já tinha permissões salvas mantém o que podia: editar = o antigo "cadastrar e editar"
update public.gr_usuarios
   set permissoes = permissoes || jsonb_build_object('editar', coalesce((permissoes ->> 'lote')::boolean, false), 'corrigir', false)
 where permissoes <> '{}'::jsonb and perfil <> 'Administrador' and not (permissoes ? 'editar');
update public.gr_config c
   set cfg = jsonb_set(c.cfg, '{perfis}', (
     select jsonb_object_agg(k, case when v ? 'editar' then v
                                     else v || jsonb_build_object('editar', coalesce((v ->> 'lote')::boolean, false), 'corrigir', false) end)
       from jsonb_each(c.cfg -> 'perfis') e(k, v)))
 where c.id = 1 and jsonb_typeof(c.cfg -> 'perfis') = 'object' and c.cfg -> 'perfis' <> '{}'::jsonb;

-- Permissão efetiva: personalizada do usuário > tabela de perfis > padrão do perfil.
-- Chave ausente numa tabela antiga: "editar" segue "lote"; as demais ficam negadas.
create or replace function public.gr_pode(p text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when u.perfil = 'Administrador' then true
      else coalesce((x.t ->> p)::boolean, case when p = 'editar' then (x.t ->> 'lote')::boolean end, false) end
    from public.gr_usuarios u
    cross join lateral (select case
        when u.permissoes <> '{}'::jsonb then u.permissoes
        else coalesce((select c.cfg -> 'perfis' -> u.perfil from public.gr_config c where c.id = 1), public.gr_permissoes_padrao(u.perfil))
      end as t) x
    where u.id = auth.uid() and u.ativo and not u.troca_senha), false)
$$;

-- ---------- 2: retiros por usuário ----------
alter table public.gr_usuarios add column if not exists retiros text[] not null default '{}';

create or replace function public.gr_ve_retiro(p_fazenda text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select u.perfil = 'Administrador' or cardinality(u.retiros) = 0 or upper(coalesce(p_fazenda, '')) = any(u.retiros)
                   from public.gr_usuarios u where u.id = auth.uid()), false)
$$;
revoke all on function public.gr_ve_retiro(text) from public, anon;
grant execute on function public.gr_ve_retiro(text) to authenticated;

-- Cadastro de usuário já com os retiros liberados (vazio = todos)
drop function if exists public.gr_criar_usuario(text, text, text, jsonb, text);
create or replace function public.gr_criar_usuario(p_login text, p_nome text, p_perfil text, p_permissoes jsonb, p_senha text, p_retiros text[] default '{}')
returns public.gr_usuarios language plpgsql security definer set search_path = public, extensions as $$
declare v_login text := lower(trim(p_login)); v_email text; v_id uuid := gen_random_uuid(); v_hash text; r public.gr_usuarios;
begin
  if not public.gr_pode('usu') then raise exception 'Sem permissão para cadastrar usuários' using errcode = '42501'; end if;
  if v_login !~ '^[a-z0-9._-]{3,30}$' then raise exception 'Usuário inválido: use de 3 a 30 letras minúsculas, números, ponto, traço ou sublinhado'; end if;
  if length(coalesce(p_senha, '')) < 6 then raise exception 'A senha provisória precisa ter pelo menos 6 caracteres'; end if;
  if p_perfil not in ('Administrador','Veterinário','Gerente','Técnico de campo') then raise exception 'Perfil inválido'; end if;
  v_email := v_login || '@iatf.local';
  if exists (select 1 from auth.users where lower(email) = v_email) or exists (select 1 from public.gr_usuarios where lower(login) = v_login) then
    raise exception 'Já existe um usuário "%"', v_login;
  end if;
  v_hash := crypt(p_senha, gen_salt('bf', 10));
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email, v_hash, now(),
          '{"provider":"email","providers":["email"]}', jsonb_build_object('nome', p_nome, 'login', v_login), now(), now(), '', '', '', '');
  insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (v_id::text, v_id, jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true, 'phone_verified', false), 'email', now(), now(), now());
  insert into public.gr_usuarios (id, nome, email, login, perfil, permissoes, ativo, troca_senha, retiros)
  values (v_id, coalesce(nullif(trim(p_nome), ''), v_login), v_email, v_login, p_perfil,
          coalesce(p_permissoes, '{}'::jsonb), true, true,
          coalesce((select array_agg(distinct upper(trim(x))) from unnest(p_retiros) x where trim(x) <> ''), '{}'))
  returning * into r;
  insert into public.gr_senha_prov (id, hash) values (v_id, v_hash);
  return r;
end $$;
revoke all on function public.gr_criar_usuario(text, text, text, jsonb, text, text[]) from public, anon;
grant execute on function public.gr_criar_usuario(text, text, text, jsonb, text, text[]) to authenticated;

-- ---------- regras nos lotes ----------
create or replace function public.gr_lotes_guarda()
returns trigger language plpgsql security definer set search_path = public as $$
declare v public.gr_lotes; novo boolean := false;
begin
  if auth.uid() is null or public.gr_meu_perfil() = 'Administrador' then
    new.atualizado_em := coalesce(new.atualizado_em, now()); return new;
  end if;
  if tg_op = 'INSERT' then
    select * into v from public.gr_lotes where id = new.id;
    novo := not found;
  else
    v := old;
  end if;
  if novo then
    if not (public.gr_pode('lote') or (public.gr_pode('dg') and new.rodada > 1)) then
      raise exception 'Sem permissão para cadastrar lotes' using errcode = '42501'; end if;
    if (new.dg_data is not null or new.dg_diagnosticadas is not null or new.dg_prenhas is not null or new.dg_faltou is not null or new.ressinc is not null) and not public.gr_pode('dg') then
      raise exception 'Sem permissão para lançar DG1/DG2' using errcode = '42501'; end if;
    if (new.dgf_data is not null or new.dgf_diagnosticadas is not null or new.dgf_prenhas is not null) and not public.gr_pode('dgf') then
      raise exception 'Sem permissão para lançar DG geral' using errcode = '42501'; end if;
    return new;
  end if;
  if (new.nome, new.fazenda, new.categoria, new.estacao, new.carimbo, new.protocolo, new.rodada, new.origem_id, new.implantadas, new.d0)
     is distinct from (v.nome, v.fazenda, v.categoria, v.estacao, v.carimbo, v.protocolo, v.rodada, v.origem_id, v.implantadas, v.d0)
     and not public.gr_pode('editar') then
    raise exception 'Sem permissão para editar lotes' using errcode = '42501'; end if;
  if (new.data_ia, new.inseminadas, new.faltou_ia) is distinct from (v.data_ia, v.inseminadas, v.faltou_ia) and not (public.gr_pode('ia') or public.gr_pode('editar')) then
    raise exception 'Sem permissão para registrar IA' using errcode = '42501'; end if;
  if (new.dg_data, new.dg_diagnosticadas, new.dg_prenhas, new.dg_faltou, new.ressinc) is distinct from (v.dg_data, v.dg_diagnosticadas, v.dg_prenhas, v.dg_faltou, v.ressinc)
     and not public.gr_pode('dg') then
    raise exception 'Sem permissão para lançar DG1/DG2' using errcode = '42501'; end if;
  if (new.dgf_data, new.dgf_diagnosticadas, new.dgf_prenhas) is distinct from (v.dgf_data, v.dgf_diagnosticadas, v.dgf_prenhas)
     and not public.gr_pode('dgf') then
    raise exception 'Sem permissão para lançar DG geral' using errcode = '42501'; end if;
  -- Trava: lote com DG lançado. Ainda pode decidir a ressincronização e lançar o DG geral
  -- (quando ainda não existem); qualquer outra mudança pede "corrigir".
  if (v.dg_data is not null or v.dg_prenhas is not null or v.dgf_data is not null or v.dgf_prenhas is not null)
     and not public.gr_pode('corrigir') then
    if (new.nome, new.fazenda, new.categoria, new.estacao, new.carimbo, new.protocolo, new.rodada, new.origem_id, new.implantadas, new.d0,
        new.data_ia, new.inseminadas, new.faltou_ia, new.dg_data, new.dg_diagnosticadas, new.dg_prenhas, new.dg_faltou)
       is distinct from (v.nome, v.fazenda, v.categoria, v.estacao, v.carimbo, v.protocolo, v.rodada, v.origem_id, v.implantadas, v.d0,
        v.data_ia, v.inseminadas, v.faltou_ia, v.dg_data, v.dg_diagnosticadas, v.dg_prenhas, v.dg_faltou)
       or (v.ressinc is not null and new.ressinc is distinct from v.ressinc)
       or ((v.dgf_data is not null or v.dgf_prenhas is not null)
           and (new.dgf_data, new.dgf_diagnosticadas, new.dgf_prenhas) is distinct from (v.dgf_data, v.dgf_diagnosticadas, v.dgf_prenhas)) then
      raise exception 'Lote já diagnosticado: só quem tem a permissão "Corrigir lote diagnosticado" pode alterar' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

drop policy if exists gr_lotes_ler on public.gr_lotes;
create policy gr_lotes_ler on public.gr_lotes for select to authenticated
  using ((select public.gr_meu_perfil()) is not null and public.gr_ve_retiro(fazenda));
drop policy if exists gr_lotes_inserir on public.gr_lotes;
create policy gr_lotes_inserir on public.gr_lotes for insert to authenticated
  with check (((select public.gr_pode('lote')) or (select public.gr_pode('editar')) or (select public.gr_pode('ia'))
               or (select public.gr_pode('dg')) or (select public.gr_pode('dgf'))) and public.gr_ve_retiro(fazenda));
drop policy if exists gr_lotes_alterar on public.gr_lotes;
create policy gr_lotes_alterar on public.gr_lotes for update to authenticated
  using ((select public.gr_meu_perfil()) is not null and public.gr_ve_retiro(fazenda))
  with check (((select public.gr_pode('lote')) or (select public.gr_pode('editar')) or (select public.gr_pode('ia'))
               or (select public.gr_pode('dg')) or (select public.gr_pode('dgf'))) and public.gr_ve_retiro(fazenda));
drop policy if exists gr_lotes_excluir on public.gr_lotes;
create policy gr_lotes_excluir on public.gr_lotes for delete to authenticated
  using ((select public.gr_pode('excluir')) and public.gr_ve_retiro(fazenda)
         and ((dg_data is null and dg_prenhas is null and dgf_data is null and dgf_prenhas is null) or (select public.gr_pode('corrigir'))));
