-- =====================================================================
-- Rondaluz · 04 — poste existente/novo e cor da estrutura (04/12/2026)
--   pontos.situacao_poste: 'existente' (padrão) ou 'novo' — poste novo sai em vermelho no mapa e no croqui
--   estruturas.cor:        cor escolhida na ficha (#rrggbb); padrão = roxo #7a3fb0
-- Só ACRESCENTA (colunas com valor padrão): a 2.2.0 continua funcionando com o banco depois deste .sql.
-- Pontos e estruturas antigos ficam "existente" e roxo.
-- Pode rodar mais de uma vez.   sudo ./rondaluz.sh sql sql-projeto/04_poste_novo_e_cor_estrutura.sql
-- =====================================================================

alter table public.pontos add column if not exists situacao_poste text not null default 'existente';
alter table public.pontos drop constraint if exists pontos_situacao_poste_check;
alter table public.pontos add constraint pontos_situacao_poste_check
  check (situacao_poste in ('existente', 'novo'));

alter table public.estruturas add column if not exists cor text not null default '#7a3fb0';
alter table public.estruturas drop constraint if exists estruturas_cor_check;
alter table public.estruturas add constraint estruturas_cor_check
  check (cor ~ '^#[0-9a-f]{6}$');

-- Avisa o PostgREST das colunas novas
notify pgrst, 'reload schema';

-- Conferência (esperado: sim | sim | sim | sim)
select
  (select case when count(*) = 1 then 'sim' else 'não' end from information_schema.columns
    where table_schema = 'public' and table_name = 'pontos' and column_name = 'situacao_poste')          as coluna_situacao_poste,
  (select case when count(*) = 1 then 'sim' else 'não' end from information_schema.columns
    where table_schema = 'public' and table_name = 'estruturas' and column_name = 'cor')                as coluna_cor_estrutura,
  (select case when has_column_privilege('authenticated', 'public.pontos', 'situacao_poste', 'update') then 'sim' else 'não' end) as poste_liberado_para_o_app,
  (select case when has_column_privilege('authenticated', 'public.estruturas', 'cor', 'update') then 'sim' else 'não' end)        as cor_liberada_para_o_app;
