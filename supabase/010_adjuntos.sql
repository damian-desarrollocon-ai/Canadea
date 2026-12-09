-- Ejecutar en el SQL Editor de Supabase, después de las migraciones 002 a 009.

-- 1) Almacenamiento privado para los archivos que el equipo adjunta a los correos
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('adjuntos', 'adjuntos', false, 10485760, array[
  'application/pdf', 'image/png', 'image/jpeg', 'image/webp',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do nothing;

drop policy if exists "staff sube adjuntos" on storage.objects;
create policy "staff sube adjuntos" on storage.objects for insert to authenticated
  with check (bucket_id = 'adjuntos' and is_staff());
drop policy if exists "staff lee adjuntos" on storage.objects;
create policy "staff lee adjuntos" on storage.objects for select to authenticated
  using (bucket_id = 'adjuntos' and is_staff());
drop policy if exists "staff borra adjuntos" on storage.objects;
create policy "staff borra adjuntos" on storage.objects for delete to authenticated
  using (bucket_id = 'adjuntos' and is_staff());

-- 2) Plantilla de ejemplo para pedir los documentos que faltan (si no existe)
insert into email_templates (name, subject, body)
select 'Documentos que faltan', 'Te faltan documentos para continuar · {{folio}}',
       E'Para continuar con tu proceso necesitamos que subas: {{documentos_faltantes}}.\nPuedes hacerlo desde tu panel, incluso tomándoles foto con tu celular.'
where not exists (select 1 from email_templates where name = 'Documentos que faltan');
