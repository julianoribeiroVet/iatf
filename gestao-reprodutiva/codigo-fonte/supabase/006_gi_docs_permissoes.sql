-- 006 — Permissões dos documentos compartilhados do app integrado (tabela gi_docs)
-- Antes: qualquer usuário ativo alterava qualquer documento, inclusive "reset" (que limpa todos os aparelhos).
-- Agora: estoque de sêmen exige "estoque"; calendário/hormônios exige "estoque" ou "cfg"; metas e cores exigem "cfg".
-- "reset" só é gravado pela função gi_excluir_tudo (Administrador).
begin;

-- "estoque" não marcado no perfil vale como liberado, igual ao app (o Gerente tem "estoque": false e continua bloqueado)
create or replace function public.gr_pode(p text)
 returns boolean language sql stable security definer set search_path to 'public'
as $function$
  select coalesce((
    select case when u.perfil = 'Administrador' then true
      else coalesce((x.t ->> p)::boolean, case when p = 'editar' then (x.t ->> 'lote')::boolean when p = 'estoque' then true end, false) end
    from public.gr_usuarios u
    cross join lateral (select case
        when u.permissoes <> '{}'::jsonb then u.permissoes
        else coalesce((select c.cfg -> 'perfis' -> u.perfil from public.gr_config c where c.id = 1), public.gr_permissoes_padrao(u.perfil))
      end as t) x
    where u.id = auth.uid() and u.ativo and not u.troca_senha), false)
$function$;

create or replace function public.gi_pode_doc(p_chave text)
 returns boolean language sql stable set search_path to 'public'
as $function$
  select case p_chave
    when 'est' then public.gr_pode('estoque')
    when 'em' then public.gr_pode('estoque') or public.gr_pode('cfg')
    when 'gavcfg' then public.gr_pode('cfg')
    when 'tema' then public.gr_pode('cfg')
    else false end
$function$;
revoke execute on function public.gi_pode_doc(text) from public, anon;
grant execute on function public.gi_pode_doc(text) to authenticated;

drop policy if exists gi_docs_inserir on public.gi_docs;
drop policy if exists gi_docs_alterar on public.gi_docs;
create policy gi_docs_inserir on public.gi_docs for insert to authenticated with check (public.gi_pode_doc(chave));
create policy gi_docs_alterar on public.gi_docs for update to authenticated using (public.gi_pode_doc(chave)) with check (public.gi_pode_doc(chave));

revoke delete, truncate, references, trigger on public.gi_docs from authenticated;
commit;
