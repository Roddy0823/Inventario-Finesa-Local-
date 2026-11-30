-- El requisito persiste aunque se elimine la vinculación AD.
-- authenticated solo tiene SELECT sobre profiles.
alter table public.profiles add column acceso_ad_obligatorio boolean not null default false;
update public.profiles p set acceso_ad_obligatorio=true
where exists (select 1 from public.ad_identidades i where i.user_id=p.id)
  and exists (select 1 from public.user_roles r where r.user_id=p.id and r.role='auxiliar');

create or replace function public.sesion_ad_autorizada()
returns boolean language plpgsql stable security definer set search_path = public as $$
declare actor uuid := auth.uid(); sid text := auth.jwt()->>'session_id';
begin
  if actor is null then return coalesce(auth.role(), '') <> 'authenticated'; end if;
  if not exists (select 1 from public.profiles where id=actor and acceso_ad_obligatorio)
    and not (public.ad_admin_obligatorio() and exists (
      select 1 from public.user_roles where user_id=actor and role='admin'
    )) then return true; end if;
  if sid is null or sid !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
  return exists (
    select 1 from public.ad_sesiones s
    join public.ad_identidades i on i.usuario_ad=s.usuario_ad and i.user_id=s.user_id and i.activo
    join auth.sessions a on a.id=s.session_id and a.user_id=s.user_id
    where s.session_id=sid::uuid and s.user_id=actor
  );
end $$;
