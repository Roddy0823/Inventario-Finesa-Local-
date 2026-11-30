-- Vinculación explícita: AD autentica; los roles existentes del inventario autorizan.
-- Administrar mediante SQL de confianza, nunca desde el navegador ni por correo coincidente.
create table public.ad_identidades (
  usuario_ad text primary key check (usuario_ad = lower(usuario_ad) and usuario_ad ~ '^[a-z0-9._-]{1,64}$'),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.ad_identidades enable row level security;
revoke all on public.ad_identidades from public, anon, authenticated;
grant select, insert, update, delete on public.ad_identidades to service_role;
comment on table public.ad_identidades is 'Cuentas AD vinculadas explícitamente a usuarios existentes. No crea usuarios ni asigna roles.';
