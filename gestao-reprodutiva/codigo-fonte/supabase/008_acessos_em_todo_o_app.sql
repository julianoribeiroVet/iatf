-- 008 — Usuários e acessos valem para o app inteiro (calendário, hormônios, estoque e Gestão à Vista)
begin;

-- O que não está marcado não é permitido. As permissões novas (vercal, vergav, verest, cal) seguem a mais próxima até serem salvas.
create or replace function public.gr_pode(p text)
 returns boolean language sql stable security definer set search_path to 'public'
as $function$
  select coalesce((
    select case when u.perfil = 'Administrador' then true
      else coalesce((x.t ->> p)::boolean, case p
        when 'vercal' then (x.t ->> 'agenda')::boolean
        when 'vergav' then (x.t ->> 'painel')::boolean
        when 'verest' then (x.t ->> 'estoque')::boolean
        when 'cal' then coalesce((x.t ->> 'ia')::boolean, false) or coalesce((x.t ->> 'editar')::boolean, false)
        end, false) end
    from public.gr_usuarios u
    cross join lateral (select case
        when u.permissoes <> '{}'::jsonb then u.permissoes
        else coalesce((select c.cfg -> 'perfis' -> u.perfil from public.gr_config c where c.id = 1), public.gr_permissoes_padrao(u.perfil))
      end as t) x
    where u.id = auth.uid() and u.ativo and not u.troca_senha), false)
$function$;

-- Estoque de sêmen: só lê quem pode ver
drop policy if exists gi_docs_ler on public.gi_docs;
create policy gi_docs_ler on public.gi_docs for select to authenticated
  using ((select public.gr_meu_perfil()) is not null and (chave <> 'est' or (select public.gr_pode('verest')) or (select public.gr_pode('estoque'))));

-- Calendário e hormônios ficam no mesmo documento: cada parte só muda com a sua permissão
create or replace function public.gi_docs_guarda()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare k text;
begin
  if auth.uid() is null or new.chave <> 'em' or coalesce(public.gr_meu_perfil(), '') = 'Administrador' then return new; end if;
  if not public.gr_pode('cfg') then
    foreach k in array array['config','estacoes'] loop
      if old.valor ? k then new.valor := jsonb_set(new.valor, array[k], old.valor -> k); end if;
    end loop;
  end if;
  if not public.gr_pode('estoque') then
    foreach k in array array['produtos','semen','botijoes','movs'] loop
      if old.valor ? k then new.valor := jsonb_set(new.valor, array[k], old.valor -> k); end if;
    end loop;
  end if;
  return new;
end $function$;
revoke execute on function public.gi_docs_guarda() from public, anon, authenticated;
drop trigger if exists gi_docs_guarda on public.gi_docs;
create trigger gi_docs_guarda before update on public.gi_docs for each row execute function public.gi_docs_guarda();

-- Lotes: quem só confirma manejos e muda datas no calendário ("cal") também grava
drop policy if exists gr_lotes_inserir on public.gr_lotes;
create policy gr_lotes_inserir on public.gr_lotes for insert to authenticated
  with check (((select public.gr_pode('lote')) or (select public.gr_pode('editar')) or (select public.gr_pode('ia')) or (select public.gr_pode('dg')) or (select public.gr_pode('dgf')) or (select public.gr_pode('cal'))) and public.gr_ve_retiro(fazenda));
drop policy if exists gr_lotes_alterar on public.gr_lotes;
create policy gr_lotes_alterar on public.gr_lotes for update to authenticated
  using ((select public.gr_meu_perfil()) is not null and public.gr_ve_retiro(fazenda))
  with check (((select public.gr_pode('lote')) or (select public.gr_pode('editar')) or (select public.gr_pode('ia')) or (select public.gr_pode('dg')) or (select public.gr_pode('dgf')) or (select public.gr_pode('cal'))) and public.gr_ve_retiro(fazenda));

-- Trava dos lotes: datas e plano do calendário pedem "editar" ou "cal"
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
  if (new.nome, new.fazenda, new.categoria, new.estacao, new.carimbo, new.protocolo, new.rodada, new.origem_id, new.implantadas)
     is distinct from (v.nome, v.fazenda, v.categoria, v.estacao, v.carimbo, v.protocolo, v.rodada, v.origem_id, v.implantadas)
     and not public.gr_pode('editar') then
    raise exception 'Sem permissão para editar lotes' using errcode = '42501'; end if;
  -- datas: quem edita o lote ou quem mexe no calendário
  if new.d0 is distinct from v.d0 and not (public.gr_pode('editar') or public.gr_pode('cal')) then
    raise exception 'Sem permissão para mudar datas' using errcode = '42501'; end if;
  if new.data_ia is distinct from v.data_ia and not (public.gr_pode('ia') or public.gr_pode('editar') or public.gr_pode('cal')) then
    raise exception 'Sem permissão para mudar datas' using errcode = '42501'; end if;
  if v.extras -> 'em' is not null and not (public.gr_pode('cal') or public.gr_pode('editar')) and exists (
       select 1 from unnest(array['datas','horas','ajustes','plano','touros','protR1','protRess']) k
       where new.extras -> 'em' -> k is distinct from v.extras -> 'em' -> k) then
    raise exception 'Sem permissão para alterar o calendário' using errcode = '42501'; end if;
  if (new.inseminadas, new.faltou_ia) is distinct from (v.inseminadas, v.faltou_ia) and not (public.gr_pode('ia') or public.gr_pode('editar')) then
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

commit;
