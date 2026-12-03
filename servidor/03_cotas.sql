-- =====================================================================
-- Rondaluz · 03 — tabela de cotas (pacote 2.2.0, 03/12/2026)
-- Cota = medida entre 2 pontos desenhada em campo (como a cota do AutoCAD).
--   pontos:   [[lat, lng], [lat, lng]]
--   medida_m: medida da trena (opcional); vazia = vale a distância do mapa
-- Só ACRESCENTA (tabela nova): a 2.1.x continua funcionando com o banco depois deste .sql.
-- Pode rodar mais de uma vez.   sudo ./rondaluz.sh sql sql-projeto/03_cotas.sql
-- =====================================================================

create table if not exists public.cotas (
  id             uuid primary key,          -- gerado no celular (funciona offline)
  tarefa_id      uuid not null references public.tarefas(id) on delete cascade,
  pontos         jsonb not null,
  medida_m       numeric(9,2),
  observacoes    text not null default '',
  criado_por     uuid references public.perfis(id) on delete set null default auth.uid(),
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now()
);

create index if not exists cotas_tarefa_idx on public.cotas (tarefa_id);

alter table public.cotas enable row level security;

drop policy if exists cotas_ler on public.cotas;
create policy cotas_ler on public.cotas for select to authenticated
  using (public.eh_lider() or public.tarefa_eh_minha(tarefa_id));

drop policy if exists cotas_criar on public.cotas;
create policy cotas_criar on public.cotas for insert to authenticated
  with check (public.eh_lider() or public.tarefa_eh_minha(tarefa_id));

drop policy if exists cotas_alterar on public.cotas;
create policy cotas_alterar on public.cotas for update to authenticated
  using (public.eh_lider() or public.tarefa_eh_minha(tarefa_id))
  with check (public.eh_lider() or public.tarefa_eh_minha(tarefa_id));

drop policy if exists cotas_excluir on public.cotas;
create policy cotas_excluir on public.cotas for delete to authenticated
  using (public.eh_lider() or public.tarefa_eh_minha(tarefa_id));

grant select, insert, update, delete on table public.cotas to authenticated;

drop trigger if exists cotas_atualizado on public.cotas;
create trigger cotas_atualizado
  before update on public.cotas
  for each row execute function public.tocar_atualizado();

-- Avisa o PostgREST da tabela nova
notify pgrst, 'reload schema';

-- Conferência (esperado: sim | sim | 4 | sim)
select
  (select case when to_regclass('public.cotas') is not null then 'sim' else 'não' end)            as tabela_cotas,
  (select case when relrowsecurity then 'sim' else 'não' end from pg_class where oid = 'public.cotas'::regclass) as rls_ligado,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'cotas')         as regras_de_acesso,
  (select case when has_table_privilege('authenticated', 'public.cotas', 'insert') then 'sim' else 'não' end) as liberada_para_o_app;
