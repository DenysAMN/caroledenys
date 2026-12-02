begin;

-- 01/12/2026: confirmar PIX pelo painel sem comprovante do convidado e
-- valor livre a partir de R$ 10. Aditiva: o código antigo continua funcionando.

-- Marca de disponibilidade para o painel saber que CONFIRM_PIX existe no banco.
create or replace function public.admin_confirm_pix_ready() returns boolean
language sql security definer set search_path = public, pg_temp
as $$ select true $$;

-- Mesmo corpo de 20261003000000_admin_management.sql, com a ação CONFIRM_PIX.
create or replace function public.admin_manage_reservation(
  p_claim_id uuid, p_action text, p_reason text, p_actor uuid
) returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_claim public.claims;
  v_gift public.gifts;
  v_new_status public.claim_status;
begin
  if p_actor is null or p_action is null or p_action not in ('CANCEL', 'RECEIVE', 'REOPEN', 'CONFIRM_PIX')
     or p_reason is null or length(btrim(p_reason)) not between 3 and 300 then
    raise exception 'ENTRADA_INVALIDA';
  end if;
  select * into v_claim from public.claims where id = p_claim_id for update;
  if not found then raise exception 'RESERVA_NAO_ENCONTRADA'; end if;
  select * into v_gift from public.gifts where id = v_claim.gift_id for update;
  if not found then raise exception 'PRESENTE_NAO_ENCONTRADO'; end if;

  if p_action = 'CANCEL' then
    -- Pagamentos confirmados não são cancelados nem estornados por esta função.
    if v_claim.status not in ('RESERVADO', 'AGUARDANDO_PAGAMENTO', 'EM_ANALISE') then
      raise exception 'STATUS_INVALIDO';
    end if;
    v_new_status := 'CANCELADO';
    if v_gift.type = 'COTAS' then
      if v_claim.shares is null or v_claim.shares < 1 or v_gift.shares_taken < v_claim.shares then
        raise exception 'COTAS_INCONSISTENTES';
      end if;
      update public.gifts set shares_taken = shares_taken - v_claim.shares,
        status = case when status = 'OCULTO' then status else 'DISPONIVEL'::public.gift_status end
        where id = v_gift.id;
    elsif v_gift.type = 'LINK' then
      update public.gifts set status = case when status = 'OCULTO' then status else 'DISPONIVEL'::public.gift_status end
        where id = v_gift.id;
    end if;
  elsif p_action = 'CONFIRM_PIX' then
    -- O noivo conferiu o PIX no extrato; o comprovante do convidado é dispensado.
    if v_gift.type not in ('COTAS', 'LIVRE')
       or v_claim.status not in ('AGUARDANDO_PAGAMENTO', 'EM_ANALISE', 'EXPIRADO') then
      raise exception 'STATUS_INVALIDO';
    end if;
    v_new_status := 'PAGO';
    if v_gift.type = 'COTAS' and v_claim.status = 'EXPIRADO' then
      -- A expiração devolveu as cotas; retoma só se ainda couberem.
      if v_claim.shares is null or v_claim.shares < 1 then
        raise exception 'COTAS_INCONSISTENTES';
      end if;
      if v_gift.shares_taken + v_claim.shares > v_gift.total_shares then
        raise exception 'COTAS_INDISPONIVEIS';
      end if;
      update public.gifts set shares_taken = shares_taken + v_claim.shares,
        status = case when status = 'OCULTO' then status
                      when shares_taken + v_claim.shares >= total_shares then 'CONCLUIDO'::public.gift_status
                      else status end
        where id = v_gift.id;
    end if;
    update public.claims set paid_at = now() where id = v_claim.id;
  elsif p_action = 'RECEIVE' then
    if v_gift.type <> 'LINK' or v_claim.status <> 'RESERVADO' then raise exception 'STATUS_INVALIDO'; end if;
    v_new_status := 'RECEBIDO';
    update public.gifts set status = case when status = 'OCULTO' then status else 'CONCLUIDO'::public.gift_status end where id = v_gift.id;
  else
    if v_gift.type <> 'LINK' or v_claim.status <> 'RECEBIDO' then raise exception 'STATUS_INVALIDO'; end if;
    v_new_status := 'RESERVADO';
    update public.gifts set status = case when status = 'OCULTO' then status else 'RESERVADO'::public.gift_status end where id = v_gift.id;
  end if;
  -- Mantém identificação, recado e comprovante privado para consulta histórica.
  update public.claims set status = v_new_status where id = v_claim.id;
  insert into public.admin_activity(actor_id, action, entity_id, reason, before_data, after_data)
    values(p_actor, p_action, v_claim.id, btrim(p_reason),
      jsonb_build_object('status', v_claim.status, 'gift_id', v_claim.gift_id, 'shares', v_claim.shares),
      jsonb_build_object('status', v_new_status));
end;
$$;

revoke all on function public.admin_confirm_pix_ready() from public, anon, authenticated;
revoke all on function public.admin_manage_reservation(uuid, text, text, uuid) from public, anon, authenticated;
grant execute on function public.admin_confirm_pix_ready() to service_role;
grant execute on function public.admin_manage_reservation(uuid, text, text, uuid) to service_role;

-- Valor livre: mínimo fixo de R$ 10 (1000 centavos). COTAS e LINK não mudam.
alter table public.gifts alter column min_cents set default 1000;
update public.gifts set min_cents = 1000 where type = 'LIVRE';

commit;
