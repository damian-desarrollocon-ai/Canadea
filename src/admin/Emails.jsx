import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../supabase'
import { useAuth } from '../auth'
import { stages } from '../brand'
import { fecha } from '../lib/docs'
import Inbox from './Inbox'
import { VARIABLES, valoresDe, renderTexto, enviarCorreo, subirAdjuntos, faltantesDe, MAX_ADJUNTOS } from '../lib/email'

const MAX_ENVIO = 100

export default function Emails({ apps, companies, onOpen }) {
  const [tab, setTab] = useState('bandeja')
  const [sinLeer, setSinLeer] = useState(0)
  const [plantillas, setPlantillas] = useState([])
  const [errorTabla, setErrorTabla] = useState('')

  async function cargar() {
    const { data, error } = await supabase.from('email_templates').select('*').order('name')
    if (error) { console.error(error); setErrorTabla(error.message) } else setErrorTabla('')
    setPlantillas(data || [])
  }
  useEffect(() => { cargar() }, [])
  // Cantidad de correos sin leer, para el contador de la pestaña
  useEffect(() => {
    supabase.from('inbox_messages').select('id', { count: 'exact', head: true }).eq('direction', 'in').eq('read', false).eq('archived', false)
      .then(({ count }) => setSinLeer(count || 0))
  }, [])

  return (
    <>
      <div className="tabs" role="tablist" style={{ marginTop: '-.6rem' }}>
        {[['bandeja', 'Bandeja de entrada'], ['enviar', 'Enviar correo'], ['plantillas', 'Plantillas'], ['historial', 'Historial']].map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}{k === 'bandeja' && sinLeer > 0 && <span className="badge">{sinLeer}</span>}</button>
        ))}
      </div>
      {errorTabla && <p className="alert bad" role="alert">No se pudieron cargar las plantillas: {errorTabla}. ¿Ejecutaste la migración 009?</p>}
      {tab === 'bandeja' && <Inbox apps={apps} onOpen={onOpen} onUnread={setSinLeer} />}
      {tab === 'enviar' && <Enviar apps={apps} companies={companies} plantillas={plantillas} />}
      {tab === 'plantillas' && <Plantillas plantillas={plantillas} recargar={cargar} />}
      {tab === 'historial' && <Historial />}
    </>
  )
}

function Variables({ onInsert }) {
  return (
    <p className="help">Variables (se reemplazan por los datos de cada persona):{' '}
      {VARIABLES.map(([k, l]) => <button key={k} type="button" className="chip" title={l} style={{ border: 0, cursor: 'pointer', margin: '0 .25rem .25rem 0' }} onClick={() => onInsert(`{{${k}}}`)}>{`{{${k}}}`}</button>)}
    </p>
  )
}
const insertar = (el, texto) => { if (!el) return; el.setRangeText(texto, el.selectionStart, el.selectionEnd, 'end'); el.focus() }

/* ---------- Enviar ---------- */
function Enviar({ apps, companies, plantillas }) {
  const { session } = useAuth()
  const msgRef = useRef(null)
  const [plantillaId, setPlantillaId] = useState('')
  const [asunto, setAsunto] = useState('')
  const [mensaje, setMensaje] = useState('')
  const [etapa, setEtapa] = useState('')
  const [programa, setPrograma] = useState('')
  const [empresa, setEmpresa] = useState('')
  const [q, setQ] = useState('')
  const [elegidos, setElegidos] = useState(new Set())
  const [estado, setEstado] = useState(null)
  const [adjuntos, setAdjuntos] = useState([])
  const [soloFaltan, setSoloFaltan] = useState(false)

  const posibles = useMemo(() => apps.filter(a => a.candidates?.email
    && (!etapa || a.stage === etapa) && (!programa || a.program === programa) && (!empresa || a.company_id === empresa)
    && (!soloFaltan || faltantesDe(a).length > 0)
    && (!q || `${a.candidates.full_name} ${a.folio}`.toLowerCase().includes(q.toLowerCase()))), [apps, etapa, programa, empresa, q, soloFaltan])
  const destinatarios = apps.filter(a => elegidos.has(a.id) && a.candidates?.email)
  const alternar = id => setElegidos(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const elegirPlantilla = id => { setPlantillaId(id); const p = plantillas.find(x => x.id === id); if (p) { setAsunto(p.subject); setMensaje(p.body) } }

  const muestra = destinatarios[0] || posibles[0]
  const vista = muestra ? { asunto: renderTexto(asunto, valoresDe(muestra, companies)), mensaje: renderTexto(mensaje, valoresDe(muestra, companies)) } : null

  async function enviar(lista, esPrueba = false) {
    if (!asunto.trim() || !mensaje.trim()) return setEstado({ error: 'Escribe el asunto y el mensaje.' })
    if (lista.length === 0) return setEstado({ error: 'Elige al menos un destinatario.' })
    if (lista.length > MAX_ENVIO) return setEstado({ error: `Máximo ${MAX_ENVIO} destinatarios por envío.` })
    if (!esPrueba && !window.confirm(`Se enviará este correo a ${lista.length} persona(s). ¿Continuar?`)) return
    let subidos = []
    if (adjuntos.length) {
      setEstado({ total: lista.length, enviados: 0, errores: [], enCurso: true, subiendo: true })
      const r = await subirAdjuntos(adjuntos, session.user.id)
      if (r.error) return setEstado({ error: r.error })
      subidos = r.lista
    }
    const errores = []; let enviados = 0
    setEstado({ total: lista.length, enviados: 0, errores: [], enCurso: true })
    for (const a of lista) {
      const v = valoresDe(a, companies)
      const r = await enviarCorreo('libre', a, { asunto: renderTexto(asunto, v), mensaje: renderTexto(mensaje, v) }, subidos)
      if (r.ok) enviados++; else errores.push(`${a.candidates.full_name}: ${r.motivo}`)
      setEstado({ total: lista.length, enviados, errores: [...errores], enCurso: true })
      if (errores.length >= 5 && enviados === 0) break // no está saliendo nada: se detiene
      await new Promise(res => setTimeout(res, 600))    // respeta el límite de envíos por segundo de Resend
    }
    setEstado(prev => ({ ...prev, enCurso: false }))
  }
  const prueba = () => enviar([{ id: null, folio: 'CDA-PRUEBA', stage: 'registro', program: 'temporal', company_id: null,
    candidates: { email: session.user.email, full_name: 'Equipo Canadea' } }], true)

  return (
    <div className="grid2">
      <div>
        <div className="card">
          <h3>Mensaje</h3>
          <label>Plantilla
            <select value={plantillaId} onChange={e => elegirPlantilla(e.target.value)}>
              <option value="">Mensaje nuevo</option>
              {plantillas.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label>Asunto<input value={asunto} onChange={e => setAsunto(e.target.value)} /></label>
          <label>Mensaje
            <textarea ref={msgRef} rows="9" value={mensaje} onChange={e => setMensaje(e.target.value)}
              style={{ width: '100%', padding: '.6rem', border: '1px solid #b9c3cf', borderRadius: 6, font: 'inherit' }} />
          </label>
          <Variables onInsert={t => { insertar(msgRef.current, t); setMensaje(msgRef.current.value) }} />
          <label>Adjuntos (opcional)
            <input type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx"
              onChange={e => { const nuevos = Array.from(e.target.files); setAdjuntos(prev => [...prev, ...nuevos].slice(0, MAX_ADJUNTOS)); e.target.value = '' }} />
          </label>
          {adjuntos.map((f, i) => (
            <span key={i} className="chip" style={{ marginRight: '.4rem' }}>{f.name}{' '}
              <button type="button" className="linkbtn" onClick={() => setAdjuntos(prev => prev.filter((_, j) => j !== i))}>quitar</button></span>
          ))}
          <p className="help">Hasta {MAX_ADJUNTOS} archivos de 10 MB (PDF, imágenes, Word o Excel). Se envían a todos los destinatarios.</p>
          <p className="help">El correo ya incluye el saludo («Hola, nombre»), el logo de Canadea y el botón «Ir a mi panel». No hace falta escribirlos.</p>
        </div>
        {vista && (
          <div className="card">
            <h3>Vista previa</h3>
            <p className="help">Con los datos de {muestra.candidates.full_name}</p>
            <div className="note"><b>{vista.asunto || '(sin asunto)'}</b>
              {(vista.mensaje || '').split(/\n+/).filter(Boolean).map((t, i) => <p key={i} style={{ margin: '.5rem 0 0' }}>{t}</p>)}
            </div>
          </div>
        )}
      </div>

      <div>
        <div className="card">
          <h3>Destinatarios</h3>
          <div className="toolbar">
            <select value={etapa} onChange={e => setEtapa(e.target.value)}><option value="">Todas las etapas</option>{stages.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}</select>
            <select value={programa} onChange={e => setPrograma(e.target.value)}><option value="">Todos los programas</option><option value="temporal">Temporal</option><option value="permanente">Con permanencia</option></select>
            <select value={empresa} onChange={e => setEmpresa(e.target.value)}><option value="">Todas las empresas</option>{companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            <input placeholder="Buscar nombre o folio" value={q} onChange={e => setQ(e.target.value)} />
            <label className="help" style={{ margin: 0 }}><input type="checkbox" style={{ width: 'auto', display: 'inline', marginRight: '.4rem' }} checked={soloFaltan} onChange={e => setSoloFaltan(e.target.checked)} />Con documentos por subir</label>
          </div>
          <p className="help">
            <button type="button" className="linkbtn" onClick={() => setElegidos(new Set(posibles.map(a => a.id)))}>Elegir los {posibles.length} de la lista</button>{' · '}
            <button type="button" className="linkbtn" onClick={() => setElegidos(new Set())}>Quitar todos</button>
          </p>
          <div className="recips">
            {posibles.map(a => (
              <label key={a.id} className="check" style={{ margin: '.3rem 0' }}>
                <input type="checkbox" checked={elegidos.has(a.id)} onChange={() => alternar(a.id)} />
                <span>{a.candidates.full_name}<small className="muted"> · {a.folio}</small></span>
              </label>
            ))}
            {posibles.length === 0 && <p className="help">No hay candidatos con correo para esos filtros.</p>}
          </div>
          <p className="help"><b>{destinatarios.length}</b> elegidos (máximo {MAX_ENVIO} por envío)</p>
          <button className="btn" disabled={estado?.enCurso} onClick={() => enviar(destinatarios)}>Enviar a {destinatarios.length}</button>{' '}
          <button className="btn sec" disabled={estado?.enCurso} onClick={prueba}>Enviarme una prueba</button>
        </div>
        {estado && (
          <div className={'alert ' + (estado.error || estado.errores?.length ? 'bad' : estado.enCurso ? '' : 'ok')} role="status" style={{ display: 'block' }}>
            {estado.error && <span>{estado.error}</span>}
            {!estado.error && <span>{estado.subiendo ? 'Subiendo adjuntos… ' : estado.enCurso ? 'Enviando… ' : 'Listo. '}{estado.enviados} de {estado.total} enviados.</span>}
            {estado.errores?.map((e, i) => <small key={i} style={{ display: 'block', color: 'inherit' }}>{e}</small>)}
          </div>
        )}
      </div>
    </div>
  )
}

/* ---------- Plantillas ---------- */
function Plantillas({ plantillas, recargar }) {
  const [edit, setEdit] = useState(null)
  const [msg, setMsg] = useState(null)
  const cuerpo = useRef(null)

  async function guardar(e) {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target))
    const valores = { name: f.nombre, subject: f.asunto, body: f.cuerpo, updated_at: new Date().toISOString() }
    const { error } = edit.id ? await supabase.from('email_templates').update(valores).eq('id', edit.id) : await supabase.from('email_templates').insert(valores)
    if (error) return setMsg({ ok: false, text: 'No se pudo guardar: ' + error.message })
    setMsg({ ok: true, text: 'Plantilla guardada.' }); setEdit(null); recargar()
  }
  async function borrar(p) {
    if (!window.confirm(`¿Eliminar la plantilla "${p.name}"?`)) return
    const { error } = await supabase.from('email_templates').delete().eq('id', p.id)
    if (error) return setMsg({ ok: false, text: error.message })
    setMsg({ ok: true, text: 'Plantilla eliminada.' }); recargar()
  }

  return (
    <>
      {msg && <p className={'alert ' + (msg.ok ? 'ok' : 'bad')} role="status">{msg.text}</p>}
      <div className="toolbar"><button className="btn small" onClick={() => { setMsg(null); setEdit({}) }}>Nueva plantilla</button></div>
      {edit && (
        <form className="card" key={edit.id || 'nueva'} onSubmit={guardar}>
          <h3>{edit.id ? 'Editar plantilla' : 'Nueva plantilla'}</h3>
          <label>Nombre (solo lo ve el equipo)<input name="nombre" defaultValue={edit.name} required /></label>
          <label>Asunto<input name="asunto" defaultValue={edit.subject} required /></label>
          <label>Mensaje
            <textarea ref={cuerpo} name="cuerpo" rows="9" defaultValue={edit.body} required
              style={{ width: '100%', padding: '.6rem', border: '1px solid #b9c3cf', borderRadius: 6, font: 'inherit' }} />
          </label>
          <Variables onInsert={t => insertar(cuerpo.current, t)} />
          <p className="help">El correo ya incluye el saludo («Hola, nombre»), el logo y el botón «Ir a mi panel».</p>
          <button className="btn small">Guardar</button>{' '}
          <button type="button" className="btn sec small" onClick={() => setEdit(null)}>Cancelar</button>
        </form>
      )}
      <div className="scroll">
        <table className="table">
          <thead><tr><th>Nombre</th><th className="hide-sm">Asunto</th><th className="hide-sm">Actualizada</th><th /></tr></thead>
          <tbody>
            {plantillas.map(p => (
              <tr key={p.id}>
                <td><b>{p.name}</b></td><td className="hide-sm">{p.subject}</td><td className="hide-sm">{fecha(p.updated_at)}</td>
                <td><button className="mini" onClick={() => { setMsg(null); setEdit(p) }}>Editar</button>{' '}<button className="mini bad" onClick={() => borrar(p)}>Eliminar</button></td>
              </tr>
            ))}
            {plantillas.length === 0 && <tr><td colSpan="4" className="muted">Aún no hay plantillas.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  )
}

/* ---------- Historial ---------- */
function Historial() {
  const [filas, setFilas] = useState([])
  useEffect(() => {
    supabase.from('email_log').select('id, to_email, subject, status, sent_at, applications(folio)')
      .order('sent_at', { ascending: false }).limit(100)
      .then(({ data, error }) => { if (error) console.error(error); setFilas(data || []) })
  }, [])
  return (
    <div className="scroll">
      <table className="table">
        <thead><tr><th>Fecha</th><th>Para</th><th className="hide-sm">Asunto</th><th className="hide-sm">Folio</th><th>Estado</th></tr></thead>
        <tbody>
          {filas.map(f => (
            <tr key={f.id}><td>{fecha(f.sent_at)}</td><td>{f.to_email}</td><td className="hide-sm">{f.subject}</td><td className="hide-sm">{f.applications?.folio || '—'}</td>
              <td><span className="chip">{f.status === 'enviado' ? 'Enviado' : 'Error'}</span></td></tr>
          ))}
          {filas.length === 0 && <tr><td colSpan="5" className="muted">Todavía no hay correos enviados.</td></tr>}
        </tbody>
      </table>
    </div>
  )
}
