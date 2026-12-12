import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../supabase'
import { useAuth } from '../auth'
import { subirAdjuntos, MAX_ADJUNTOS } from '../lib/email'

const htmlATexto = html => {
  if (!html) return ''
  const doc = new DOMParser().parseFromString(html, 'text/html')   // se convierte a texto: nunca se muestra HTML de desconocidos
  return (doc.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim()
}
const textoDe = m => m.text_body?.trim() || htmlATexto(m.html_body)
const contraparte = m => ((m.direction === 'in' ? m.from_email : m.to_email) || '').toLowerCase()
const cuando = d => new Date(d).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const kb = n => (n ? (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB') : '')

export default function Inbox({ apps, onOpen, onUnread }) {
  const { session } = useAuth()
  const [msgs, setMsgs] = useState([])
  const [sel, setSel] = useState(null)
  const [filtro, setFiltro] = useState('activos')
  const [q, setQ] = useState('')
  const [sync, setSync] = useState({ activo: false, texto: '' })
  const [texto, setTexto] = useState('')
  const [adjuntos, setAdjuntos] = useState([])
  const [enviando, setEnviando] = useState(false)
  const [aviso, setAviso] = useState(null)
  const ocupado = useRef(false)

  const cargar = useCallback(async () => {
    const { data, error } = await supabase.from('inbox_messages').select('*').order('received_at', { ascending: false }).limit(600)
    if (error) { console.error(error); setSync(s => ({ ...s, texto: 'No se pudo cargar la bandeja. ¿Ejecutaste la migración 011?' })); return }
    setMsgs(data || [])
  }, [])

  const sincronizar = useCallback(async () => {
    if (ocupado.current) return
    ocupado.current = true
    setSync({ activo: true, texto: 'Buscando correos nuevos…' })
    let total = 0
    try {
      for (let i = 0; i < 8; i++) {
        const { data, error } = await supabase.functions.invoke('inbox', { body: { action: 'sync' } })
        if (error) { console.error(error); setSync({ activo: false, texto: 'No se pudo sincronizar. ¿Está desplegada la función "inbox" y la llave de Resend tiene acceso completo?' }); return }
        total += data?.nuevos || 0
        await cargar()
        if (!data?.pendientes) break
      }
      setSync({ activo: false, texto: total ? `${total} correo(s) nuevo(s).` : 'Todo al día.' })
    } finally { ocupado.current = false }
  }, [cargar])

  useEffect(() => { cargar(); sincronizar() }, [cargar, sincronizar])
  useEffect(() => {
    const t = setInterval(sincronizar, 90000)   // mientras esta pantalla esté abierta, busca correos nuevos cada 90 segundos
    return () => clearInterval(t)
  }, [sincronizar])

  const conversaciones = useMemo(() => {
    const mapa = new Map()
    for (const m of msgs) {
      const k = contraparte(m); if (!k) continue
      if (!mapa.has(k)) mapa.set(k, [])
      mapa.get(k).push(m)
    }
    return [...mapa.entries()].map(([email, lista]) => {
      const mensajes = [...lista].sort((a, b) => new Date(a.received_at) - new Date(b.received_at))
      const ultimo = mensajes[mensajes.length - 1]
      return {
        email, mensajes, ultimo,
        sinLeer: mensajes.filter(m => m.direction === 'in' && !m.read).length,
        archivada: !!ultimo.archived,
        appId: mensajes.find(m => m.application_id)?.application_id || null,
        nombre: mensajes.find(m => m.direction === 'in' && m.from_name)?.from_name || '',
      }
    }).sort((a, b) => new Date(b.ultimo.received_at) - new Date(a.ultimo.received_at))
  }, [msgs])

  const appDe = id => apps.find(a => a.id === id)
  const lista = conversaciones.filter(c => {
    if (filtro === 'archivados' ? !c.archivada : c.archivada) return false
    if (filtro === 'sinleer' && c.sinLeer === 0) return false
    if (filtro === 'candidatos' && !c.appId) return false
    if (q) {
      const t = `${c.email} ${c.nombre} ${c.ultimo.subject} ${appDe(c.appId)?.candidates?.full_name || ''}`.toLowerCase()
      if (!t.includes(q.toLowerCase())) return false
    }
    return true
  })
  const totalSinLeer = conversaciones.reduce((n, c) => n + (c.archivada ? 0 : c.sinLeer), 0)
  useEffect(() => { onUnread?.(totalSinLeer) }, [totalSinLeer, onUnread])

  const actual = conversaciones.find(c => c.email === sel)

  async function abrir(c) {
    setSel(c.email); setAviso(null); setTexto(''); setAdjuntos([])
    const ids = c.mensajes.filter(m => m.direction === 'in' && !m.read).map(m => m.id)
    if (ids.length) {
      await supabase.from('inbox_messages').update({ read: true }).in('id', ids)
      setMsgs(prev => prev.map(m => (ids.includes(m.id) ? { ...m, read: true } : m)))
    }
  }
  async function archivar(c, valor) {
    const ids = c.mensajes.map(m => m.id)
    const { error } = await supabase.from('inbox_messages').update({ archived: valor }).in('id', ids)
    if (error) return setAviso({ ok: false, text: 'No se pudo archivar.' })
    setMsgs(prev => prev.map(m => (ids.includes(m.id) ? { ...m, archived: valor } : m)))
    setSel(null)
  }
  async function descargar(m, a) {
    const { data, error } = await supabase.functions.invoke('inbox', { body: { action: 'attachment', resend_id: m.resend_id, attachment_id: a.id } })
    if (error || !data?.url) return setAviso({ ok: false, text: 'No se pudo obtener el archivo adjunto.' })
    window.open(data.url, '_blank', 'noopener')
  }
  async function responder() {
    if (!texto.trim()) return
    setEnviando(true); setAviso(null)
    let subidos = []
    if (adjuntos.length) {
      const r = await subirAdjuntos(adjuntos, session.user.id)
      if (r.error) { setEnviando(false); return setAviso({ ok: false, text: r.error }) }
      subidos = r.lista
    }
    const entrante = [...actual.mensajes].reverse().find(m => m.direction === 'in')
    const { data, error } = await supabase.functions.invoke('inbox', {
      body: { action: 'reply', to: actual.email, subject: entrante?.subject || actual.ultimo.subject || '', message: texto,
        in_reply_to: entrante?.message_id || null, application_id: actual.appId, adjuntos: subidos },
    })
    setEnviando(false)
    if (error || !data?.ok) { console.error(error || data); return setAviso({ ok: false, text: 'No se pudo enviar la respuesta.' }) }
    setTexto(''); setAdjuntos([]); setAviso({ ok: true, text: 'Respuesta enviada.' }); cargar()
  }

  const cand = actual && appDe(actual.appId)

  return (
    <>
      <div className="toolbar">
        <select value={filtro} onChange={e => { setFiltro(e.target.value); setSel(null) }}>
          <option value="activos">Bandeja</option>
          <option value="sinleer">Sin leer</option>
          <option value="candidatos">De candidatos</option>
          <option value="archivados">Archivados</option>
        </select>
        <input className="grow" placeholder="Buscar por nombre, correo o asunto" value={q} onChange={e => setQ(e.target.value)} />
        <button className="btn sec small" onClick={sincronizar} disabled={sync.activo}>{sync.activo ? 'Buscando…' : 'Buscar correos nuevos'}</button>
      </div>
      {sync.texto && <p className="help">{sync.texto}</p>}

      <div className={'inbox' + (actual ? ' hasSel' : '')}>
        <div className="inbox-list">
          {lista.map(c => (
            <button key={c.email} className={'conv' + (c.email === sel ? ' on' : '')} onClick={() => abrir(c)}>
              <b>{appDe(c.appId)?.candidates?.full_name || c.nombre || c.email}{c.sinLeer > 0 && <span className="badge">{c.sinLeer}</span>}</b>
              <small>{c.ultimo.subject || '(sin asunto)'}</small>
              <small>{cuando(c.ultimo.received_at)}{c.appId ? ' · candidato' : ''}</small>
            </button>
          ))}
          {lista.length === 0 && <p className="help" style={{ padding: '1rem' }}>No hay correos en esta vista.</p>}
        </div>

        <div className="inbox-thread">
          {!actual && <p className="help">Elige una conversación de la lista.</p>}
          {actual && (
            <>
              <button className="linkbtn inbox-back" onClick={() => setSel(null)}>← Volver a la bandeja</button>
              <div className="dash-head" style={{ marginBottom: '.5rem' }}>
                <div>
                  <h3 style={{ margin: 0 }}>{cand?.candidates?.full_name || actual.nombre || actual.email}</h3>
                  <p className="dash-sub">{actual.email}</p>
                  {cand && <button className="linkbtn" onClick={() => onOpen(actual.appId)}>Abrir ficha · {cand.folio}</button>}
                </div>
                <button className="btn sec small" onClick={() => archivar(actual, !actual.archivada)}>{actual.archivada ? 'Desarchivar' : 'Archivar'}</button>
              </div>

              {actual.mensajes.map(m => (
                <div key={m.id} className={'msg ' + m.direction}>
                  <div className="who2"><span>{m.direction === 'in' ? 'Recibido' : 'Enviado por el equipo'}</span><span>{cuando(m.received_at)}</span></div>
                  <b>{m.subject || '(sin asunto)'}</b>
                  <pre>{textoDe(m) || '(sin contenido)'}</pre>
                  {(m.attachments || []).length > 0 && (
                    <p className="help" style={{ margin: '.6rem 0 0' }}>
                      {m.attachments.map((a, i) => (
                        m.direction === 'in'
                          ? <button key={i} className="chip" style={{ border: 0, cursor: 'pointer', marginRight: '.4rem' }} onClick={() => descargar(m, a)}>⬇ {a.filename} {kb(a.size)}</button>
                          : <span key={i} className="chip" style={{ marginRight: '.4rem' }}>{a.filename}</span>
                      ))}
                    </p>
                  )}
                </div>
              ))}

              <div className="card replybox">
                <h3>Responder</h3>
                <p className="help">Se envía desde reclutamiento@canadea.ca, en el mismo hilo de la conversación.</p>
                <textarea rows="6" value={texto} onChange={e => setTexto(e.target.value)} placeholder="Escribe tu respuesta…"
                  style={{ width: '100%', padding: '.6rem', border: '1px solid #b9c3cf', borderRadius: 6, font: 'inherit' }} />
                <label>Adjuntos (opcional)
                  <input type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx"
                    onChange={e => { const nuevos = Array.from(e.target.files); setAdjuntos(prev => [...prev, ...nuevos].slice(0, MAX_ADJUNTOS)); e.target.value = '' }} />
                </label>
                {adjuntos.map((f, i) => (
                  <span key={i} className="chip" style={{ marginRight: '.4rem' }}>{f.name}{' '}
                    <button type="button" className="linkbtn" onClick={() => setAdjuntos(prev => prev.filter((_, j) => j !== i))}>quitar</button></span>
                ))}
                <p>
                  <button className="btn" onClick={responder} disabled={enviando || !texto.trim()}>{enviando ? 'Enviando…' : 'Enviar respuesta'}</button>
                </p>
                {aviso && <p className={'alert ' + (aviso.ok ? 'ok' : 'bad')} role="status">{aviso.text}</p>}
              </div>
            </>
          )}
        </div>
      </div>
    </>
  )
}
