set local lock_timeout = '4s';

create table if not exists private.mentoria_hub_settings (
  singleton boolean primary key default true check (singleton),
  exclusive boolean not null default false
);
insert into private.mentoria_hub_settings default values on conflict do nothing;

-- Keep the binding after either upstream session is revoked so it cannot be
-- mistaken for a legacy login while both login modes are accepted.
create table if not exists private.mentoria_hub_sessions (
  native_session uuid primary key,
  hub_token_hash text not null unique check (hub_token_hash ~ '^[a-f0-9]{64}$'),
  subject uuid not null,
  native_role text not null check (native_role in ('mentor','mentorado','financeiro','suporte')),
  bound_at timestamptz not null default now()
);

alter table private.mentoria_hub_settings enable row level security;
alter table private.mentoria_hub_sessions enable row level security;
revoke all on private.mentoria_hub_settings, private.mentoria_hub_sessions from public, anon, authenticated, service_role;

create or replace function public.mentoria_hub_only()
returns boolean language sql stable security definer set search_path = ''
as $function$
  select coalesce((select exclusive from private.mentoria_hub_settings where singleton), true)
$function$;

create or replace function private.mentoria_hub_profile(p_hub_token_hash text)
returns table (id uuid, email text, role text)
language plpgsql stable security invoker set search_path = ''
as $function$
declare hub_grant jsonb;
begin
  if p_hub_token_hash is null or p_hub_token_hash !~ '^[a-f0-9]{64}$' then
    raise exception using errcode = 'PT401', message = 'Sessão do CEO Club Hub inválida.';
  end if;
  hub_grant := hub_private.app_identity('mentoria', p_hub_token_hash)->'grant';
  if hub_grant->>'app' is distinct from 'mentoria' or not coalesce(hub_grant->'units' ? 'mentoria', false) then
    return;
  end if;
  return query
    select p.id, u.email::text, lower(btrim(p.role))
    from public.profiles p
    join auth.users u on u.id = p.id
    where p.id = (hub_grant->>'subject')::uuid
      and lower(btrim(p.role)) = hub_grant->>'role'
      and lower(btrim(p.role)) in ('mentor','mentorado','financeiro','suporte')
      and p.excluido_em is null and coalesce(lower(nullif(btrim(p.status), '')), 'ativo') = 'ativo'
      and nullif(btrim(u.email), '') is not null and u.deleted_at is null
      and (u.banned_until is null or u.banned_until <= statement_timestamp());
end;
$function$;

create or replace function public.mentoria_hub_subject(p_hub_token_hash text)
returns jsonb language plpgsql stable security definer set search_path = ''
as $function$
declare result jsonb;
begin
  select jsonb_build_object('id', profile.id, 'email', profile.email, 'role', profile.role)
  into result from private.mentoria_hub_profile(p_hub_token_hash) profile;
  if result is null then
    raise exception using errcode = 'PT403', message = 'Seu acesso à Mentoria precisa de um perfil ativo vinculado no Hub.';
  end if;
  return result;
end;
$function$;

create or replace function public.mentoria_bind_hub_session(p_hub_token_hash text, p_subject uuid, p_native_session uuid)
returns boolean language plpgsql security definer set search_path = ''
as $function$
declare profile jsonb;
begin
  profile := public.mentoria_hub_subject(p_hub_token_hash);
  if profile->>'id' is distinct from p_subject::text or not exists (
    select 1 from auth.sessions s
    where s.id = p_native_session and s.user_id = p_subject
      and s.created_at >= statement_timestamp() - interval '2 minutes'
      and (s.not_after is null or s.not_after > statement_timestamp())
  ) then
    raise exception using errcode = 'PT401', message = 'A entrada na Mentoria expirou. Abra o aplicativo pelo Hub.';
  end if;

  insert into private.mentoria_hub_sessions(native_session, hub_token_hash, subject, native_role)
  values (p_native_session, p_hub_token_hash, p_subject, profile->>'role')
  on conflict do nothing;

  if not exists (
    select 1 from private.mentoria_hub_sessions binding
    where binding.native_session = p_native_session and binding.hub_token_hash = p_hub_token_hash
      and binding.subject = p_subject and binding.native_role = profile->>'role'
  ) then
    raise exception using errcode = 'PT401', message = 'A entrada na Mentoria já foi usada. Abra o aplicativo pelo Hub.';
  end if;
  return true;
end;
$function$;

create or replace function public.mentoria_hub_session_allowed(p_subject uuid, p_native_session uuid)
returns boolean language plpgsql stable security definer set search_path = ''
as $function$
declare binding private.mentoria_hub_sessions%rowtype;
begin
  if p_subject is null then return false; end if;
  select * into binding from private.mentoria_hub_sessions b where b.native_session = p_native_session;
  if not found then return not public.mentoria_hub_only(); end if;
  if binding.subject is distinct from p_subject or not exists (
    select 1 from auth.sessions s where s.id = p_native_session and s.user_id = p_subject
      and (s.not_after is null or s.not_after > statement_timestamp())
  ) then
    return false;
  end if;
  return exists (
    select 1 from private.mentoria_hub_profile(binding.hub_token_hash) profile
    where profile.id = p_subject and profile.role = binding.native_role
  );
exception when sqlstate 'PT401' then
  return false;
end;
$function$;

create or replace function public.mentoria_hub_current_session_allowed()
returns boolean language sql stable security definer set search_path = ''
as $function$
  select public.mentoria_hub_session_allowed(auth.uid(), case
    when auth.jwt()->>'session_id' ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    then (auth.jwt()->>'session_id')::uuid end)
$function$;

create or replace function public.mentoria_hub_authorize_request()
returns void language plpgsql security invoker set search_path = ''
as $function$
begin
  if current_user <> 'authenticated' then return; end if;
  if not public.mentoria_hub_current_session_allowed() then
    raise exception using errcode = 'PT401', message = 'Abra a Mentoria pelo CEO Club Hub para continuar.';
  end if;
end;
$function$;

revoke all on function private.mentoria_hub_profile(text) from public, anon, authenticated, service_role;
revoke all on function public.mentoria_hub_only(), public.mentoria_hub_subject(text),
  public.mentoria_bind_hub_session(text,uuid,uuid), public.mentoria_hub_session_allowed(uuid,uuid),
  public.mentoria_hub_current_session_allowed(), public.mentoria_hub_authorize_request() from public, anon, authenticated, service_role;
grant execute on function public.mentoria_hub_only(), public.mentoria_hub_subject(text),
  public.mentoria_bind_hub_session(text,uuid,uuid), public.mentoria_hub_session_allowed(uuid,uuid) to service_role;
grant execute on function public.mentoria_hub_current_session_allowed() to authenticated;
grant execute on function public.mentoria_hub_authorize_request() to anon, authenticated, service_role;

-- Storage's learner policies read profiles, and its staff policies call this
-- predicate. These guards preserve the existing bucket and ownership rules.
drop policy if exists mentoria_hub_profile_session on public.profiles;
create policy mentoria_hub_profile_session on public.profiles as restrictive
  for all to authenticated using ((select public.mentoria_hub_current_session_allowed()))
  with check ((select public.mentoria_hub_current_session_allowed()));

create or replace function public.ceo_usuario_staff()
returns boolean language sql stable security definer set search_path = ''
as $function$
  select (current_setting('role', true) is distinct from 'authenticated' or public.mentoria_hub_current_session_allowed())
    and exists (select 1 from public.profiles p where p.id::text = auth.uid()::text and p.role in ('mentor', 'suporte'))
$function$;

-- Keep the reverse Mentoria-to-Central entry available. Its native session must
-- be valid through the same gate even after exchanging the Central credential.
create or replace function hub_private.mentoria_native_actor(p_session uuid, p_subject uuid, p_expiry timestamptz)
returns table (subject uuid, role text, can_operate boolean, expires_at timestamptz)
language sql stable security invoker set search_path = ''
as $function$
  select p.id, native.role,
    lower(trim(p.role)) = 'suporte' or coalesce(p.acesso_suporte, false),
    least(p_expiry, s.not_after)
  from auth.sessions s
  join public.profiles p on p.id = s.user_id
  cross join lateral (select public.central_suporte_role(p.id) role) native
  where s.id = p_session and s.user_id = p_subject
    and p_expiry > statement_timestamp()
    and (s.not_after is null or s.not_after > statement_timestamp())
    and native.role in ('support', 'approver', 'requester')
    and public.mentoria_hub_session_allowed(p_subject, p_session)
$function$;

-- PostgREST calls this for browser reads/RPCs after impersonation. Keep any
-- unrelated hook intact if one was configured since this migration was built.
do $migration$
begin
  if exists (
    select 1 from pg_db_role_setting s
    cross join lateral unnest(s.setconfig) item
    where s.setrole = 'authenticator'::regrole
      and s.setdatabase in (0, (select oid from pg_database where datname = current_database()))
      and item like 'pgrst.db_pre_request=%' and item <> 'pgrst.db_pre_request=public.mentoria_hub_authorize_request'
  ) then
    raise exception 'Já existe uma validação prévia no PostgREST. Preserve as duas verificações antes de continuar.';
  end if;
end;
$migration$;

alter role authenticator set pgrst.db_pre_request = 'public.mentoria_hub_authorize_request';
notify pgrst, 'reload config';
notify pgrst, 'reload schema';
