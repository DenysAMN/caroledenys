begin;

-- 02/12/2026: reordenar presentes arrastando no painel (como as fotos).
-- Aditiva e idempotente: só cria funções; a tabela gifts não muda.

-- Marca de disponibilidade para o painel saber que a reordenação existe no banco.
create or replace function public.admin_gift_reorder_ready() returns boolean
language sql security definer set search_path = public, pg_temp
as $$ select true $$;

-- p_ids: todos os presentes na ordem nova. p_expected: a ordem que a tela leu
-- (sort_order, id). Se a ordem no banco mudou desde a leitura (outra aba, presente
-- novo ou editado), recusa com ORDEM_ALTERADA e não grava nada.
create or replace function public.admin_reorder_gifts(p_ids uuid[], p_expected uuid[])
returns integer
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_current uuid[];
  v_total integer;
begin
  if p_ids is null or p_expected is null
     or cardinality(p_ids) < 1 or cardinality(p_ids) > 1000
     or cardinality(p_ids) <> cardinality(p_expected)
     or array_position(p_ids, null) is not null or array_position(p_expected, null) is not null
     or (select count(distinct x) from unnest(p_ids) as x) <> cardinality(p_ids) then
    raise exception 'ENTRADA_INVALIDA';
  end if;

  -- Trava todas as linhas para a leitura e a gravação valerem juntas.
  select coalesce(array_agg(id order by sort_order, id), '{}') into v_current
    from (select id, sort_order from public.gifts order by sort_order, id for update) as g;

  if v_current is distinct from p_expected then
    raise exception 'ORDEM_ALTERADA';
  end if;
  if exists (select 1 from unnest(p_ids) as x where not (x = any(v_current))) then
    raise exception 'LISTA_INVALIDA';
  end if;

  -- Passo de 10 deixa espaço para ajustar um número pelo formulário depois.
  update public.gifts as g set sort_order = (o.ord * 10)::int
    from unnest(p_ids) with ordinality as o(id, ord)
    where g.id = o.id and g.sort_order is distinct from (o.ord * 10)::int;

  v_total := cardinality(p_ids);
  return v_total;
end;
$$;

revoke all on function public.admin_gift_reorder_ready() from public, anon, authenticated;
revoke all on function public.admin_reorder_gifts(uuid[], uuid[]) from public, anon, authenticated;
grant execute on function public.admin_gift_reorder_ready() to service_role;
grant execute on function public.admin_reorder_gifts(uuid[], uuid[]) to service_role;

commit;
