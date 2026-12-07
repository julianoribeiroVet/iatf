-- =====================================================================
--  GESTÃO REPRODUTIVA IATF — usuários criados pelo administrador
--  * login por nome de usuário (ex.: gerente), sem precisar de e-mail
--  * senha provisória definida pelo administrador; troca obrigatória no 1º acesso
--  * permissões marcadas uma a uma para cada usuário (perfil = sugestão inicial)
--  * perfil "Operador" passa a se chamar "Técnico de campo"
--  Aplicar depois de schema.sql. Nenhuma senha fica gravada neste arquivo.
-- =====================================================================

alter table public.gr_usuarios add column if not exists login text;
alter table public.gr_usuarios add column if not exists permissoes jsonb not null default '{}'::jsonb;
alter table public.gr_usuarios add column if not exists troca_senha boolean not null default false;
create unique index if not exists gr_usuarios_login_idx on public.gr_usuarios (lower(login));

alter table public.gr_usuarios drop constraint if exists gr_usuarios_perfil_check;
update public.gr_usuarios set perfil = 'Técnico de campo' where perfil = 'Operador';
alter table public.gr_usuarios alter column perfil set default 'Técnico de campo';
alter table public.gr_usuarios add constraint gr_usuarios_perfil_check
  check (perfil in ('Administrador','Veterinário','Gerente','Técnico de campo'));

-- Hash da senha provisória (para saber se a pessoa já trocou). Sem política: ninguém lê pela API.
create table if not exists public.gr_senha_prov (
  id   uuid primary key references public.gr_usuarios(id) on delete cascade,
  hash text not null
);
alter table public.gr_senha_prov enable row level security;
revoke all on public.gr_senha_prov from anon, authenticated;

-- Permissões padrão de cada perfil (o administrador pode mudar usuário por usuário)
create or replace function public.gr_permissoes_padrao(p_perfil text)
returns jsonb language sql immutable set search_path = public as $$
  select case p_perfil
    when 'Administrador'    then '{"lote":true,"ia":true,"dg":true,"dgf":true,"excluir":true,"rel":true,"cfg":true,"usu":true}'
    when 'Veterinário'      then '{"lote":true,"ia":true,"dg":true,"dgf":true,"excluir":true,"rel":true,"cfg":false,"usu":false}'
    when 'Gerente'          then '{"lote":true,"ia":true,"dg":false,"dgf":false,"excluir":false,"rel":true,"cfg":false,"usu":false}'
    else                         '{"lote":true,"ia":true,"dg":false,"dgf":false,"excluir":false,"rel":false,"cfg":false,"usu":false}'
  end::jsonb
$$;
update public.gr_usuarios set permissoes = public.gr_permissoes_padrao(perfil) where permissoes = '{}'::jsonb;

-- Perfil de quem está logado; nulo se bloqueado ou se ainda não trocou a senha provisória
create or replace function public.gr_meu_perfil()
returns text language sql stable security definer set search_path = public as $$
  select perfil from public.gr_usuarios where id = auth.uid() and ativo and not troca_senha
$$;

-- Tem a permissão? (Administrador tem todas)
create or replace function public.gr_pode(p text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select perfil = 'Administrador' or coalesce((permissoes ->> p)::boolean, false)
                   from public.gr_usuarios where id = auth.uid() and ativo and not troca_senha), false)
$$;

-- Cadastro feito por quem tem a permissão "usu"
create or replace function public.gr_criar_usuario(p_login text, p_nome text, p_perfil text, p_permissoes jsonb, p_senha text)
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
  insert into public.gr_usuarios (id, nome, email, login, perfil, permissoes, ativo, troca_senha)
  values (v_id, coalesce(nullif(trim(p_nome), ''), v_login), v_email, v_login, p_perfil,
          coalesce(p_permissoes, public.gr_permissoes_padrao(p_perfil)), true, true)
  returning * into r;
  insert into public.gr_senha_prov (id, hash) values (v_id, v_hash);
  return r;
end $$;

-- Administrador define nova senha provisória (a pessoa troca no próximo acesso)
create or replace function public.gr_redefinir_senha(p_id uuid, p_senha text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare v_hash text;
begin
  if not public.gr_pode('usu') then raise exception 'Sem permissão' using errcode = '42501'; end if;
  if length(coalesce(p_senha, '')) < 6 then raise exception 'A senha precisa ter pelo menos 6 caracteres'; end if;
  if p_id = auth.uid() then raise exception 'Para a sua própria senha use "Trocar minha senha"'; end if;
  v_hash := crypt(p_senha, gen_salt('bf', 10));
  update auth.users set encrypted_password = v_hash, updated_at = now() where id = p_id;
  if not found then raise exception 'Usuário não encontrado'; end if;
  update public.gr_usuarios set troca_senha = true where id = p_id;
  insert into public.gr_senha_prov (id, hash) values (p_id, v_hash) on conflict (id) do update set hash = excluded.hash;
end $$;

-- Chamada pelo app depois que a pessoa troca a senha: libera o acesso
create or replace function public.gr_senha_trocada()
returns public.gr_usuarios language plpgsql security definer set search_path = public as $$
declare r public.gr_usuarios; v_atual text; v_prov text;
begin
  if auth.uid() is null then raise exception 'É preciso estar logado'; end if;
  select encrypted_password into v_atual from auth.users where id = auth.uid();
  select hash into v_prov from public.gr_senha_prov where id = auth.uid();
  if v_prov is not null and v_atual = v_prov then raise exception 'A senha ainda é a provisória'; end if;
  delete from public.gr_senha_prov where id = auth.uid();
  update public.gr_usuarios set troca_senha = false where id = auth.uid() returning * into r;
  return r;
end $$;

-- Cadastro automático só para quem entrou por outro caminho: fica bloqueado como Técnico de campo
create or replace function public.gr_registrar(p_nome text default '')
returns public.gr_usuarios language plpgsql security definer set search_path = public as $$
declare r public.gr_usuarios; tem_admin boolean; v_email text;
begin
  if auth.uid() is null then raise exception 'É preciso estar logado'; end if;
  select * into r from public.gr_usuarios where id = auth.uid();
  if found then return r; end if;
  perform pg_advisory_xact_lock(724001);
  select exists(select 1 from public.gr_usuarios where perfil = 'Administrador' and ativo) into tem_admin;
  select email into v_email from auth.users where id = auth.uid();
  insert into public.gr_usuarios (id, nome, email, perfil, permissoes, ativo)
  values (auth.uid(), coalesce(nullif(trim(p_nome), ''), v_email), v_email,
          case when tem_admin then 'Técnico de campo' else 'Administrador' end,
          public.gr_permissoes_padrao(case when tem_admin then 'Técnico de campo' else 'Administrador' end), not tem_admin)
  returning * into r;
  return r;
end $$;

-- Regras por permissão nos lotes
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
    if (new.dg_data is not null or new.dg_diagnosticadas is not null or new.dg_prenhas is not null or new.ressinc is not null) and not public.gr_pode('dg') then
      raise exception 'Sem permissão para lançar DG1/DG2' using errcode = '42501'; end if;
    if (new.dgf_data is not null or new.dgf_diagnosticadas is not null or new.dgf_prenhas is not null) and not public.gr_pode('dgf') then
      raise exception 'Sem permissão para lançar DG geral' using errcode = '42501'; end if;
    return new;
  end if;
  if (new.nome, new.fazenda, new.categoria, new.estacao, new.carimbo, new.protocolo, new.rodada, new.origem_id, new.implantadas, new.d0)
     is distinct from (v.nome, v.fazenda, v.categoria, v.estacao, v.carimbo, v.protocolo, v.rodada, v.origem_id, v.implantadas, v.d0)
     and not public.gr_pode('lote') then
    raise exception 'Sem permissão para editar lotes' using errcode = '42501'; end if;
  if (new.data_ia, new.inseminadas) is distinct from (v.data_ia, v.inseminadas) and not (public.gr_pode('ia') or public.gr_pode('lote')) then
    raise exception 'Sem permissão para registrar IA' using errcode = '42501'; end if;
  if (new.dg_data, new.dg_diagnosticadas, new.dg_prenhas, new.ressinc) is distinct from (v.dg_data, v.dg_diagnosticadas, v.dg_prenhas, v.ressinc)
     and not public.gr_pode('dg') then
    raise exception 'Sem permissão para lançar DG1/DG2' using errcode = '42501'; end if;
  if (new.dgf_data, new.dgf_diagnosticadas, new.dgf_prenhas) is distinct from (v.dgf_data, v.dgf_diagnosticadas, v.dgf_prenhas)
     and not public.gr_pode('dgf') then
    raise exception 'Sem permissão para lançar DG geral' using errcode = '42501'; end if;
  return new;
end $$;

drop policy if exists gr_lotes_inserir on public.gr_lotes;
create policy gr_lotes_inserir on public.gr_lotes for insert to authenticated
  with check ((select public.gr_pode('lote')) or (select public.gr_pode('ia')) or (select public.gr_pode('dg')) or (select public.gr_pode('dgf')));
drop policy if exists gr_lotes_alterar on public.gr_lotes;
create policy gr_lotes_alterar on public.gr_lotes for update to authenticated
  using ((select public.gr_meu_perfil()) is not null)
  with check ((select public.gr_pode('lote')) or (select public.gr_pode('ia')) or (select public.gr_pode('dg')) or (select public.gr_pode('dgf')));
drop policy if exists gr_lotes_excluir on public.gr_lotes;
create policy gr_lotes_excluir on public.gr_lotes for delete to authenticated
  using ((select public.gr_pode('excluir')));
drop policy if exists gr_config_admin on public.gr_config;
create policy gr_config_admin on public.gr_config for update to authenticated
  using ((select public.gr_pode('cfg'))) with check ((select public.gr_pode('cfg')));
drop policy if exists gr_usuarios_admin on public.gr_usuarios;
create policy gr_usuarios_admin on public.gr_usuarios for update to authenticated
  using ((select public.gr_pode('usu')) and id <> (select auth.uid()))
  with check ((select public.gr_pode('usu')) and id <> (select auth.uid()));

revoke all on function public.gr_criar_usuario(text, text, text, jsonb, text) from public, anon;
grant execute on function public.gr_criar_usuario(text, text, text, jsonb, text) to authenticated;
revoke all on function public.gr_redefinir_senha(uuid, text) from public, anon;
grant execute on function public.gr_redefinir_senha(uuid, text) to authenticated;
revoke all on function public.gr_senha_trocada() from public, anon;
grant execute on function public.gr_senha_trocada() to authenticated;
revoke all on function public.gr_pode(text) from public, anon;
grant execute on function public.gr_pode(text) to authenticated;
