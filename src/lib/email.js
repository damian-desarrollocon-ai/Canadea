import { supabase } from '../supabase'

// Pide a la función "send-email" (Supabase + Resend) que envíe un correo al candidato
export async function enviarCorreo(template, app, data = {}) {
  const to = app.candidates?.email
  if (!to) return { ok: false, motivo: 'El candidato no tiene correo registrado.' }
  const { error } = await supabase.functions.invoke('send-email', {
    body: { template, to, application_id: app.id, data: { nombre: app.candidates.full_name, folio: app.folio, ...data } },
  })
  if (error) { console.error(error); return { ok: false, motivo: 'No se pudo enviar el correo.' } }
  return { ok: true }
}
