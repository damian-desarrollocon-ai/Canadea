import { useState } from 'react'
import { supabase } from '../supabase'
import { useAuth } from '../auth'
import { stages } from '../brand'
import { validarArchivo } from '../files'
import { nombreDoc, ESTADOS, fecha, abrirDocumento, useUrls } from '../lib/docs'
import DocThumb from '../components/DocThumb'
import { enviarCorreo, subirAdjuntos, faltantesDe } from '../lib/email'

const TIPOS = ['pasaporte', 'cv', 'ine_anverso', 'ine_reverso', 'rostro', 'permiso']
const labelEtapa = k => stages.find(s => s.key === k)?.label || k
const extension = f => (f.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '')

export default function CandidateDetail({ app: a, companies, reload, onBack, todos = [] }) {
  const { session, role } = useAuth()
  const [msg, setMsg] = useState(null)
  const [notificar, setNotificar] = useState(true)
  const c = a.candidates || {}
  const urls = useUrls(a.documents.flatMap(d => [d.file_path, d.verified_path]))
  const rostro = a.documents.find(d => d.doc_type === 'rostro' && d.status !== 'rechazado')
  const fotoUrl = urls[rostro?.verified_path || rostro?.file_path]
  const carpeta = c.user_id || 'pre/' + c.id
  const flash = (text, ok = true) => setMsg({ text, ok })
  const vals = e => { e.preventDefault(); return Object.fromEntries(new FormData(e.target)) }
  const faltantes = faltantesDe(a)
  const abrir = path => abrirDocumento(path).catch(() => flash('No se pudo abrir el documento.', false))

  // Envía el correo si el aviso está activado; devuelve un texto para el mensaje en pantalla
  async function avisar(template, data) {
    if (!notificar) return ''
    const r = await enviarCorreo(template, a, data)
    return r.ok ? ' Correo enviado al candidato.' : ` (${r.motivo})`
  }
  async function run(promise, ok, despues) {
    const { error } = await promise
    if (error) { console.error(error); flash('No se pudo guardar: ' + error.message, false); return false }
    const extra = despues ? await despues() : ''
    flash(ok + extra); await reload(); return true
  }
  const upsert = (table, cur, values, ok, despues) => run(
    cur ? supabase.from(table).update(values).eq('id', cur.id) : supabase.from(table).insert({ application_id: a.id, ...values }), ok, despues)

  async function setStage(stage) {
    const { error } = await supabase.from('applications').update({ stage }).eq('id', a.id)
    if (error) return flash('No se pudo cambiar la etapa: ' + error.message, false)
    await supabase.from('application_status_history').insert({ application_id: a.id, stage, changed_by: session.user.id })
    const extra = await avisar('etapa', { etapa: labelEtapa(stage) })
    flash('Etapa actualizada.' + extra); await reload()
  }
  const saveApp = e => {
    const f = vals(e)
    const cambio = f.vacante && f.vacante !== (a.job_title || '')
    const empresa = companies.find(x => x.id === f.empresa)?.name || ''
    run(supabase.from('applications').update({ program: f.programa, job_title: f.vacante || null, company_id: f.empresa || null }).eq('id', a.id),
      'Datos del proceso guardados.', cambio ? () => avisar('vacante', { vacante: f.vacante, empresa }) : null)
  }
  const saveCand = e => { const f = vals(e); run(supabase.from('candidates').update({ full_name: f.nombre, email: f.email || null, phone: f.telefono || null, birth_date: f.nacimiento }).eq('id', c.id), 'Datos personales guardados.') }

  const review = (d, status, motivo = null) => run(
    supabase.from('documents').update({ status, reject_reason: motivo, reviewed_by: session.user.id, updated_at: new Date().toISOString() }).eq('id', d.id),
    status === 'aprobado' ? 'Documento verificado.' : status === 'rechazado' ? 'Documento rechazado.' : 'Verificación retirada.',
    () => (status === 'pendiente' ? '' : avisar(status === 'aprobado' ? 'documento_aprobado' : 'documento_rechazado', { documento: nombreDoc(d.doc_type), motivo })))
  const rechazar = d => { const m = window.prompt('Motivo del rechazo (lo verá el candidato):'); if (m) review(d, 'rechazado', m) }

  async function subirArchivo(file, nombre) {
    const problema = validarArchivo(file); if (problema) { flash(problema, false); return null }
    const path = `${carpeta}/${nombre}-${Date.now()}.${extension(file)}`
    const up = await supabase.storage.from('documentos').upload(path, file, { contentType: file.type })
    if (up.error) { flash('No se pudo subir: ' + up.error.message, false); return null }
    return path
  }
  // Borra el archivo del almacenamiento y el registro del documento
  async function borrarDocumento(d) {
    const rutas = [d.file_path, d.verified_path].filter(Boolean)
    if (rutas.length) { const { error } = await supabase.storage.from('documentos').remove(rutas); if (error) console.error(error) }
    return supabase.from('documents').delete().eq('id', d.id)
  }
  const eliminarDoc = d => {
    if (!window.confirm(`¿Eliminar "${nombreDoc(d.doc_type)}"? Se borra el archivo y no se puede recuperar.`)) return
    run(borrarDocumento(d), 'Documento eliminado.')
  }
  const origenDe = d => (!d.uploaded_by ? '' : d.uploaded_by === c.user_id ? 'Subido por el candidato' : 'Subido por el equipo')

  async function subir(e) {
    const form = e.target; const f = vals(e)
    const previo = a.documents.find(d => d.doc_type === f.tipo)
    if (previo && !window.confirm(`Ya existe un documento "${nombreDoc(f.tipo)}". ¿Reemplazarlo con este archivo? El anterior se eliminará.`)) return
    const path = await subirArchivo(f.archivo, f.tipo); if (!path) return
    if (previo) await borrarDocumento(previo)
    if (await run(supabase.from('documents').insert({ application_id: a.id, doc_type: f.tipo, file_path: path }), 'Documento subido.')) form.reset()
  }
  async function copiaVerificada(d, file) {
    const path = await subirArchivo(file, 'verificado-' + d.doc_type); if (!path) return
    run(supabase.from('documents').update({ verified_path: path, verified_at: new Date().toISOString(), verified_by: session.user.id }).eq('id', d.id),
      'Copia verificada guardada. El candidato verá esta versión.')
  }

  const askExtra = e => {
    const form = e.target; const f = vals(e)
    run(supabase.from('extra_document_requests').insert({ application_id: a.id, doc_type: f.tipo, note: f.nota || null }), 'Documento adicional solicitado.',
      () => avisar('documentos_adicionales', { documento: f.tipo, nota: f.nota })).then(ok => ok && form.reset())
  }
  const saveTraining = e => { const f = vals(e); upsert('trainings', a.trainings?.[0], { start_date: f.fecha, location: f.lugar, details: f.detalle, company_id: a.company_id }, 'Capacitación guardada.', () => avisar('capacitacion', { fecha: fecha(f.fecha), lugar: f.lugar, detalle: f.detalle })) }
  const saveFlight = e => { const f = vals(e); upsert('flights', a.flights?.[0], { route: f.ruta, flight_date: f.fecha, airline: f.aerolinea || null }, 'Vuelo guardado.', () => avisar('vuelo', { ruta: f.ruta, fecha: fecha(f.fecha), aerolinea: f.aerolinea })) }
  const addNote = e => { const form = e.target; const f = vals(e); run(supabase.from('admin_notes').insert({ application_id: a.id, author: session.user.id, body: f.nota }), 'Nota agregada.').then(ok => ok && form.reset()) }
  async function enviarLibre(e) {
    const form = e.target; const f = vals(e)
    let subidos = []
    const archivos = Array.from(form.elements.adjuntos?.files || [])
    if (archivos.length) {
      const u = await subirAdjuntos(archivos, session.user.id)
      if (u.error) return flash(u.error, false)
      subidos = u.lista
    }
    const r = await enviarCorreo('libre', a, { asunto: f.asunto, mensaje: f.mensaje }, subidos)
    flash(r.ok ? 'Correo enviado.' : r.motivo, r.ok); if (r.ok) form.reset()
  }
  async function enviarRestablecer() {
    if (!window.confirm(`¿Enviar a ${c.email} un enlace para crear una nueva contraseña?`)) return
    const { error } = await supabase.auth.resetPasswordForEmail(c.email, { redirectTo: `${window.location.origin}/restablecer` })
    flash(error ? 'No se pudo enviar el enlace: ' + error.message : 'Enlace enviado al correo del candidato.', !error)
  }
  async function pedirFaltantes() {
    const r = await enviarCorreo('documentos_faltantes', a, { documentos: faltantes.map(nombreDoc).join(', ') })
    flash(r.ok ? 'Correo enviado al candidato con los documentos que faltan.' : r.motivo, r.ok)
  }

  // Elimina todo: primero la base de datos (si falla, no se toca nada), luego los archivos y al final la cuenta de acceso
  async function borrar() {
    if (window.prompt(`Esto elimina TODO de ${c.full_name}: registro, documentos, historial y su cuenta de acceso. Escribe ELIMINAR para confirmar:`) !== 'ELIMINAR') return
    const { data, error } = await supabase.rpc('eliminar_candidato', { p_candidate_id: c.id })
    if (error) return flash('No se pudo eliminar el registro: ' + error.message, false)
    const carpetaDe = data?.user_id || 'pre/' + c.id
    const rutas = new Set(data?.rutas || [])
    const { data: lista } = await supabase.storage.from('documentos').list(carpetaDe, { limit: 1000 })
    ;(lista || []).filter(o => o.id).forEach(o => rutas.add(`${carpetaDe}/${o.name}`))
    if (rutas.size) { const { error: e2 } = await supabase.storage.from('documentos').remove([...rutas]); if (e2) console.error(e2) }
    if (data?.user_id) {
      const { error: e3 } = await supabase.rpc('eliminar_cuenta', { p_user_id: data.user_id })
      if (e3) window.alert('Se eliminó el registro y sus documentos, pero no se pudo borrar la cuenta de acceso (' + e3.message + '). Puedes borrarla en Supabase → Authentication → Users.')
    }
    await reload(); onBack()
  }

  // Otros registros que parecen ser de la misma persona
  const mismo = x => {
    const o = x.candidates || {}
    return (o.email && c.email && o.email.toLowerCase() === c.email.toLowerCase())
      || (o.full_name?.toLowerCase() === c.full_name?.toLowerCase() && o.birth_date === c.birth_date)
  }
  const duplicados = todos.filter(x => x.id !== a.id && mismo(x))
  async function unir(x) {
    if (!window.confirm(`¿Traer a este registro los documentos y datos de ${x.candidates?.full_name} (${x.folio})? Ese otro registro se eliminará.`)) return
    const { error } = await supabase.rpc('unir_registros', { p_origen_app: x.id, p_destino_app: a.id })
    if (error) return flash('No se pudieron unir: ' + error.message, false)
    flash('Registros unidos.'); await reload()
  }

  let tel = (c.phone || '').replace(/\D/g, ''); if (tel.length === 10) tel = '52' + tel
  const historial = [...(a.application_status_history || [])].sort((x, y) => new Date(y.changed_at) - new Date(x.changed_at))
  const notas = [...(a.admin_notes || [])].sort((x, y) => new Date(y.created_at) - new Date(x.created_at))

  return (
    <>
      <div className="dash-head">
        <div>
          <button className="linkbtn" onClick={onBack}>← Volver a candidatos</button>
          <h1 style={{ display: 'flex', alignItems: 'center', gap: '.7rem' }}>{fotoUrl && <img className="avatar" style={{ width: 52, height: 52 }} src={fotoUrl} alt="" />}{c.full_name}</h1>
          <p className="dash-sub">{a.folio} · registrado el {fecha(a.created_at)}{!c.user_id && ' · sin cuenta en el sitio'}</p>
        </div>
        <div className="acts" style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
          {c.email && <a className="btn sec small" href={`mailto:${c.email}?subject=${encodeURIComponent('Tu proceso en Canadea · ' + a.folio)}`}>Abrir en mi correo</a>}
          {tel && <a className="btn sec small" href={`https://wa.me/${tel}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
          {c.user_id && c.email && <button className="btn sec small" onClick={enviarRestablecer}>Enviar enlace de nueva contraseña</button>}
          {role === 'admin' && <button className="btn danger small" onClick={borrar}>Eliminar registro</button>}
        </div>
      </div>
      <label className="check" style={{ marginBottom: '1rem' }}>
        <input type="checkbox" checked={notificar} disabled={!c.email} onChange={e => setNotificar(e.target.checked)} />
        Avisar al candidato por correo cuando haga cambios{!c.email && ' (no tiene correo registrado)'}
      </label>
      {msg && <p className={'alert ' + (msg.ok ? 'ok' : 'bad')} role="status">{msg.text}</p>}

      <div className="grid2">
        <div>
          <div className="card">
            <h3>Documentos</h3>
            {faltantes.length > 0 && (
              <div className="alert">
                <span>Faltan por subir: <b>{faltantes.map(nombreDoc).join(', ')}</b></span>
                <button className="btn small" disabled={!c.email} onClick={pedirFaltantes}>Pedir por correo</button>
              </div>
            )}
            {a.documents.map(d => (
              <div className="doc withthumb" key={d.id}>
                <DocThumb path={d.file_path} url={urls[d.file_path]} alt={nombreDoc(d.doc_type)} onClick={() => abrir(d.file_path)} />
                <div>
                  <b>{nombreDoc(d.doc_type)}</b> <span className={'tag ' + d.status}>{ESTADOS[d.status]}</span>{a.documents.filter(x => x.doc_type === d.doc_type).length > 1 && <span className="chip" style={{ marginLeft: '.4rem' }}>Repetido</span>}
                  <div className="meta">{[origenDe(d), fecha(d.updated_at)].filter(Boolean).join(' · ')}</div>
                </div>
                <div className="acts">
                  <button className="mini" onClick={() => abrir(d.file_path)}>Ver original</button>
                  {d.status === 'aprobado' && d.verified_path && d.verified_path !== d.file_path && <button className="mini" onClick={() => abrir(d.verified_path)}>Ver verificado</button>}
                  {d.status !== 'aprobado'
                    ? <button className="mini ok" onClick={() => review(d, 'aprobado')}>✓ Verificar</button>
                    : <button className="mini" onClick={() => review(d, 'pendiente')}>Quitar verificación</button>}
                  {d.status !== 'rechazado' && <button className="mini" onClick={() => rechazar(d)}>Rechazar</button>}
                  {d.status === 'aprobado' && (
                    <label className="filebtn">Copia verificada
                      <input type="file" accept=".pdf,image/*" onChange={e => e.target.files[0] && copiaVerificada(d, e.target.files[0])} />
                    </label>
                  )}
                  <button className="mini bad" onClick={() => eliminarDoc(d)}>Eliminar</button>
                </div>
                {d.reject_reason && <small>Motivo: {d.reject_reason}</small>}
              </div>
            ))}
            {a.documents.length === 0 && <p className="help">Sin documentos.</p>}
            <p className="help">Al verificar un documento, el candidato verá solo la versión verificada. Si subes una copia verificada, verá esa en lugar de la original.</p>
            <form onSubmit={subir} style={{ marginTop: '1rem' }}>
              <h3>Subir documento en nombre del candidato</h3>
              <div className="row2">
                <label>Tipo<select name="tipo">{TIPOS.map(t => <option key={t} value={t}>{nombreDoc(t)}</option>)}</select></label>
                <label>Archivo<input name="archivo" type="file" accept=".pdf,image/*" required /></label>
              </div>
              <button className="btn small">Subir</button>
            </form>
            <form onSubmit={askExtra} style={{ marginTop: '1rem' }}>
              <h3>Solicitar documento adicional</h3>
              <div className="row2">
                <label>Documento<input name="tipo" required /></label>
                <label>Nota para el candidato<input name="nota" /></label>
              </div>
              <button className="btn small">Solicitar</button>
            </form>
            {a.extra_document_requests.map(x => <p key={x.id} className="help">{x.doc_type}: {x.fulfilled ? 'entregado' : 'pendiente'}</p>)}
          </div>

          <form className="card" onSubmit={saveCand}>
            <h3>Datos personales</h3>
            <div className="row2">
              <label>Nombre completo<input name="nombre" defaultValue={c.full_name} required /></label>
              <label>Fecha de nacimiento<input name="nacimiento" type="date" defaultValue={c.birth_date} required /></label>
              <label>Correo<input name="email" type="email" defaultValue={c.email || ''} /></label>
              <label>Teléfono<input name="telefono" defaultValue={c.phone || ''} /></label>
            </div>
            <button className="btn small">Guardar datos</button>
          </form>

          <form className="card" onSubmit={saveTraining}>
            <h3>Capacitación pagada</h3>
            <div className="row2">
              <label>Fecha<input name="fecha" type="date" defaultValue={a.trainings?.[0]?.start_date} required /></label>
              <label>Lugar<input name="lugar" defaultValue={a.trainings?.[0]?.location} required /></label>
            </div>
            <label>Detalle para el candidato<input name="detalle" defaultValue={a.trainings?.[0]?.details} required /></label>
            <button className="btn small">Guardar</button>
          </form>

          <form className="card" onSubmit={saveFlight}>
            <h3>Vuelo</h3>
            <div className="row2">
              <label>Ruta<input name="ruta" defaultValue={a.flights?.[0]?.route} required /></label>
              <label>Fecha<input name="fecha" type="date" defaultValue={a.flights?.[0]?.flight_date} required /></label>
            </div>
            <label>Aerolínea<input name="aerolinea" defaultValue={a.flights?.[0]?.airline || ''} /></label>
            <button className="btn small">Guardar</button>
          </form>
        </div>

        <div>
          <div className="card">
            <h3>Etapa</h3>
            <select value={a.stage} onChange={e => setStage(e.target.value)}>
              {stages.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
          </div>
          <form className="card" onSubmit={saveApp}>
            <h3>Proceso y vacante</h3>
            <label>Programa<select name="programa" defaultValue={a.program || 'temporal'}><option value="temporal">Trabajo temporal</option><option value="permanente">Con permanencia</option></select></label>
            <label>Empresa asignada<select name="empresa" defaultValue={a.company_id || ''}><option value="">Sin asignar</option>{companies.filter(x => x.active).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
            <label>Vacante a ocupar o postulada<input name="vacante" defaultValue={a.job_title || ''} placeholder="Ej. Operador agrícola, Ontario" /></label>
            <button className="btn small">Guardar</button>
          </form>
          <form className="card" onSubmit={enviarLibre}>
            <h3>Enviar un correo</h3>
            <p className="help">Sale desde el correo oficial de Canadea con su diseño.</p>
            <label>Asunto<input name="asunto" required /></label>
            <label>Adjuntos (opcional)<input name="adjuntos" type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx" /></label>
            <label>Mensaje<textarea name="mensaje" rows="4" required style={{ width: '100%', padding: '.6rem', border: '1px solid #b9c3cf', borderRadius: 6, font: 'inherit' }} /></label>
            <button className="btn small" disabled={!c.email}>Enviar</button>
          </form>
          <div className="card">
            <h3>Notas internas</h3>
            <p className="help">Solo las ve el equipo, no el candidato.</p>
            <form onSubmit={addNote}><label>Nueva nota<input name="nota" required /></label><button className="btn small">Agregar</button></form>
            {notas.map(n => <div className="note" key={n.id}>{n.body}<small>{fecha(n.created_at)}</small></div>)}
          </div>
          {duplicados.length > 0 && (
            <div className="card">
              <h3>Posibles duplicados</h3>
              <p className="help">Hay otros registros con el mismo correo, o con el mismo nombre y fecha de nacimiento. Si es la misma persona, puedes traer aquí sus documentos y datos.</p>
              {duplicados.map(x => (
                <div className="note" key={x.id}>
                  <b>{x.candidates?.full_name}</b> · {x.folio}
                  <small>{x.documents.length} documentos · {x.candidates?.user_id ? 'con cuenta' : 'sin cuenta'}</small>
                  {role === 'admin' && <button className="mini" onClick={() => unir(x)}>Unir en este registro</button>}
                </div>
              ))}
            </div>
          )}
          <div className="card">
            <h3>Historial de etapas</h3>
            <ul className="hist">{historial.map(h => <li key={h.id}>{labelEtapa(h.stage)}<span>{fecha(h.changed_at)}</span></li>)}</ul>
            {historial.length === 0 && <p className="help">Sin movimientos todavía.</p>}
          </div>
        </div>
      </div>
    </>
  )
}
