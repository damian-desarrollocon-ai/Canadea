// Edge Function "inbox": trae a la base de datos los correos recibidos en Resend, descarga adjuntos y envía respuestas.
// Usa los mismos secretos que send-email: RESEND_API_KEY (con acceso completo), y opcionales MAIL_FROM, MAIL_REPLY_TO, SITE_URL.
import { createClient } from 'npm:@supabase/supabase-js@2'

const RESEND = 'https://api.resend.com'
const FROM = Deno.env.get('MAIL_FROM') ?? '"CANADEA.CA" <reclutamiento@canadea.ca>'
const REPLY = Deno.env.get('MAIL_REPLY_TO') ?? 'reclutamiento@canadea.ca'
const rawSite = (Deno.env.get('SITE_URL') ?? 'https://canadea.vercel.app').trim()
const SITE = (/^https?:\/\//i.test(rawSite) ? rawSite : 'https://' + rawSite).replace(/\/+$/, '')
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms))
const correoDe = (s: string) => (/<([^>]+)>/.exec(s)?.[1] ?? s).trim().toLowerCase()
const nombreDe = (s: string) => /^\s*"?([^"<]*?)"?\s*<[^>]+>\s*$/.exec(s)?.[1]?.trim() || null

async function resend(path: string) {
  const r = await fetch(RESEND + path, { headers: { Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}` } })
  if (!r.ok) throw new Error(`Resend ${r.status}: ${await r.text()}`)
  return r.json()
}

// Trae a la base los correos nuevos (hasta 15 por llamada, respetando el límite de Resend); la aplicación vuelve a llamar si quedan pendientes
async function sincronizar(supabase: any) {
  const lista = await resend('/emails/receiving?limit=100')
  const items: any[] = lista.data ?? []
  if (!items.length) return { nuevos: 0, pendientes: 0 }
  const { data: ya } = await supabase.from('inbox_messages').select('resend_id').in('resend_id', items.map((i) => i.id))
  const existentes = new Set((ya ?? []).map((r: any) => r.resend_id))
  const faltan = items.filter((i) => !existentes.has(i.id))
  let nuevos = 0
  for (const it of faltan.slice(0, 15)) {
    let d: any
    try { d = await resend(`/emails/receiving/${it.id}`) } catch (e) { console.error(e); break }
    const from = String(d.from ?? it.from ?? '')
    const email = correoDe(from)
    const { data: cand } = await supabase.from('candidates').select('id, applications(id)')
      .ilike('email', email.replace(/[%_]/g, '\\$&')).limit(1).maybeSingle()
    const { error } = await supabase.from('inbox_messages').upsert({
      resend_id: it.id, direction: 'in', from_email: email, from_name: nombreDe(from),
      to_email: String((Array.isArray(d.to) ? d.to[0] : d.to) ?? ''),
      subject: d.subject ?? '', text_body: d.text ?? null, html_body: d.html ?? null, message_id: d.message_id ?? null,
      received_at: d.created_at ?? it.created_at, application_id: cand?.applications?.[0]?.id ?? null,
      attachments: (d.attachments ?? []).map((a: any) => ({ id: a.id, filename: a.filename, content_type: a.content_type, size: a.size })),
    }, { onConflict: 'resend_id', ignoreDuplicates: true })
    if (error) { console.error(error); break }
    nuevos++
    await pausa(600)
  }
  return { nuevos, pendientes: faltan.length - nuevos }
}

async function enlaceAdjunto(b: any) {
  const a = await resend(`/emails/receiving/${encodeURIComponent(b.resend_id)}/attachments/${encodeURIComponent(b.attachment_id)}`)
  const url = a.download_url ?? a.url
  if (!url) throw new Error('Resend no devolvió un enlace de descarga')
  return { url }
}

function plantillaRespuesta(mensaje: string) {
  const parrafos = esc(mensaje).split(/\n+/).filter(Boolean).map((t) => `<p style="margin:0 0 14px;line-height:1.6">${t}</p>`).join('')
  return `<!doctype html><html lang="es"><body style="margin:0;background:#F2F5F3;font-family:Arial,Helvetica,sans-serif;color:#18231F">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:10px;overflow:hidden">
<tr><td style="padding:18px 28px;border-bottom:4px solid #17372F"><img src="${SITE}/brand/canadea-logo-fondo-blanco.png" alt="Canadea" width="170" style="display:block;border:0"></td></tr>
<tr><td style="padding:28px">${parrafos}<p style="margin:18px 0 0;color:#17372F"><b>Equipo Canadea</b><br>reclutamiento@canadea.ca</p></td></tr>
<tr><td style="padding:16px 28px;background:#F2F5F3;font-size:12px;color:#6b7785;line-height:1.5">Solo te escribimos desde correos @canadea.ca. Nunca te pediremos tu contraseña ni pagos por mensaje.</td></tr>
</table></td></tr></table></body></html>`
}

async function responder(supabase: any, b: any) {
  const to = String(b.to ?? '').trim()
  const mensaje = String(b.message ?? '')
  if (!to || !mensaje.trim()) throw new Error('Faltan datos')
  let attachments: { filename: string; path: string }[] | undefined
  if (Array.isArray(b.adjuntos) && b.adjuntos.length) {
    if (b.adjuntos.length > 5) throw new Error('Máximo 5 adjuntos')
    attachments = []
    for (const a of b.adjuntos) {
      const ruta = String(a?.ruta ?? '')
      if (!ruta || ruta.includes('..')) throw new Error('Adjunto inválido')
      const { data: firmado, error } = await supabase.storage.from('adjuntos').createSignedUrl(ruta, 600)
      if (error || !firmado) throw new Error('No se pudo preparar un adjunto')
      attachments.push({ filename: String(a?.nombre ?? 'adjunto').slice(0, 120), path: firmado.signedUrl })
    }
  }
  const asunto = /^\s*re:/i.test(b.subject ?? '') ? String(b.subject) : `Re: ${b.subject || 'Tu mensaje'}`
  const headers: Record<string, string> = {}
  if (b.in_reply_to) { headers['In-Reply-To'] = b.in_reply_to; headers['References'] = b.references || b.in_reply_to }
  const r = await fetch(`${RESEND}/emails`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: FROM, to, subject: asunto, html: plantillaRespuesta(mensaje), text: mensaje, reply_to: REPLY, headers, attachments }),
  })
  if (!r.ok) { console.error('Resend', r.status, await r.text()); return { ok: false } }
  const enviado = await r.json()
  await supabase.from('inbox_messages').insert({
    resend_id: 'out:' + (enviado.id ?? crypto.randomUUID()), direction: 'out', from_email: correoDe(REPLY), to_email: to, subject: asunto,
    text_body: mensaje, received_at: new Date().toISOString(), read: true, application_id: b.application_id ?? null,
    attachments: (b.adjuntos ?? []).map((a: any) => ({ filename: a.nombre })),
  })
  await supabase.from('email_log').insert({ application_id: b.application_id ?? null, to_email: to, subject: asunto, body: 'respuesta', status: 'enviado' })
  return { ok: true }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    })
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return json({ error: 'No autorizado' }, 401)
    const { data: esEquipo } = await supabase.rpc('is_staff')
    if (!esEquipo) return json({ error: 'Prohibido' }, 403)

    const b = await req.json()
    if (b.action === 'sync') return json(await sincronizar(supabase))
    if (b.action === 'attachment') return json(await enlaceAdjunto(b))
    if (b.action === 'reply') return json(await responder(supabase, b))
    return json({ error: 'Acción inválida' }, 400)
  } catch (e) {
    console.error(e)
    return json({ error: 'Error interno' }, 500)
  }
})
