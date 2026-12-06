-- =====================================================================
--  GESTÃO REPRODUTIVA IATF — banco no Supabase (projeto Gestão em Pecuária)
--  Todas as tabelas usam o prefixo gr_ para não se misturar com as demais.
--  Perfis: Administrador, Veterinário, Gerente, Operador
--  Para recriar em outro projeto: cole este arquivo no SQL Editor e execute.
-- =====================================================================

-- ---------- Usuários do app (ligados ao login do Supabase) ----------
create table if not exists public.gr_usuarios (
  id         uuid primary key references auth.users(id) on delete cascade,
  nome       text not null default '',
  email      text,
  perfil     text not null default 'Operador'
             check (perfil in ('Administrador','Veterinário','Gerente','Operador')),
  ativo      boolean not null default false,
  criado_em  timestamptz not null default now()
);

-- ---------- Lotes (IATF inicial e ressincronizações) ----------
create table if not exists public.gr_lotes (
  id                  text primary key,
  nome                text not null,
  fazenda             text,
  categoria           text not null check (categoria in ('Novilhas','Primíparas','Multíparas','Solteiras','Outro')),
  estacao             text,
  carimbo             text,
  protocolo           text,
  rodada              int  not null default 1 check (rodada >= 1),
  origem_id           text references public.gr_lotes(id) on delete cascade deferrable initially deferred,
  implantadas         int  not null check (implantadas > 0),
  d0                  date,
  data_ia             date,
  inseminadas         int  check (inseminadas >= 0),
  dg_data             date,
  dg_diagnosticadas   int  check (dg_diagnosticadas >= 0),
  dg_prenhas          int  check (dg_prenhas >= 0),
  ressinc             text check (ressinc in ('sim','nao')),
  dgf_data            date,
  dgf_diagnosticadas  int  check (dgf_diagnosticadas >= 0),
  dgf_prenhas         int  check (dgf_prenhas >= 0),
  criado_em           timestamptz,
  atualizado_em       timestamptz not null default now(),
  criado_por          text,
  constraint gr_dg_ok  check (dg_prenhas is null or dg_diagnosticadas is null or dg_prenhas <= dg_diagnosticadas),
  constraint gr_dgf_ok check (dgf_prenhas is null or dgf_diagnosticadas is null or dgf_prenhas <= dgf_diagnosticadas)
);
create index if not exists gr_lotes_origem_idx on public.gr_lotes(origem_id);
create index if not exists gr_lotes_estacao_idx on public.gr_lotes(estacao, fazenda);

-- ---------- Configuração (uma linha só) ----------
create table if not exists public.gr_config (
  id            int primary key default 1 check (id = 1),
  cfg           jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now()
);
insert into public.gr_config (id, cfg) values (1, '{}'::jsonb) on conflict (id) do nothing;

-- ---------- Funções ----------
-- Perfil de quem está logado (nulo se não cadastrado ou bloqueado)
create or replace function public.gr_meu_perfil()
returns text language sql stable security definer set search_path = public as $$
  select perfil from public.gr_usuarios where id = auth.uid() and ativo
$$;

-- Cadastro no primeiro login: a primeira pessoa vira Administrador; as demais entram
-- como Operador bloqueado até o administrador liberar.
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
  insert into public.gr_usuarios (id, nome, email, perfil, ativo)
  values (auth.uid(), coalesce(nullif(trim(p_nome), ''), v_email), v_email,
          case when tem_admin then 'Operador' else 'Administrador' end, not tem_admin)
  returning * into r;
  return r;
end $$;

-- Gerente e Operador não lançam nem alteram DG, decisão de ressincronização ou DG final
create or replace function public.gr_lotes_guarda()
returns trigger language plpgsql security definer set search_path = public as $$
declare p text := public.gr_meu_perfil(); v public.gr_lotes;
begin
  if auth.uid() is null or p in ('Administrador','Veterinário') then
    new.atualizado_em := coalesce(new.atualizado_em, now()); return new;
  end if;
  if tg_op = 'INSERT' then
    select * into v from public.gr_lotes where id = new.id;
    if not found then
      if new.dg_data is not null or new.dg_diagnosticadas is not null or new.dg_prenhas is not null
         or new.ressinc is not null or new.dgf_data is not null or new.dgf_diagnosticadas is not null or new.dgf_prenhas is not null then
        raise exception 'Somente Administrador ou Veterinário lançam diagnóstico' using errcode = '42501';
      end if;
      return new;
    end if;
  else
    v := old;
  end if;
  if (new.dg_data, new.dg_diagnosticadas, new.dg_prenhas, new.ressinc, new.dgf_data, new.dgf_diagnosticadas, new.dgf_prenhas)
     is distinct from (v.dg_data, v.dg_diagnosticadas, v.dg_prenhas, v.ressinc, v.dgf_data, v.dgf_diagnosticadas, v.dgf_prenhas) then
    raise exception 'Somente Administrador ou Veterinário alteram diagnóstico' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists gr_lotes_guarda on public.gr_lotes;
create trigger gr_lotes_guarda before insert or update on public.gr_lotes
  for each row execute function public.gr_lotes_guarda();

revoke all on function public.gr_registrar(text) from public, anon;
grant execute on function public.gr_registrar(text) to authenticated;
revoke all on function public.gr_meu_perfil() from public, anon;
grant execute on function public.gr_meu_perfil() to authenticated;
revoke all on function public.gr_lotes_guarda() from public, anon, authenticated;

-- ---------- Segurança por linha (RLS) ----------
alter table public.gr_usuarios enable row level security;
alter table public.gr_lotes    enable row level security;
alter table public.gr_config   enable row level security;

drop policy if exists gr_usuarios_ler on public.gr_usuarios;
create policy gr_usuarios_ler on public.gr_usuarios for select to authenticated
  using (id = (select auth.uid()) or (select public.gr_meu_perfil()) is not null);
drop policy if exists gr_usuarios_admin on public.gr_usuarios;
create policy gr_usuarios_admin on public.gr_usuarios for update to authenticated
  using ((select public.gr_meu_perfil()) = 'Administrador')
  with check ((select public.gr_meu_perfil()) = 'Administrador');

drop policy if exists gr_lotes_ler on public.gr_lotes;
create policy gr_lotes_ler on public.gr_lotes for select to authenticated
  using ((select public.gr_meu_perfil()) is not null);
drop policy if exists gr_lotes_inserir on public.gr_lotes;
create policy gr_lotes_inserir on public.gr_lotes for insert to authenticated
  with check ((select public.gr_meu_perfil()) is not null);
drop policy if exists gr_lotes_alterar on public.gr_lotes;
create policy gr_lotes_alterar on public.gr_lotes for update to authenticated
  using ((select public.gr_meu_perfil()) is not null)
  with check ((select public.gr_meu_perfil()) is not null);
drop policy if exists gr_lotes_excluir on public.gr_lotes;
create policy gr_lotes_excluir on public.gr_lotes for delete to authenticated
  using ((select public.gr_meu_perfil()) in ('Administrador','Veterinário'));

drop policy if exists gr_config_ler on public.gr_config;
create policy gr_config_ler on public.gr_config for select to authenticated
  using ((select public.gr_meu_perfil()) is not null);
drop policy if exists gr_config_admin on public.gr_config;
create policy gr_config_admin on public.gr_config for update to authenticated
  using ((select public.gr_meu_perfil()) = 'Administrador')
  with check ((select public.gr_meu_perfil()) = 'Administrador');

-- ---------- Tempo real (alterações chegam nos outros aparelhos) ----------
do $$ begin
  begin alter publication supabase_realtime add table public.gr_lotes;  exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.gr_config; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.gr_usuarios; exception when duplicate_object then null; end;
end $$;
