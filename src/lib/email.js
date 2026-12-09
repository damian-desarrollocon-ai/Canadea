import { supabase } from '../supabase'
import { stages } from '../brand'
import { nombreDoc } from './docs'

// Documentos que todo candidato debe tener cargados
export const BASE = ['pasaporte', 'cv', 'ine_anverso', 'ine_reverso', 'rostro']
export const faltantesDe = app => BASE.filter(t => !app.documents?.some(d => d.doc_type === t))

// Variables que se pueden usar en los correos: {{nombre}}, {{folio}}, etc.
export const VARIABLES = [
  ['nombre', 'Nombre completo'], ['primer_nombre', 'Primer nombre'], ['folio', 'Folio'],
  ['etapa', 'Etapa actual'], ['vacante', 'Vacante'], ['empresa', 'Empresa'], ['programa', 'Programa'],
  ['documentos_faltantes', 'Documentos que le faltan por subir'],
]

export function valoresDe(app, companies = []) {
  const nombre = app.candidates?.full_name || ''
  const faltan = faltantesDe(app).map(nombreDoc)
  return {
    nombre,
    primer_nombre: nombre.split(' ')[0] || '',
    folio: app.folio || '',
    etapa: stages.find(s => s.key === app.stage)?.label || app.stage || '',
    vacante: app.job_title || '',
    empresa: companies.find(c => c.id === app.company_id)?.name || '',
    programa: app.program === 'permanente' ? 'Con permanencia' : 'Trabajo temporal',
    documentos_faltantes: faltan.length ? faltan.join(', ') : 'ninguno',
  }
}
export const renderTexto = (texto, valores) => (texto || '').replace(/\{\{(\w+)\}\}/g, (m, k) => (k in valores ? valores[k] : m))

// ---- Adjuntos: se suben a un almacenamiento privado y la función los toma de ahí
export const MAX_ADJUNTOS = 5
const MAX_MB = 10
const PERMITIDOS = /\.(pdf|png|jpe?g|webp|docx?|xlsx?)$/i

export async function subirAdjuntos(files, userId) {
  if (files.length > MAX_ADJUNTOS) return { error: `Máximo ${MAX_ADJUNTOS} adjuntos.` }
  for (const f of files) {
    if (!PERMITIDOS.test(f.name)) return { error: `"${f.name}": solo se permiten PDF, imágenes, Word o Excel.` }
    if (f.size > MAX_MB * 1024 * 1024) return { error: `"${f.name}" pesa más de ${MAX_MB} MB.` }
  }
  const lista = []
  for (const f of files) {
    const limpio = f.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9._-]/g, '_')
    const ruta = `${userId}/${Date.now()}-${limpio}`
    const { error } = await supabase.storage.from('adjuntos').upload(ruta, f, { contentType: f.type || undefined })
    if (error) { console.error(error); return { error: `No se pudo subir "${f.name}".` } }
    lista.push({ ruta, nombre: f.name })
  }
  return { lista }
}

// Pide a la función "send-email" (Supabase + Resend) que envíe un correo al candidato
export async function enviarCorreo(template, app, data = {}, adjuntos = []) {
  const to = app.candidates?.email
  if (!to) return { ok: false, motivo: 'El candidato no tiene correo registrado.' }
  const { error } = await supabase.functions.invoke('send-email', {
    body: { template, to, application_id: app.id, adjuntos, data: { nombre: app.candidates.full_name, folio: app.folio, ...data } },
  })
  if (error) { console.error(error); return { ok: false, motivo: 'No se pudo enviar el correo.' } }
  return { ok: true }
}
