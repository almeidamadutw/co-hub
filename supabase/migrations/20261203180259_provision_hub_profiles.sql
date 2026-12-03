-- The shared native profile stores ticket identity; requester-only rows are excluded from Mentoria rosters.
alter table public.profiles add column hub_central_only boolean not null default false;
create policy hub_hide_ticket_only_profiles on public.profiles as restrictive for select to authenticated
using (not hub_central_only or id=(select auth.uid()));
-- Only the Hub broker may provision a new, explicitly reserved native identity.
create table private.hub_provisioned_profiles (
  subject uuid primary key references auth.users(id) on delete cascade,
  hub_id uuid not null unique
);
alter table private.hub_provisioned_profiles enable row level security;
revoke all on private.hub_provisioned_profiles from public, anon, authenticated;

create function public.hub_prepare_native_profile(
  p_subject uuid, p_hub uuid, p_name text, p_role text, p_units text[], p_central_only boolean
) returns void language plpgsql security definer set search_path = '' as $$
declare
  native_email text;
  profile_email text;
  registered uuid;
  prior public.profiles%rowtype;
begin
  if p_hub is null or p_subject is null or p_name is null or length(trim(p_name)) not between 1 and 160 then
    raise exception 'Invalid profile';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_subject::text,0));
  select u.email, (u.raw_app_meta_data->>'hub_username') || '.invalid' into native_email, profile_email
    from auth.users u where u.id=p_subject
    and (u.raw_app_meta_data->>'hub_username') ~ '^[a-z0-9][a-z0-9._-]{0,47}@ceoclubhub$'
    and u.raw_app_meta_data->>'hub_user_id'=p_hub::text
    and u.raw_app_meta_data->>'hub_broker'='ceoclubhub'
    and u.email=('hub.' || p_subject::text || '@identity.invalid');
  if not found then raise exception 'Reserved identity required'; end if;
  select hub_id into registered from private.hub_provisioned_profiles where subject=p_subject;
  if registered is not null and registered <> p_hub then raise exception 'Identity mismatch'; end if;
  select * into prior from public.profiles where id=p_subject for update;

  if p_role is null or p_role not in ('mentorado','mentor','financeiro') or p_central_only is null
    or (p_central_only and p_role<>'mentorado') then raise exception 'Invalid role'; end if;
  if prior.id is null then
    if registered is not null then raise exception 'Native profile was removed'; end if;
    insert into public.profiles(id,nome,email,role,status,acesso_suporte,hub_central_only)
      values(p_subject,p_name,profile_email,p_role,'Ativo',false,p_central_only);
  elsif registered is null then
    -- An auth.users signup trigger can create the exact default row in the same reserved account.
    -- Never adopt another credential, reuse an email match, or change an active human profile.
    if prior.email is distinct from native_email or prior.role is distinct from p_role
      or prior.nome is distinct from p_name or prior.excluido_em is not null
      or coalesce(prior.acesso_suporte,false) or lower(coalesce(prior.status,'ativo'))<>'ativo'
      then raise exception 'An existing profile requires an explicit link'; end if;
    update public.profiles set hub_central_only=p_central_only,email=profile_email where id=p_subject;
  elsif prior.excluido_em is not null or coalesce(prior.acesso_suporte,false)
    or lower(coalesce(prior.status,'ativo'))<>'ativo' then raise exception 'Inactive native identity';
  elsif prior.hub_central_only and not p_central_only then
    if prior.role<>'mentorado' then raise exception 'Unexpected account role'; end if;
    update public.profiles set role=p_role, hub_central_only=false where id=p_subject;
  elsif not p_central_only and prior.role is distinct from p_role then raise exception 'Native role differs';
  end if;

  insert into private.hub_provisioned_profiles(subject,hub_id) values(p_subject,p_hub)
    on conflict (subject) do nothing;
end; $$;
revoke all on function public.hub_prepare_native_profile(uuid,uuid,text,text,text[],boolean) from public, anon, authenticated;
grant execute on function public.hub_prepare_native_profile(uuid,uuid,text,text,text[],boolean) to service_role;
