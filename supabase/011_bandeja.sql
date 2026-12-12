-- Ejecutar en el SQL Editor de Supabase, después de las migraciones 002 a 010.

-- Bandeja de correo: guarda los correos que llegan a reclutamiento@canadea.ca y las respuestas del equipo
create table if not exists inbox_messages (
  id uuid primary key default gen_random_uuid(),
  resend_id text unique,                       -- id del correo en Resend (para no duplicar)
  direction text not null default 'in' check (direction in ('in', 'out')),
  from_email text,
  from_name text,
  to_email text,
  subject text,
  text_body text,
  html_body text,
  message_id text,                             -- cabecera Message-ID, para responder dentro del mismo hilo
  received_at timestamptz not null default now(),
  read boolean not null default false,
  archived boolean not null default false,
  application_id uuid references applications on delete set null,  -- candidato, si su correo coincide
  attachments jsonb not null default '[]'::jsonb,
  created_at timestamptz default now()
);
create index if not exists inbox_messages_fecha on inbox_messages (received_at desc);
alter table inbox_messages enable row level security;
drop policy if exists "staff bandeja" on inbox_messages;
create policy "staff bandeja" on inbox_messages for all using (is_staff()) with check (is_staff());
