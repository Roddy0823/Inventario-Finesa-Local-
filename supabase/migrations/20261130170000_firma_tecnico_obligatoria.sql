-- La firma del técnico es obligatoria al crear y al firmar. La copia en
-- actas.tecnico_firma_path se asocia después del INSERT y queda inmutable.
create or replace function public.actas_before_insert()
returns trigger language plpgsql security definer set search_path=public as $$
declare emp public.empleados; v_firma text;
begin
  select * into emp from public.empleados where id=new.empleado_id;
  if not found or emp.owner_id is distinct from new.owner_id then raise exception 'Empleado ajeno al ecosistema'; end if;
  if new.tipo in ('entrega','cambio') and not emp.activo then raise exception 'No se puede entregar equipos a un empleado inactivo.'; end if;
  if new.es_prestamo and (new.tipo<>'entrega' or new.prestamo_hasta is null or new.prestamo_hasta<current_date) then
    raise exception 'El préstamo requiere entrega y fecha futura';
  end if;
  select firma_path,coalesce(nullif(nombre,''),email) into v_firma,new.tecnico_nombre
    from public.profiles where id=new.tecnico_id;
  if nullif(btrim(v_firma),'') is null then
    raise exception 'Registre su firma digital en Configuración antes de crear un acta';
  end if;
  new.estado:='pendiente'; new.firmado_at:=null; new.pdf_path:=null; new.firma_path:=null; new.pdf_hash:=null;
  new.tecnico_firma_path:=null;
  return new;
end $$;

create or replace function app_private.validar_firma(p_acta uuid)
returns void language plpgsql security definer set search_path=public as $$
declare a public.actas; emp public.empleados; i record;
begin
  select * into a from public.actas where id=p_acta for update;
  if not found or a.estado<>'pendiente' then raise exception 'El acta no está pendiente de firma'; end if;
  if nullif(btrim(a.tecnico_firma_path),'') is null then
    raise exception 'El acta no tiene la firma del técnico. Adjunte la firma antes de continuar';
  end if;
  perform 1 from public.equipos e join public.acta_items it on it.equipo_id=e.id
    where it.acta_id=a.id order by e.id for update of e,it;
  select * into emp from public.empleados where id=a.empleado_id for update;
  if not found or emp.owner_id is distinct from a.owner_id then raise exception 'Empleado ajeno al ecosistema'; end if;
  if a.tipo in ('entrega','cambio') and not emp.activo then raise exception 'El empleado está inactivo'; end if;
  if not exists(select 1 from public.acta_items where acta_id=a.id) then raise exception 'El acta no tiene equipos'; end if;
  if a.tipo='cambio' and (not exists(select 1 from public.acta_items where acta_id=a.id and direccion='entrega')
    or not exists(select 1 from public.acta_items where acta_id=a.id and direccion='devolucion')) then
    raise exception 'Un cambio requiere entrega y devolución';
  end if;
  for i in select e.*,it.direccion from public.acta_items it join public.equipos e on e.id=it.equipo_id
    where it.acta_id=a.id order by e.id for update of e,it loop
    if i.owner_id is distinct from a.owner_id then raise exception 'Equipo ajeno al ecosistema'; end if;
    if i.direccion='entrega' and (i.estado<>'disponible' or i.empleado_id is not null) then raise exception 'El equipo % ya no está disponible',i.serie; end if;
    if i.direccion='devolucion' and (i.estado not in ('asignado','en_reparacion') or i.empleado_id is distinct from a.empleado_id) then
      raise exception 'El equipo % ya no está a cargo del empleado',i.serie;
    end if;
  end loop;
end $$;
