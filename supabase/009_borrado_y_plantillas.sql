-- Ejecutar en el SQL Editor de Supabase, después de las migraciones 002 a 008.

-- 1) Eliminar un candidato por completo (solo administradores), en tres pasos seguros.
--    Antes fallaba si el candidato tenía correos registrados en el historial, y dejaba los documentos borrados.
drop function if exists eliminar_candidato(uuid, boolean);
drop function if exists eliminar_candidato(uuid);

create function eliminar_candidato(p_candidate_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid; rutas text[];
begin
  if not exists (select 1 from profiles where profiles.id = auth.uid() and profiles.role = 'admin') then raise exception 'No permitido'; end if;
  select user_id into uid from candidates where id = p_candidate_id;
  if not found then raise exception 'El candidato ya no existe'; end if;

  -- rutas de los archivos, para que la aplicación los borre del almacenamiento
  select coalesce(array_agg(distinct x.r), '{}') into rutas from (
    select d.file_path as r from documents d join applications a on a.id = d.application_id where a.candidate_id = p_candidate_id
    union
    select d.verified_path from documents d join applications a on a.id = d.application_id where a.candidate_id = p_candidate_id
  ) x where x.r is not null;

  delete from email_log where application_id in (select id from applications where candidate_id = p_candidate_id);
  delete from candidates where id = p_candidate_id;   -- elimina en cascada solicitud, documentos, notas, historial, etc.
  return jsonb_build_object('user_id', uid, 'rutas', to_jsonb(rutas));
end $$;
grant execute on function eliminar_candidato(uuid) to authenticated;

-- Borra la cuenta de acceso (nunca la del equipo ni una que aún tenga un registro)
create or replace function eliminar_cuenta(p_user_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from profiles where profiles.id = auth.uid() and profiles.role = 'admin') then raise exception 'No permitido'; end if;
  if exists (select 1 from profiles where id = p_user_id and role in ('admin', 'reclutador')) then raise exception 'No se puede eliminar una cuenta del equipo'; end if;
  if exists (select 1 from candidates where user_id = p_user_id) then raise exception 'La cuenta todavía tiene un registro de candidato'; end if;
  delete from auth.users where id = p_user_id;
end $$;
grant execute on function eliminar_cuenta(uuid) to authenticated;

-- 2) Plantillas de correo
create table if not exists email_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  subject text not null,
  body text not null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
alter table email_templates enable row level security;
drop policy if exists "staff plantillas" on email_templates;
create policy "staff plantillas" on email_templates for all using (is_staff()) with check (is_staff());

-- Plantillas de ejemplo (solo si todavía no hay ninguna). El correo ya agrega el saludo y el botón al panel.
insert into email_templates (name, subject, body)
select * from (values
  ('Bienvenida', 'Bienvenido a Canadea',
   E'Gracias por registrarte en Canadea. Tu folio es {{folio}}.\nPuedes seguir tu proceso y subir tus documentos desde tu panel.'),
  ('Recordatorio de documentos', 'Te faltan documentos para continuar · {{folio}}',
   E'Aún necesitamos algunos documentos para continuar con tu proceso.\nEntra a tu panel y súbelos, o tómales foto con tu celular.'),
  ('Cita en Relaciones Exteriores', 'Tu proceso avanzó · {{folio}}',
   E'Tu proceso avanzó a la etapa: {{etapa}}.\nMuy pronto te compartiremos la fecha, el lugar y los documentos que debes llevar.'),
  ('Novedades de tu vacante', 'Novedades de tu proceso · {{folio}}',
   E'Hay novedades sobre tu vacante: {{vacante}}, con la empresa {{empresa}}.\nRevisa tu correo y tu panel para ver los detalles.')
) v(name, subject, body)
where not exists (select 1 from email_templates);
