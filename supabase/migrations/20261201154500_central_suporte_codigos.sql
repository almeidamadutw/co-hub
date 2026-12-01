-- Vincula a emissão avulsa de código a um ticket aprovado, sem alterar o
-- código entregue na criação inicial de uma conta ativa.
alter table private.recuperacao_senha_solicitacoes
  add column if not exists central_ticket_id uuid references public.suporte_tickets(id) on delete set null;

create unique index if not exists central_suporte_um_codigo_emitido_por_ticket
  on private.recuperacao_senha_solicitacoes (central_ticket_id)
  where central_ticket_id is not null and estado in ('enviado', 'concluido');

create or replace function public.central_suporte_alvo_codigo(p_actor_id uuid, p_ticket_id uuid)
returns table (profile_id uuid, nome text, email text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ticket public.suporte_tickets%rowtype;
  v_alvo uuid;
  v_ids uuid[];
begin
  if public.central_suporte_role(p_actor_id) is distinct from 'support' then
    raise exception using errcode = 'PT403', message = 'Somente o suporte pode emitir códigos.';
  end if;

  select * into v_ticket from public.suporte_tickets where id = p_ticket_id;
  if not found then
    raise exception using errcode = 'PT404', message = 'Chamado não encontrado.';
  end if;
  if v_ticket.etapa <> 'em_execucao' or v_ticket.decidido_em is null
    or v_ticket.sistema <> 'mentoria'
    or v_ticket.categoria not in ('codigo', 'alteracao_senha', 'acesso', 'ativacao_acesso')
  then
    raise exception using errcode = 'PT409', message = 'Abra um chamado de acesso da Mentoria aprovado e em execução.';
  end if;
  if exists (
    select 1 from private.recuperacao_senha_solicitacoes as pedido
    where pedido.central_ticket_id = p_ticket_id and pedido.estado in ('enviado', 'concluido')
  ) then
    raise exception using errcode = 'PT409', message = 'Já foi emitido um código para este chamado.';
  end if;

  if v_ticket.usuario_id is not null and (
    v_ticket.login_alvo is null
    or v_ticket.role_usuario is distinct from 'suporte'
    or not v_ticket.identidade_verificada
  ) then
    v_alvo := v_ticket.usuario_id;
  else
    select array_agg(perfil.id) into v_ids
    from public.profiles as perfil
    where lower(btrim(perfil.email)) = lower(btrim(coalesce(v_ticket.login_alvo, v_ticket.email_usuario)))
      and perfil.excluido_em is null;
    if cardinality(v_ids) = 1 then
      v_alvo := v_ids[1];
    end if;
  end if;

  return query
  select perfil.id, perfil.nome::text, perfil.email::text
  from public.profiles as perfil
  where perfil.id = v_alvo and perfil.excluido_em is null
    and lower(btrim(coalesce(perfil.status, 'ativo'))) = 'ativo'
    and lower(btrim(perfil.email)) ~ '^[a-z0-9._+%-]{1,64}@ceoclubmentoria\.com\.br$'
    and (v_ticket.login_alvo is null or lower(btrim(perfil.email)) = v_ticket.login_alvo);

  if not found then
    raise exception using errcode = 'PT409', message = 'O chamado precisa estar vinculado a um login ativo da Mentoria.';
  end if;
end;
$$;

create or replace function public.central_suporte_reservar_codigo(
  p_actor_id uuid, p_ticket_id uuid, p_profile_id uuid
)
returns table (acao text, solicitacao_id uuid, profile_id uuid, email text, nome text, role text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_alvo uuid;
  v_reserva record;
begin
  perform 1 from public.suporte_tickets where id = p_ticket_id for update;
  perform 1 from public.profiles where id = p_profile_id for update;

  select alvo.profile_id into v_alvo
  from public.central_suporte_alvo_codigo(p_actor_id, p_ticket_id) as alvo;
  if v_alvo is distinct from p_profile_id then
    raise exception using errcode = 'PT403', message = 'Este chamado não autoriza a emissão para a conta informada.';
  end if;

  select * into v_reserva
  from public.recuperacao_senha_reservar(p_profile_id, null, 'suporte', p_actor_id);
  if v_reserva.acao is distinct from 'enviar' then
    raise exception using errcode = 'PT409', message = 'Existe uma emissão em andamento para esta conta. Tente novamente em instantes.';
  end if;

  update private.recuperacao_senha_solicitacoes
    set central_ticket_id = p_ticket_id
    where id = v_reserva.solicitacao_id;

  return query select v_reserva.acao, v_reserva.solicitacao_id, v_reserva.profile_id,
                      v_reserva.email, v_reserva.nome, v_reserva.role;
end;
$$;

create or replace function public.central_suporte_finalizar_codigo(
  p_solicitacao_id uuid, p_sucesso boolean, p_erro_codigo text
)
returns table (profile_id uuid, origem text, estado text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pedido private.recuperacao_senha_solicitacoes%rowtype;
  v_ticket public.suporte_tickets%rowtype;
  v_final record;
  v_nome text;
  v_sucesso boolean := false;
begin
  select * into v_pedido from private.recuperacao_senha_solicitacoes
    where id = p_solicitacao_id and central_ticket_id is not null;
  if not found then
    raise exception using errcode = 'PT404', message = 'Emissão vinculada não encontrada.';
  end if;

  select * into v_ticket from public.suporte_tickets
    where id = v_pedido.central_ticket_id for update;
  select * into v_pedido from private.recuperacao_senha_solicitacoes
    where id = p_solicitacao_id;
  if v_pedido.estado <> 'reservado' then
    return query select v_pedido.profile_id, v_pedido.origem, v_pedido.estado;
    return;
  end if;

  if p_sucesso and v_ticket.etapa = 'em_execucao' then
    perform 1 from public.profiles where id = v_pedido.profile_id for update;
    begin
      select alvo.profile_id = v_pedido.profile_id into v_sucesso
      from public.central_suporte_alvo_codigo(v_pedido.actor_id, v_pedido.central_ticket_id) as alvo;
    exception when sqlstate 'PT403' or sqlstate 'PT404' or sqlstate 'PT409' then
      v_sucesso := false;
    end;
  end if;

  select * into v_final from public.recuperacao_senha_finalizar_envio(
    p_solicitacao_id,
    coalesce(v_sucesso, false),
    case when v_sucesso then null else coalesce(p_erro_codigo, 'codigo_sem_autorizacao') end
  );

  if v_final.estado = 'enviado' then
    select perfil.nome into v_nome from public.profiles as perfil where perfil.id = v_pedido.actor_id;
    if not v_ticket.identidade_verificada then
      update public.suporte_tickets set identidade_verificada = true,
        updated_at = clock_timestamp(), atualizado_em = clock_timestamp()
      where id = v_ticket.id;
      insert into public.central_suporte_events (ticket_id, action, actor_id, actor_name, from_stage, to_stage)
      values (v_ticket.id, 'identity_verified', v_pedido.actor_id, v_nome, v_ticket.etapa, v_ticket.etapa);
    end if;
    insert into public.central_suporte_events (ticket_id, action, actor_id, actor_name, from_stage, to_stage)
    values (v_ticket.id, 'access_code_issued', v_pedido.actor_id, v_nome, v_ticket.etapa, v_ticket.etapa);
  end if;

  return query select v_final.profile_id, v_final.origem, v_final.estado;
end;
$$;

revoke all on function public.central_suporte_alvo_codigo(uuid,uuid),
  public.central_suporte_reservar_codigo(uuid,uuid,uuid),
  public.central_suporte_finalizar_codigo(uuid,boolean,text)
  from public, anon, authenticated;
grant execute on function public.central_suporte_alvo_codigo(uuid,uuid),
  public.central_suporte_reservar_codigo(uuid,uuid,uuid),
  public.central_suporte_finalizar_codigo(uuid,boolean,text)
  to service_role;
