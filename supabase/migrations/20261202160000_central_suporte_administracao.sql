-- Keep connector input and credentials out of the ticket history.
create table if not exists private.central_support_admin_operations (
  id uuid primary key,
  ticket_id uuid not null references public.suporte_tickets(id) on delete restrict,
  actor_id uuid not null,
  action text not null,
  resource text not null,
  status text not null default 'pending' check (status in ('pending','succeeded','rejected','uncertain')),
  created_at timestamptz not null default clock_timestamp(),
  finished_at timestamptz
);

alter table private.central_support_admin_operations enable row level security;
revoke all on private.central_support_admin_operations from public, anon, authenticated, service_role;

create unique index if not exists central_support_admin_open_operation
  on private.central_support_admin_operations (ticket_id, action)
  where status in ('pending','succeeded','uncertain');

create or replace function public.central_support_admin_claim(
  p_id uuid, p_ticket_id uuid, p_actor_id uuid, p_system text,
  p_unit text, p_action text, p_resource text
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  current_ticket public.suporte_tickets%rowtype;
  allowed text[];
begin
  if public.central_suporte_role(p_actor_id) is distinct from 'support' then
    raise exception using errcode = 'PT403', message = 'Somente o suporte pode executar alterações.';
  end if;

  allowed := case p_action
    when 'account.create' then array['acesso','ativacao_acesso']
    when 'account.update' then array['acesso','ativacao_acesso','desativacao_acesso','troca_perfil']
    when 'account.archive' then array['desativacao_acesso']
    when 'integration.sync' then array['mudanca','problema_tecnico','bug']
    when 'account.code' then array['codigo','alteracao_senha','ativacao_acesso','acesso']
    when 'integration.update' then array['mudanca','problema_tecnico','bug']
    when 'integration.check' then array['mudanca','problema_tecnico','bug']
  end;
  if allowed is null or p_resource is null or length(p_resource) > 180 then
    raise exception using errcode = 'PT400', message = 'Operação inválida.';
  end if;

  select * into current_ticket from public.suporte_tickets where id=p_ticket_id for update;
  if not found or current_ticket.sistema is distinct from p_system
    or current_ticket.unidade is distinct from p_unit
    or current_ticket.etapa is distinct from 'em_execucao'
    or current_ticket.aprovador_id is null or current_ticket.decidido_em is null
    or not coalesce(current_ticket.categoria=any(allowed),false)
  then
    raise exception using errcode = 'PT403', message = 'Selecione um chamado aprovado em execução do mesmo sistema, unidade e tipo de alteração.';
  end if;

  insert into private.central_support_admin_operations (id,ticket_id,actor_id,action,resource)
  values (p_id,p_ticket_id,p_actor_id,p_action,p_resource);
end;
$$;

create or replace function public.central_support_admin_finish(p_id uuid, p_actor_id uuid, p_status text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  operation private.central_support_admin_operations%rowtype;
  actor_name text;
begin
  if p_status is null or p_status not in ('succeeded','rejected','uncertain') then return false; end if;

  update private.central_support_admin_operations set status=p_status, finished_at=clock_timestamp()
  where id=p_id and actor_id=p_actor_id and status='pending' returning * into operation;
  if not found then return false; end if;

  select nome into actor_name from public.profiles where id=p_actor_id;
  insert into public.central_suporte_events (ticket_id,action,actor_id,actor_name,note)
  values (operation.ticket_id,
    case p_status when 'succeeded' then 'admin_executed' when 'rejected' then 'admin_rejected' else 'admin_uncertain' end,
    p_actor_id,actor_name,operation.action || ' · ' || operation.resource);
  return true;
end;
$$;

create or replace function private.central_support_admin_check_close()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.etapa='concluido' and old.etapa is distinct from new.etapa and exists (
    select 1 from private.central_support_admin_operations
    where ticket_id=new.id and status='pending' and created_at>now()-interval '2 minutes'
  ) then
    raise exception using errcode = 'PT409', message = 'Espere a alteração terminar antes de concluir.';
  end if;
  return new;
end;
$$;

drop trigger if exists central_support_admin_check_close on public.suporte_tickets;
create trigger central_support_admin_check_close before update of etapa on public.suporte_tickets
  for each row execute function private.central_support_admin_check_close();

revoke all on function private.central_support_admin_check_close() from public, anon, authenticated, service_role;
revoke all on function public.central_support_admin_claim(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
revoke all on function public.central_support_admin_finish(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.central_support_admin_claim(uuid,uuid,uuid,text,text,text,text),
  public.central_support_admin_finish(uuid,uuid,text) to service_role;
