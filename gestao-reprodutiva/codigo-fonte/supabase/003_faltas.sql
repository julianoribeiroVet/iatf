-- =====================================================================
--  GESTÃO REPRODUTIVA IATF — vacas que faltaram à IA e ao DG
--  faltou_ia : matrizes implantadas que não vieram para a IATF
--  dg_faltou : matrizes que não vieram ao DG1/DG2
--  Aplicar depois de 002_usuarios_permissoes.sql
-- =====================================================================
alter table public.gr_lotes add column if not exists faltou_ia int check (faltou_ia >= 0);
alter table public.gr_lotes add column if not exists dg_faltou int check (dg_faltou >= 0);

-- Mesmas regras de permissão: "faltou IA" anda junto com a IA; "faltou ao DG" junto com o DG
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
     and not public.gr_pode('lote') then
    raise exception 'Sem permissão para editar lotes' using errcode = '42501'; end if;
  if (new.data_ia, new.inseminadas, new.faltou_ia) is distinct from (v.data_ia, v.inseminadas, v.faltou_ia) and not (public.gr_pode('ia') or public.gr_pode('lote')) then
    raise exception 'Sem permissão para registrar IA' using errcode = '42501'; end if;
  if (new.dg_data, new.dg_diagnosticadas, new.dg_prenhas, new.dg_faltou, new.ressinc) is distinct from (v.dg_data, v.dg_diagnosticadas, v.dg_prenhas, v.dg_faltou, v.ressinc)
     and not public.gr_pode('dg') then
    raise exception 'Sem permissão para lançar DG1/DG2' using errcode = '42501'; end if;
  if (new.dgf_data, new.dgf_diagnosticadas, new.dgf_prenhas) is distinct from (v.dgf_data, v.dgf_diagnosticadas, v.dgf_prenhas)
     and not public.gr_pode('dgf') then
    raise exception 'Sem permissão para lançar DG geral' using errcode = '42501'; end if;
  return new;
end $$;
