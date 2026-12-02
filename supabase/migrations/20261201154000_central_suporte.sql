-- A Central de Suporte acrescenta aprovação, comprovação e notificações à
-- tabela já usada pela Mentoria e pelos pedidos de recuperação de acesso.

alter table public.suporte_tickets
  add column if not exists sistema text not null default 'mentoria',
  add column if not exists unidade text default 'mentoria',
  add column if not exists etapa text,
  add column if not exists legado boolean not null default false,
  add column if not exists identidade_verificada boolean not null default false,
  add column if not exists login_alvo text,
  add column if not exists encaminhado_em timestamptz,
  add column if not exists encaminhado_por_id uuid,
  add column if not exists encaminhado_para_id uuid,
  add column if not exists aprovador_id uuid,
  add column if not exists aprovador_nome text,
  add column if not exists decidido_em timestamptz,
  add column if not exists motivo_decisao text,
  add column if not exists comprovante_texto text,
  add column if not exists comprovante_path text,
  add column if not exists central_idempotencia uuid;

update public.suporte_tickets
set etapa = case status
      when 'resolvido' then 'concluido'
      when 'aberto' then 'novo'
      else 'triagem'
    end,
    legado = true,
    identidade_verificada = usuario_id is not null and origem = 'portal'
where etapa is null;

alter table public.suporte_tickets
  alter column etapa set default 'novo',
  alter column etapa set not null,
  drop constraint if exists suporte_tickets_categoria_check,
  drop constraint if exists central_suporte_sistema_check,
  drop constraint if exists central_suporte_unidade_check,
  drop constraint if exists central_suporte_etapa_check,
  drop constraint if exists central_suporte_login_check,
  drop constraint if exists central_suporte_fechamento_check,
  drop constraint if exists central_suporte_decisao_check;

alter table public.suporte_tickets
  add constraint suporte_tickets_categoria_check check (categoria in (
    'problema_tecnico', 'alteracao_senha', 'duvida_aula', 'duvida_financeira',
    'duvida_atividade', 'outro', 'codigo', 'acesso', 'mudanca', 'bug',
    'ativacao_acesso', 'desativacao_acesso', 'troca_perfil'
  )),
  add constraint central_suporte_sistema_check check (sistema in (
    'mentoria', 'avera', 'nezva', 'lyrva', 'sterya', 're-human', 'cc-one'
  )),
  add constraint central_suporte_unidade_check check (unidade in (
    'sorocaba', 'salto', 'mentoria', 'outra'
  )),
  add constraint central_suporte_etapa_check check (etapa in (
    'novo', 'triagem', 'aguardando_dra', 'aprovado', 'negado', 'em_execucao', 'concluido'
  )),
  add constraint central_suporte_login_check check (
    login_alvo is null or (
      sistema = 'mentoria'
      and categoria in ('codigo', 'alteracao_senha', 'ativacao_acesso')
      and login_alvo ~ '^[a-z0-9._+%-]{1,64}@ceoclubmentoria[.]com[.]br$'
    )
  ),
  add constraint central_suporte_fechamento_check check (
    (status = 'resolvido') = (etapa in ('concluido', 'negado'))
    and (
      etapa <> 'concluido'
      or (legado and decidido_em is null)
      or nullif(btrim(comprovante_texto), '') is not null
      or comprovante_path is not null
    )
  ),
  add constraint central_suporte_decisao_check check (
    etapa in ('novo', 'triagem', 'aguardando_dra')
    or (legado and etapa = 'concluido')
    or (aprovador_id is not null and decidido_em is not null)
  );

create unique index if not exists central_suporte_idempotencia
  on public.suporte_tickets (central_idempotencia)
  where central_idempotencia is not null;

create index if not exists central_suporte_fila
  on public.suporte_tickets (etapa, updated_at desc);
create index if not exists central_suporte_filtros
  on public.suporte_tickets (sistema, unidade, categoria, updated_at desc);
create index if not exists central_suporte_encaminhados
  on public.suporte_tickets (encaminhado_para_id, updated_at desc)
  where encaminhado_para_id is not null;

create table if not exists public.central_suporte_approvers (
  singleton boolean primary key default true check (singleton),
  profile_id uuid not null references public.profiles (id) on delete cascade
);

create table if not exists public.central_suporte_events (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.suporte_tickets (id) on delete restrict,
  action text not null,
  actor_id uuid,
  actor_name text,
  from_stage text,
  to_stage text,
  note text,
  created_at timestamptz not null default clock_timestamp()
);

alter table public.central_suporte_events
  add column if not exists event_sequence bigint generated always as identity;

create index if not exists central_suporte_events_ticket_sequence
  on public.central_suporte_events (ticket_id, event_sequence);

insert into public.central_suporte_events (ticket_id, action, actor_id, actor_name, created_at)
select ticket.id, 'created', case when ticket.identidade_verificada then ticket.usuario_id end,
    case when ticket.origem = 'sistema' then 'Sistema CEO Club' else ticket.nome_usuario end,
    coalesce(ticket.created_at, ticket.criado_em, now())
from public.suporte_tickets as ticket
where ticket.legado and not exists (
  select 1 from public.central_suporte_events as event
  where event.ticket_id = ticket.id and event.action = 'created'
);

create table if not exists public.central_suporte_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  ticket_id uuid not null references public.suporte_tickets (id) on delete cascade,
  kind text not null check (kind in ('new_ticket', 'approval_requested', 'approval_decided')),
  read_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  unique (recipient_id, ticket_id, kind)
);

create index if not exists central_suporte_notifications_unread
  on public.central_suporte_notifications (recipient_id, created_at desc)
  where read_at is null;

create table if not exists public.support_whatsapp_jobs (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.suporte_tickets (id) on delete cascade,
  kind text not null check (kind = 'new_ticket'),
  recipient text not null check (recipient = 'suporte'),
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed', 'skipped')),
  attempt_count integer not null default 0 check (attempt_count between 0 and 5),
  next_attempt_at timestamptz not null default clock_timestamp(),
  lease_token uuid,
  lease_expires_at timestamptz,
  provider_id text,
  last_error text,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  unique (ticket_id, kind, recipient)
);

create index if not exists support_whatsapp_jobs_pending
  on public.support_whatsapp_jobs (next_attempt_at)
  where status = 'pending';
create index if not exists support_whatsapp_jobs_expired
  on public.support_whatsapp_jobs (lease_expires_at)
  where status = 'sending';

create schema if not exists private;
create table if not exists private.central_suporte_rate (
  bucket text primary key,
  expires_at timestamptz not null,
  hits integer not null check (hits > 0)
);
create index if not exists central_suporte_rate_expiry on private.central_suporte_rate (expires_at);

alter table public.central_suporte_approvers enable row level security;
alter table public.central_suporte_events enable row level security;
alter table public.central_suporte_notifications enable row level security;
alter table public.support_whatsapp_jobs enable row level security;
alter table private.central_suporte_rate enable row level security;

revoke all on public.central_suporte_approvers, public.central_suporte_events,
  public.central_suporte_notifications, public.support_whatsapp_jobs,
  private.central_suporte_rate from public, anon, authenticated, service_role;
grant select on public.central_suporte_approvers, public.central_suporte_events,
  public.central_suporte_notifications, public.support_whatsapp_jobs to service_role;
grant update (read_at) on public.central_suporte_notifications to service_role;
grant insert, update, delete on public.central_suporte_approvers to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'central-suporte-comprovantes', 'central-suporte-comprovantes', false, 3145728,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- Protege os comprovantes também contra permissões amplas de outros buckets.
do $storage_policy$
begin
  if pg_has_role(current_user, (select relowner from pg_class where oid = 'storage.objects'::regclass), 'USAGE') then
    drop policy if exists central_suporte_comprovantes_privados on storage.objects;
    create policy central_suporte_comprovantes_privados on storage.objects
      as restrictive for all to anon, authenticated
      using (bucket_id <> 'central-suporte-comprovantes')
      with check (bucket_id <> 'central-suporte-comprovantes');
  elsif not (select relrowsecurity from pg_class where oid = 'storage.objects'::regclass)
    or exists (
      select 1 from pg_policies
      where schemaname = 'storage' and tablename = 'objects' and permissive = 'PERMISSIVE'
        and md5(concat_ws('|', policyname, roles::text, cmd, qual, with_check)) not in (
          -- Políticas vigentes limitadas a ceo-club-biblioteca e ceo-club-materiais.
          '11e483c5068858cb0767bafc0850eae8', 'c7363a09531dde2d0afdc7ef9e6a180b',
          'cd1311faa3b18c64ab24f15579da24bd', '5ceb857b752bfaa5d10909324fe227b4',
          'c2d51efb3ac5352d0dca85f02e2dc4eb'
        )
    )
  then
    raise exception 'Revise as políticas de storage.objects antes de habilitar o bucket de comprovantes.';
  end if;
end
$storage_policy$;

create or replace function public.central_suporte_role(p_actor_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (
      select 1 from public.central_suporte_approvers as aprovador
      where aprovador.profile_id = perfil.id
    ) then 'approver'
    when lower(btrim(perfil.role)) = 'suporte' then 'support'
    else 'requester'
  end
  from public.profiles as perfil
  where perfil.id = p_actor_id
    and perfil.excluido_em is null
    and coalesce(nullif(lower(btrim(perfil.status)), ''), 'ativo') = 'ativo'
    and lower(btrim(perfil.role)) in ('suporte', 'mentor', 'mentorado', 'financeiro');
$$;

create or replace function public.central_suporte_current_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select public.central_suporte_role(auth.uid());
$$;

create or replace function public.central_suporte_access(p_actor_id uuid)
returns table (role text, approver_configured boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select public.central_suporte_role(p_actor_id), exists (
    select 1 from public.central_suporte_approvers as aprovador
    where public.central_suporte_role(aprovador.profile_id) = 'approver'
  );
$$;

-- As páginas administrativas antigas só consultam os campos básicos.
-- Decisões, comprovantes e contatos retornam pelo endpoint autorizado.
revoke select on public.suporte_tickets from authenticated;
grant select (
  id, usuario_id, nome_usuario, email_usuario, tipo_usuario, categoria,
  assunto, mensagem, status, prioridade, origem, criado_em, atualizado_em,
  role_usuario, resposta, created_at, updated_at, resolvido_em, responsavel_id,
  responsavel_nome, assumido_em, primeira_resposta_em, resolvido_por_id,
  resolvido_por_nome
) on public.suporte_tickets to authenticated;

drop policy if exists suporte_tickets_select_proprio on public.suporte_tickets;
drop policy if exists suporte_tickets_select_suporte on public.suporte_tickets;
create policy suporte_tickets_select_proprio on public.suporte_tickets
  for select to authenticated
  using ((select public.central_suporte_current_role()) is not null and usuario_id = (select auth.uid()));
create policy suporte_tickets_select_suporte on public.suporte_tickets
  for select to authenticated
  using ((select public.central_suporte_current_role()) = 'support');

drop policy if exists suporte_ticket_mensagens_select_suporte on public.suporte_ticket_mensagens;
create policy suporte_ticket_mensagens_select_suporte on public.suporte_ticket_mensagens
  for select to authenticated
  using ((select public.central_suporte_current_role()) = 'support');

create or replace function private.central_suporte_notify(
  p_ticket_id uuid, p_kind text, p_recipient_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_recipient_id is null then
    insert into public.central_suporte_notifications (recipient_id, ticket_id, kind)
    select perfil.id, p_ticket_id, p_kind
    from public.profiles as perfil
    where lower(btrim(perfil.role)) = 'suporte'
      and public.central_suporte_role(perfil.id) = 'support'
    on conflict do nothing;
  else
    insert into public.central_suporte_notifications (recipient_id, ticket_id, kind)
    values (p_recipient_id, p_ticket_id, p_kind)
    on conflict do nothing;
  end if;

  if p_kind = 'new_ticket' then
    insert into public.support_whatsapp_jobs (ticket_id, kind, recipient)
    values (p_ticket_id, 'new_ticket', 'suporte')
    on conflict do nothing;
  end if;
end;
$$;

create or replace function private.central_suporte_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.central_suporte_events (ticket_id, action, actor_id, actor_name, to_stage)
  values (
    new.id, 'created',
    case when new.identidade_verificada then new.usuario_id end,
    case when new.origem = 'sistema' then 'Sistema CEO Club' else new.nome_usuario end,
    new.etapa
  );
  perform private.central_suporte_notify(new.id, 'new_ticket');
  return new;
end;
$$;

drop trigger if exists central_suporte_after_insert on public.suporte_tickets;
create trigger central_suporte_after_insert
  after insert on public.suporte_tickets
  for each row execute function private.central_suporte_after_insert();

create or replace function private.central_suporte_bump_rate(p_bucket text, p_limit integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_window_end timestamptz := date_trunc('hour', now()) + interval '1 hour';
  v_hits integer;
begin
  insert into private.central_suporte_rate (bucket, expires_at, hits)
  values (p_bucket, v_window_end, 1)
  on conflict (bucket) do update
  set hits = case
        when central_suporte_rate.expires_at <= now() then 1
        else central_suporte_rate.hits + 1
      end,
      expires_at = excluded.expires_at
  returning hits into v_hits;

  if v_hits > p_limit then
    raise exception using errcode = 'PT429', message = 'Limite de solicitações atingido. Tente novamente mais tarde.';
  end if;
end;
$$;

create or replace function public.central_suporte_create(
  p_actor_id uuid,
  p_sistema text,
  p_unidade text,
  p_categoria text,
  p_assunto text,
  p_mensagem text,
  p_nome text default null,
  p_email text default null,
  p_rate_bucket text default null,
  p_idempotencia uuid default null,
  p_login_alvo text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nome text := btrim(coalesce(p_nome, ''));
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_perfil_role text;
  v_central_role text := public.central_suporte_role(p_actor_id);
  v_login text := nullif(lower(btrim(coalesce(p_login_alvo, ''))), '');
  v_requires_login boolean := p_sistema = 'mentoria'
    and p_categoria in ('codigo', 'alteracao_senha', 'ativacao_acesso');
  v_ticket public.suporte_tickets%rowtype;
  v_assunto text := btrim(coalesce(p_assunto, ''));
  v_mensagem text := btrim(coalesce(p_mensagem, ''));
begin
  if p_actor_id is not null then
    if v_central_role is null then
      raise exception using errcode = 'PT403', message = 'Sua conta não pode abrir tickets.';
    end if;
    select nome, email, role into v_nome, v_email, v_perfil_role
    from public.profiles where id = p_actor_id;
  elsif p_rate_bucket is null or p_rate_bucket !~ '^[a-f0-9]{64}$'
      or char_length(v_nome) not between 2 and 120
      or char_length(v_email) > 254
      or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  then
    raise exception using errcode = 'PT400', message = 'Informe nome e e-mail válidos para abrir o ticket.';
  end if;

  if char_length(v_assunto) not between 3 and 160
    or char_length(v_mensagem) not between 5 and 5000
    or p_sistema is null or p_sistema not in ('mentoria', 'avera', 'nezva', 'lyrva', 'sterya', 're-human', 'cc-one')
    or p_unidade is null or p_unidade not in ('sorocaba', 'salto', 'mentoria', 'outra')
    or p_categoria is null or p_categoria not in (
      'problema_tecnico', 'alteracao_senha', 'duvida_aula', 'duvida_financeira',
      'duvida_atividade', 'outro', 'codigo', 'acesso', 'mudanca', 'bug',
      'ativacao_acesso', 'desativacao_acesso', 'troca_perfil'
    )
  then
    raise exception using errcode = 'PT400', message = 'Confira os dados do ticket.';
  end if;

  if v_login ~ '^[a-z0-9._+%-]{1,64}@ceoclubmentoria$' then
    v_login := v_login || '.com.br';
  end if;
  if (p_actor_id is null and v_requires_login and v_login is null)
    or (v_login is not null and (not v_requires_login
      or v_login !~ '^[a-z0-9._+%-]{1,64}@ceoclubmentoria[.]com[.]br$'))
  then
    raise exception using errcode = 'PT400', message = 'Informe o login da Mentoria no formato nome@ceoclubmentoria.';
  end if;
  if p_actor_id is not null and v_central_role <> 'support' and v_login is not null
    and v_login is distinct from lower(btrim(v_email))
  then
    raise exception using errcode = 'PT403', message = 'Use o login vinculado à sua conta.';
  end if;

  if p_idempotencia is not null then
    perform pg_advisory_xact_lock(hashtextextended('central-suporte:' || p_idempotencia::text, 0));
    select * into v_ticket
    from public.suporte_tickets where central_idempotencia = p_idempotencia;
    if found then
      if v_ticket.usuario_id is not distinct from p_actor_id
        and (p_actor_id is not null or v_ticket.email_usuario = v_email)
        and v_ticket.sistema = p_sistema and v_ticket.unidade = p_unidade
        and v_ticket.categoria = p_categoria and v_ticket.assunto = v_assunto
        and v_ticket.mensagem = v_mensagem
        and v_ticket.login_alvo is not distinct from v_login
      then
        return v_ticket.id;
      end if;
      raise exception using errcode = 'PT409', message = 'Este envio já foi utilizado. Atualize a página para tentar de novo.';
    end if;
  end if;

  delete from private.central_suporte_rate where expires_at < now() - interval '1 day';
  if p_actor_id is null then
    perform private.central_suporte_bump_rate('ip:' || p_rate_bucket, 6);
    perform private.central_suporte_bump_rate('email:' || encode(sha256(convert_to(v_email, 'UTF8')), 'hex'), 3);
    if v_login is not null then
      perform private.central_suporte_bump_rate('login:' || encode(sha256(convert_to(v_login, 'UTF8')), 'hex'), 3);
    end if;
    perform private.central_suporte_bump_rate('guest-total', 60);
  else
    perform private.central_suporte_bump_rate('user:' || p_actor_id::text, 30);
  end if;

  insert into public.suporte_tickets (
    usuario_id, nome_usuario, email_usuario, tipo_usuario, role_usuario, sistema, unidade,
    categoria, prioridade, status, assunto, mensagem, origem, identidade_verificada,
    central_idempotencia, login_alvo
  )
  values (
    p_actor_id, coalesce(nullif(v_nome, ''), 'Usuário sem nome'),
    nullif(v_email, ''), v_perfil_role, v_perfil_role, p_sistema, p_unidade,
    p_categoria, 'media', 'aberto', v_assunto, v_mensagem, 'central',
    p_actor_id is not null, p_idempotencia, v_login
  )
  returning * into v_ticket;

  return v_ticket.id;
end;
$$;

create or replace function public.central_suporte_transition(
  p_actor_id uuid,
  p_ticket_id uuid,
  p_action text,
  p_text text default null,
  p_proof_path text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := public.central_suporte_role(p_actor_id);
  v_actor public.profiles%rowtype;
  v_ticket public.suporte_tickets%rowtype;
  v_new_stage text;
  v_approver_id uuid;
  v_text text := nullif(btrim(coalesce(p_text, '')), '');
  v_now timestamptz;
begin
  if v_role is null then
    raise exception using errcode = 'PT403', message = 'Acesso ao ticket indisponível.';
  end if;
  select * into v_actor from public.profiles where id = p_actor_id;

  select * into v_ticket from public.suporte_tickets where id = p_ticket_id for update;
  if not found or (
    v_role <> 'support'
    and not coalesce(v_ticket.usuario_id = p_actor_id, false)
    and not (v_role = 'approver' and coalesce(v_ticket.encaminhado_para_id = p_actor_id, false))
  ) then
    raise exception using errcode = 'PT404', message = 'Ticket não encontrado.';
  end if;
  v_now := clock_timestamp();

  if coalesce(char_length(v_text), 0) > 5000 or (
    p_action is distinct from 'complete' and p_proof_path is not null
  ) then
    raise exception using errcode = 'PT400', message = 'Dados da ação inválidos.';
  end if;

  if p_action = 'reply' then
    if v_ticket.etapa in ('concluido', 'negado') then
      raise exception using errcode = 'PT409', message = 'Este ticket já foi encerrado.';
    end if;
    if v_text is null then
      raise exception using errcode = 'PT400', message = 'Escreva uma resposta.';
    end if;
    insert into public.suporte_ticket_mensagens (
      ticket_id, autor_id, autor_nome, autor_email, autor_role, mensagem, tipo, created_at
    )
    values (
      p_ticket_id, p_actor_id, v_actor.nome, v_actor.email,
      v_actor.role, v_text, 'mensagem', v_now
    );
    update public.suporte_tickets
    set resposta = case when v_role = 'support' then v_text else resposta end,
        primeira_resposta_em = case when v_role = 'support' then coalesce(primeira_resposta_em, v_now)
          else primeira_resposta_em end,
        updated_at = v_now, atualizado_em = v_now
    where id = p_ticket_id;
    insert into public.central_suporte_events (
      ticket_id, action, actor_id, actor_name, from_stage, to_stage, created_at
    )
    values (p_ticket_id, 'reply', p_actor_id, v_actor.nome, v_ticket.etapa, v_ticket.etapa, v_now);
    return p_ticket_id;
  end if;

  if v_role not in ('support', 'approver') then
    raise exception using errcode = 'PT403', message = 'Você não tem permissão para esta ação.';
  end if;

  case p_action
    when 'triage' then
      if v_role = 'support' and v_ticket.etapa = 'novo' then
        v_new_stage := 'triagem';
      end if;
    when 'forward' then
      if v_role = 'support' and v_ticket.etapa in ('novo', 'triagem') then
        select profile_id into v_approver_id from public.central_suporte_approvers for share;
        if v_approver_id is null or public.central_suporte_role(v_approver_id) is distinct from 'approver' then
          raise exception using errcode = 'PT409', message = 'A conta de aprovação da Dra. Luciana ainda não está configurada.';
        end if;
        v_new_stage := 'aguardando_dra';
      end if;
    when 'approve', 'deny' then
      if (v_role = 'support' and v_ticket.etapa in ('novo', 'triagem'))
        or (v_role = 'approver' and v_ticket.etapa = 'aguardando_dra'
          and v_ticket.encaminhado_para_id = p_actor_id)
      then
        if p_action = 'deny' and v_text is null then
          raise exception using errcode = 'PT400', message = 'Informe o motivo da negativa.';
        end if;
        v_new_stage := case when p_action = 'approve' then 'aprovado' else 'negado' end;
      end if;
    when 'start' then
      if v_role = 'support' and v_ticket.etapa = 'aprovado' then
        v_new_stage := 'em_execucao';
      end if;
    when 'complete' then
      if v_role = 'support' and v_ticket.etapa = 'em_execucao' then
        if v_text is null and p_proof_path is null then
          raise exception using errcode = 'PT400', message = 'Registre uma descrição ou envie um print para concluir.';
        end if;
        if p_proof_path is not null and (
          split_part(p_proof_path, '/', 1) <> p_ticket_id::text
          or p_proof_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(png|jpe?g|webp)$'
          or not exists (
            select 1 from storage.objects
            where bucket_id = 'central-suporte-comprovantes' and name = p_proof_path
          )
        ) then
          raise exception using errcode = 'PT400', message = 'O print de comprovação não foi localizado.';
        end if;
        v_new_stage := 'concluido';
      end if;
    else
      raise exception using errcode = 'PT400', message = 'Ação de ticket inválida.';
  end case;

  if v_new_stage is null then
    raise exception using errcode = 'PT409', message = 'Esta ação não está disponível na etapa atual para seu perfil.';
  end if;

  update public.suporte_tickets
  set etapa = v_new_stage,
      status = case when v_new_stage in ('concluido', 'negado') then 'resolvido' else 'em_analise' end,
      updated_at = v_now,
      atualizado_em = v_now,
      responsavel_id = case when v_role = 'support' and p_action in ('triage', 'forward', 'approve', 'start', 'complete')
        then coalesce(responsavel_id, p_actor_id) else responsavel_id end,
      responsavel_nome = case when v_role = 'support' and p_action in ('triage', 'forward', 'approve', 'start', 'complete')
        then coalesce(responsavel_nome, v_actor.nome) else responsavel_nome end,
      assumido_em = case when v_role = 'support' and p_action in ('triage', 'forward', 'approve', 'start', 'complete')
        then coalesce(assumido_em, v_now) else assumido_em end,
      encaminhado_em = case when p_action = 'forward' then v_now else encaminhado_em end,
      encaminhado_por_id = case when p_action = 'forward' then p_actor_id else encaminhado_por_id end,
      encaminhado_para_id = case when p_action = 'forward' then v_approver_id else encaminhado_para_id end,
      aprovador_id = case when p_action in ('approve', 'deny') then p_actor_id else aprovador_id end,
      aprovador_nome = case when p_action in ('approve', 'deny') then v_actor.nome else aprovador_nome end,
      decidido_em = case when p_action in ('approve', 'deny') then v_now else decidido_em end,
      motivo_decisao = case when p_action in ('approve', 'deny') then v_text else motivo_decisao end,
      comprovante_texto = case when p_action = 'complete' then v_text else comprovante_texto end,
      comprovante_path = case when p_action = 'complete' then p_proof_path else comprovante_path end,
      resolvido_em = case when v_new_stage in ('concluido', 'negado') then v_now else resolvido_em end,
      resolvido_por_id = case when v_new_stage in ('concluido', 'negado') then p_actor_id else resolvido_por_id end,
      resolvido_por_nome = case when v_new_stage in ('concluido', 'negado') then v_actor.nome else resolvido_por_nome end
  where id = p_ticket_id;

  insert into public.central_suporte_events (
    ticket_id, action, actor_id, actor_name, from_stage, to_stage, note, created_at
  )
  values (p_ticket_id, p_action, p_actor_id, v_actor.nome, v_ticket.etapa, v_new_stage, v_text, v_now);

  if p_action = 'forward' then
    perform private.central_suporte_notify(p_ticket_id, 'approval_requested', v_approver_id);
  elsif v_ticket.etapa = 'aguardando_dra' and p_action in ('approve', 'deny') then
    perform private.central_suporte_notify(
      p_ticket_id, 'approval_decided',
      case when public.central_suporte_role(v_ticket.encaminhado_por_id) = 'support' then v_ticket.encaminhado_por_id end
    );
  end if;

  return p_ticket_id;
end;
$$;

create or replace function public.support_claim_whatsapp_jobs(p_limit integer)
returns table (id uuid, ticket_id uuid, kind text, recipient text, attempt_count integer, lease_token uuid)
language plpgsql
security definer
set search_path = ''
as $$
begin
  with expirados as (
    update public.support_whatsapp_jobs as item
    set status = 'failed', last_error = 'lease_expired', lease_token = null,
        lease_expires_at = null, updated_at = clock_timestamp()
    where item.status = 'sending' and item.lease_expires_at <= now() and item.attempt_count >= 5
    returning item.ticket_id, item.kind, item.recipient
  )
  insert into public.central_suporte_events (ticket_id, action, note)
  select expirados.ticket_id, 'whatsapp_failed', expirados.kind || ':' || expirados.recipient from expirados;

  return query
  with fila as (
    select item.id from public.support_whatsapp_jobs as item
    where item.kind = 'new_ticket' and item.recipient = 'suporte' and item.attempt_count < 5 and (
      (item.status = 'pending' and item.next_attempt_at <= now())
      or (item.status = 'sending' and item.lease_expires_at <= now())
    )
    order by item.next_attempt_at, item.created_at, item.id
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 1), 20))
  )
  update public.support_whatsapp_jobs as item
  set status = 'sending', attempt_count = item.attempt_count + 1,
      lease_token = gen_random_uuid(), lease_expires_at = clock_timestamp() + interval '90 seconds',
      updated_at = clock_timestamp()
  from fila
  where item.id = fila.id
  returning item.id, item.ticket_id, item.kind, item.recipient, item.attempt_count, item.lease_token;
end;
$$;

create or replace function public.support_finish_whatsapp_job(
  p_id uuid,
  p_lease_token uuid,
  p_provider_id text,
  p_error text,
  p_retry_after_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_result public.support_whatsapp_jobs%rowtype;
  v_error text := nullif(left(btrim(coalesce(p_error, '')), 160), '');
begin
  update public.support_whatsapp_jobs as item
  set status = case
        when v_error is null and nullif(btrim(coalesce(p_provider_id, '')), '') is not null then 'sent'
        when p_retry_after_seconds is not null and item.attempt_count < 5 then 'pending'
        else 'failed'
      end,
      provider_id = nullif(left(btrim(coalesce(p_provider_id, '')), 240), ''),
      last_error = v_error,
      next_attempt_at = clock_timestamp() + make_interval(
        secs => greatest(1, least(coalesce(p_retry_after_seconds, 1), 86400))
      ),
      lease_token = null, lease_expires_at = null, updated_at = clock_timestamp()
  where item.id = p_id and item.lease_token = p_lease_token and item.status = 'sending'
    and item.lease_expires_at > now()
  returning * into v_result;

  if not found then return false; end if;

  if v_result.status in ('sent', 'failed') then
    insert into public.central_suporte_events (ticket_id, action, note)
    values (
      v_result.ticket_id,
      case when v_result.status = 'sent' then 'whatsapp_sent' else 'whatsapp_failed' end,
      v_result.kind || ':' || v_result.recipient
    );
  end if;
  return true;
end;
$$;

revoke all on function public.central_suporte_role(uuid), public.central_suporte_current_role(),
  public.central_suporte_access(uuid),
  public.central_suporte_create(uuid,text,text,text,text,text,text,text,text,uuid,text),
  public.central_suporte_transition(uuid,uuid,text,text,text),
  public.support_claim_whatsapp_jobs(integer),
  public.support_finish_whatsapp_job(uuid,uuid,text,text,integer)
from public, anon, authenticated;
grant execute on function public.central_suporte_role(uuid), public.central_suporte_access(uuid),
  public.central_suporte_create(uuid,text,text,text,text,text,text,text,text,uuid,text),
  public.central_suporte_transition(uuid,uuid,text,text,text),
  public.support_claim_whatsapp_jobs(integer),
  public.support_finish_whatsapp_job(uuid,uuid,text,text,integer)
to service_role;
grant execute on function public.central_suporte_current_role() to authenticated;

revoke all on function private.central_suporte_notify(uuid,text,uuid),
  private.central_suporte_after_insert(),
  private.central_suporte_bump_rate(text,integer)
from public, anon, authenticated, service_role;
