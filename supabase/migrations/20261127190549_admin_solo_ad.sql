-- Activación separada: mantener acceso operativo hasta verificar la integración real.
create table public.ad_politica (
  id boolean primary key default true check (id),
  admin_obligatorio boolean not null default false
);
insert into public.ad_politica (id, admin_obligatorio) values (true, false);
alter table public.ad_politica enable row level security;
revoke all on public.ad_politica from public, anon, authenticated;
grant select, update on public.ad_politica to service_role;

create table public.ad_sesiones (
  session_id uuid primary key references auth.sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  usuario_ad text not null references public.ad_identidades(usuario_ad) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.ad_sesiones enable row level security;
revoke all on public.ad_sesiones from public, anon, authenticated;
grant select, delete on public.ad_sesiones to service_role;

create function public.ad_admin_obligatorio()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select admin_obligatorio from public.ad_politica where id), true)
$$;
revoke all on function public.ad_admin_obligatorio() from public, anon;
grant execute on function public.ad_admin_obligatorio() to authenticated, service_role;

create function public.sesion_ad_autorizada()
returns boolean language plpgsql stable security definer set search_path = public as $$
declare actor uuid := auth.uid(); sid text := auth.jwt()->>'session_id';
begin
  if not public.ad_admin_obligatorio() then return true; end if;
  if actor is null then return coalesce(auth.role(), '') <> 'authenticated'; end if;
  if not exists (select 1 from public.user_roles where user_id=actor and role='admin') then return true; end if;
  if sid is null or sid !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
  return exists (
    select 1 from public.ad_sesiones s
    join public.ad_identidades i on i.usuario_ad=s.usuario_ad and i.user_id=s.user_id and i.activo
    join auth.sessions a on a.id=s.session_id and a.user_id=s.user_id
    where s.session_id=sid::uuid and s.user_id=actor
  );
end $$;
revoke all on function public.sesion_ad_autorizada() from public, anon;
grant execute on function public.sesion_ad_autorizada() to authenticated, service_role;

-- Solo el servidor que acaba de validar AD puede registrar una sesión existente.
create function public.registrar_sesion_ad(p_session_id uuid, p_user_id uuid, p_usuario_ad text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  insert into public.ad_sesiones(session_id,user_id,usuario_ad)
  select a.id,a.user_id,i.usuario_ad from auth.sessions a
  join public.ad_identidades i on i.user_id=a.user_id and i.activo
  join public.profiles p on p.id=a.user_id and p.activo
  where a.id=p_session_id and a.user_id=p_user_id and i.usuario_ad=p_usuario_ad
    and exists(select 1 from public.user_roles where user_id=p_user_id);
  if not found then raise exception 'Sesión o vinculación AD no válida'; end if;
  return true;
end $$;
revoke all on function public.registrar_sesion_ad(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.registrar_sesion_ad(uuid,uuid,text) to service_role;

-- Protege también RPC SECURITY DEFINER y funciones de servidor.
create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select public.sesion_ad_autorizada() and exists (
    select 1 from public.user_roles where user_id=_user_id and role=_role
  )
$$;
create or replace function public.is_active(_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.sesion_ad_autorizada() and exists (
    select 1 from public.profiles where id=_user_id and activo
  )
$$;

-- Incluye perfiles/roles y todas las tablas con RLS, además de Storage.
do $$ declare t record; begin
  for t in select n.nspname, c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where c.relkind='r' and c.relrowsecurity and (n.nspname='public' or (n.nspname='storage' and c.relname='objects'))
  loop
    execute format('create policy "Sesion AD administrador" on %I.%I as restrictive for all to authenticated using ((select public.sesion_ad_autorizada())) with check ((select public.sesion_ad_autorizada()))',t.nspname,t.relname);
  end loop;
end $$;

create or replace function public.log_evento(p_accion text, p_detalle text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  if not public.sesion_ad_autorizada() then raise exception 'El administrador debe ingresar con AD'; end if;
  insert into public.auditoria(user_id,tabla,accion,detalle)
  values(auth.uid(),'sesion',left(p_accion,50),left(p_detalle,500));
end $$;
