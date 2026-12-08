import { supabase } from '../supabase'
import { stages } from '../brand'

// Variables que se pueden usar en los correos: {{nombre}}, {{folio}}, etc.
export const VARIABLES = [
  ['nombre', 'Nombre completo'], ['primer_nombre', 'Primer nombre'], ['folio', 'Folio'],
  ['etapa', 'Etapa actual'], ['vacante', 'Vacante'], ['empresa', 'Empresa'], ['programa', 'Programa'],
]

export function valoresDe(app, companies = []) {
  const nombre = app.candidates?.full_name || ''
  return {
    nombre,
    primer_nombre: nombre.split(' ')[0] || '',
    folio: app.folio || '',
    etapa: stages.find(s => s.key === app.stage)?.label || app.stage || '',
    vacante: app.job_title || '',
    empresa: companies.find(c => c.id === app.company_id)?.name || '',
    programa: app.program === 'permanente' ? 'Con permanencia' : 'Trabajo temporal',
  }
}
export const renderTexto = (texto, valores) => (texto || '').replace(/\{\{(\w+)\}\}/g, (m, k) => (k in valores ? valores[k] : m))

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
