// Edge Function: envía correos de Canadea con Resend (solo para el equipo autenticado).
// Secretos: RESEND_API_KEY (obligatorio). Opcionales: SITE_URL, MAIL_FROM, MAIL_REPLY_TO.
import { createClient } from 'npm:@supabase/supabase-js@2'

const FROM = Deno.env.get('MAIL_FROM') ?? '"CANADEA.CA" <reclutamiento@canadea.ca>'
const REPLY = Deno.env.get('MAIL_REPLY_TO') ?? 'reclutamiento@canadea.ca'
const SITE = (Deno.env.get('SITE_URL') ?? 'https://canadea.vercel.app').replace(/\/$/, '')
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
const p = (t: string) => `<p style="margin:0 0 14px;line-height:1.6">${t}</p>`

function plantilla(titulo: string, cuerpo: string, boton = 'Ir a mi panel') {
  return `<!doctype html><html lang="es"><body style="margin:0;background:#F2F5F3;font-family:Arial,Helvetica,sans-serif;color:#18231F">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:10px;overflow:hidden">
<tr><td style="padding:18px 28px;border-bottom:4px solid #17372F"><img src="${SITE}/brand/canadea-logo-fondo-blanco.png" alt="Canadea" width="170" style="display:block;border:0"></td></tr>
<tr><td style="padding:28px">
<h2 style="margin:0 0 16px;color:#17372F;font-size:22px">${titulo}</h2>${cuerpo}
<p style="margin:22px 0 0"><a href="${SITE}/cuenta" style="background:#17372F;color:#ffffff;padding:12px 22px;border-radius:8px;text-decoration:none;display:inline-block;font-weight:bold">${boton}</a></p>
</td></tr>
<tr><td style="padding:16px 28px;background:#F2F5F3;font-size:12px;color:#6b7785;line-height:1.5">Solo te escribimos desde correos @canadea.ca. Nunca te pediremos tu contraseña ni pagos por mensaje. Si no esperabas este correo, escríbenos a reclutamiento@canadea.ca.</td></tr>
</table></td></tr></table></body></html>`
}

type D = Record<string, string>
const PLANTILLAS: Record<string, (d: D) => { subject: string; html: string }> = {
  etapa: (d) => ({ subject: `Tu proceso avanzó · ${d.folio}`, html: plantilla('Tu proceso avanzó', p(`Hola ${esc(d.nombre)},`) + p(`Tu proceso con folio <b>${esc(d.folio)}</b> pasó a la etapa: <b>${esc(d.etapa)}</b>.`) + p('Entra a tu panel para ver el detalle.')) }),
  documento_aprobado: (d) => ({ subject: `Documento verificado · ${d.folio}`, html: plantilla('Documento verificado', p(`Hola ${esc(d.nombre)},`) + p(`Verificamos tu documento: <b>${esc(d.documento)}</b>.`)) }),
  documento_rechazado: (d) => ({ subject: `Necesitamos que corrijas un documento · ${d.folio}`, html: plantilla('Un documento necesita corrección', p(`Hola ${esc(d.nombre)},`) + p(`No pudimos validar tu documento: <b>${esc(d.documento)}</b>.`) + p(`<b>Motivo:</b> ${esc(d.motivo)}`) + p('Entra a tu panel y súbelo de nuevo.'), 'Subir de nuevo') }),
  documentos_faltantes: (d) => ({ subject: `Te faltan documentos para continuar · ${d.folio}`, html: plantilla('Faltan documentos en tu expediente', p(`Hola ${esc(d.nombre)},`) + p(`Para continuar con tu proceso necesitamos que subas: <b>${esc(d.documentos)}</b>.`) + p('Puedes subirlos desde tu panel, incluso tomándoles foto con tu celular.'), 'Subir documentos') }),
  documentos_adicionales: (d) => ({ subject: `Te pedimos un documento adicional · ${d.folio}`, html: plantilla('Documento adicional', p(`Hola ${esc(d.nombre)},`) + p(`Para continuar con tu proceso necesitamos: <b>${esc(d.documento)}</b>.`) + (d.nota ? p(esc(d.nota)) : ''), 'Subir documento') }),
  vacante: (d) => ({ subject: `Tu vacante · ${d.folio}`, html: plantilla('Ya tienes una vacante asignada', p(`Hola ${esc(d.nombre)},`) + p(`Tu vacante: <b>${esc(d.vacante)}</b>${d.empresa ? ` · Empresa: <b>${esc(d.empresa)}</b>` : ''}.`) + p('Consulta los detalles en tu panel.')) }),
  capacitacion: (d) => ({ subject: `Tu capacitación pagada · ${d.folio}`, html: plantilla('Capacitación pagada', p(`Hola ${esc(d.nombre)},`) + p(`<b>Fecha:</b> ${esc(d.fecha)}<br><b>Lugar:</b> ${esc(d.lugar)}`) + p(esc(d.detalle))) }),
  vuelo: (d) => ({ subject: `Los datos de tu vuelo · ${d.folio}`, html: plantilla('Tu vuelo', p(`Hola ${esc(d.nombre)},`) + p(`<b>Ruta:</b> ${esc(d.ruta)}<br><b>Fecha:</b> ${esc(d.fecha)}${d.aerolinea ? `<br><b>Aerolínea:</b> ${esc(d.aerolinea)}` : ''}`)) }),
  libre: (d) => ({ subject: d.asunto || 'Mensaje de Canadea', html: plantilla(esc(d.asunto || 'Mensaje de Canadea'), p(`Hola ${esc(d.nombre)},`) + esc(d.mensaje).split(/\n+/).map(p).join('')) }),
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

    const { template, to, data, application_id, adjuntos } = await req.json()
    const armar = PLANTILLAS[template]
    if (!armar || !to) return json({ error: 'Solicitud inválida' }, 400)
    const { subject, html } = armar(data ?? {})

    // Adjuntos: archivos que el equipo subió al almacenamiento privado "adjuntos"
    let attachments: { filename: string; path: string }[] | undefined
    if (Array.isArray(adjuntos) && adjuntos.length) {
      if (adjuntos.length > 5) return json({ error: 'Máximo 5 adjuntos' }, 400)
      attachments = []
      for (const a of adjuntos) {
        const ruta = String(a?.ruta ?? '')
        if (!ruta || ruta.includes('..')) return json({ error: 'Adjunto inválido' }, 400)
        const { data: firmado, error } = await supabase.storage.from('adjuntos').createSignedUrl(ruta, 600)
        if (error || !firmado) return json({ error: 'No se pudo preparar un adjunto' }, 400)
        attachments.push({ filename: String(a?.nombre ?? 'adjunto').slice(0, 120), path: firmado.signedUrl })
      }
    }

    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: FROM, to, subject, html, reply_to: REPLY, attachments }),
    })
    await supabase.from('email_log').insert({ application_id, to_email: to, subject, body: template, status: r.ok ? 'enviado' : 'error' })
    if (!r.ok) console.error('Resend', r.status, await r.text())
    return json({ ok: r.ok }, r.ok ? 200 : 502)
  } catch (e) {
    console.error(e)
    return json({ error: 'Error interno' }, 500)
  }
})
