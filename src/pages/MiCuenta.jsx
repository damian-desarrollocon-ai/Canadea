import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../supabase'
import { agency, stages } from '../brand'
import { subirArchivo, validarArchivo } from '../files'
import { nombreDoc, ESTADOS, fecha, abrirDocumento, useUrls } from '../lib/docs'
import DocThumb from '../components/DocThumb'
import PasswordInput from '../components/PasswordInput'
import { useAuth } from '../auth'
import FaceCapture from '../components/FaceCapture'
import DocPicker from '../components/DocPicker'
import '../dashboard.css'

const SELECT = `id, folio, stage, program, job_title, created_at,
  candidates(id, full_name, email, phone, birth_date),
  companies(name),
  documents(id, doc_type, status, reject_reason, file_path, verified_path, updated_at),
  flights(route, flight_date, airline),
  trainings(start_date, location, details),
  extra_document_requests(id, doc_type, note, fulfilled),
  application_status_history(stage, changed_at)`

const PASOS = {
  registro: 'Estamos recibiendo tu registro. Revisa que todos tus documentos estén completos.',
  documentos: 'Estamos validando tu documentación. Si algo necesita corrección, te lo indicaremos aquí.',
  seleccion: 'Estamos buscando vacantes que se ajusten a tu perfil, experiencia y trayectoria.',
  propuesta: 'Revisa tu correo: la empresa interesada te enviará su propuesta laboral y sus condiciones.',
  cita_sre: 'Te indicaremos la fecha, el lugar y los documentos que debes llevar a tu cita en Relaciones Exteriores.',
  viaje: 'Estamos coordinando tu viaje. Aquí verás los datos de tu vuelo cuando estén asignados.',
}
const OBLIGATORIOS = ['pasaporte', 'cv', 'ine_anverso', 'ine_reverso', 'rostro']
// Si hay varios documentos del mismo tipo, se muestra solo el mejor: el verificado o, si no, el más reciente
function mejorPorTipo(lista) {
  const orden = { aprobado: 2, pendiente: 1, rechazado: 0 }
  const por = new Map()
  for (const d of lista) {
    const act = por.get(d.doc_type)
    const mejor = !act || orden[d.status] > orden[act.status]
      || (orden[d.status] === orden[act.status] && new Date(d.updated_at) > new Date(act.updated_at))
    if (mejor) por.set(d.doc_type, d)
  }
  return [...por.values()]
}
const rutaVisible = d => (d.status === 'aprobado' ? (d.verified_path || d.file_path) : d.file_path)
const label = k => stages.find(s => s.key === k)?.label || k

export default function MiCuenta() {
  const { avatarUrl, refreshAvatar } = useAuth()
  const [app, setApp] = useState(undefined)
  const [tab, setTab] = useState('resumen')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const [nuevoTipo, setNuevoTipo] = useState('')

  const flash = (text, ok = true) => setMsg({ text, ok })

  async function load() {
    const { data, error } = await supabase.from('applications').select(SELECT)
      .order('created_at', { ascending: false }).limit(1)
      .order('changed_at', { referencedTable: 'application_status_history', ascending: false })
      .maybeSingle()
    if (error) { console.error(error); flash('No pudimos cargar tu información.', false) }
    setApp(data ?? null)
  }
  useEffect(() => { load(); refreshAvatar() }, [])

  async function accion(fn, ok) {
    setBusy(true); setMsg(null)
    try { await fn(); flash(ok); await load(); refreshAvatar() }
    catch (e) { console.error(e); flash(e.validacion ? e.message : 'No pudimos completar la acción. Intenta de nuevo.', false) }
    finally { setBusy(false) }
  }
  const validar = file => { const p = validarArchivo(file); if (p) { const e = new Error(p); e.validacion = true; throw e } return file }

  const reemplazar = (doc, file) => accion(async () => {
    const path = await subirArchivo(validar(file), doc.doc_type)
    const { error } = await supabase.rpc('reemplazar_documento', { p_document_id: doc.id, p_path: path }); if (error) throw error
  }, 'Documento enviado. Lo revisaremos pronto.')
  const cumplir = (x, file) => accion(async () => {
    const path = await subirArchivo(validar(file), x.doc_type)
    const { error } = await supabase.rpc('cumplir_extra', { p_extra_id: x.id, p_path: path }); if (error) throw error
  }, 'Documento entregado.')
  const agregar = (tipo, file) => accion(async () => {
    const path = await subirArchivo(validar(file), tipo)
    const { error } = await supabase.from('documents').insert({ application_id: app.id, doc_type: tipo, file_path: path }); if (error) throw error
    setNuevoTipo('')
  }, 'Documento agregado.')
  const ver = d => abrirDocumento(rutaVisible(d)).catch(() => flash('No se pudo abrir el documento.', false))

  const guardarDatos = e => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target))
    accion(async () => { const { error } = await supabase.rpc('actualizar_mis_datos', { p_full_name: f.nombre, p_phone: f.telefono }); if (error) throw error }, 'Datos actualizados.')
  }
  const cambiarPass = e => {
    e.preventDefault(); const form = e.target; const f = Object.fromEntries(new FormData(form))
    if (f.pass !== f.pass2) return flash('Las contraseñas no coinciden.', false)
    accion(async () => { const { error } = await supabase.auth.updateUser({ password: f.pass }); if (error) throw error; form.reset() }, 'Contraseña actualizada.')
  }
  const copiar = async () => {
    try { await navigator.clipboard.writeText(app.folio); flash('Folio copiado.') } catch { flash('No se pudo copiar. Selecciónalo manualmente.', false) }
  }

  const urls = useUrls((app?.documents ? mejorPorTipo(app.documents) : []).map(rutaVisible))

  const completar = e => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target))
    accion(async () => {
      const { data: { user } } = await supabase.auth.getUser()
      const { data: cand, error } = await supabase.from('candidates')
        .insert({ user_id: user.id, full_name: f.nombre, birth_date: f.nacimiento, phone: f.telefono || null, email: user.email }).select('id').single()
      if (error) throw error
      const { error: e2 } = await supabase.from('applications').insert({ candidate_id: cand.id, program: f.programa })
      if (e2) throw e2
    }, 'Registro completado. Ahora sube tus documentos.')
  }

  if (app === undefined) return <section className="wrap"><p>Cargando…</p></section>
  if (app === null) return (
    <section className="wrap narrow">
      <h1>Completa tu registro</h1>
      <p>Tu cuenta ya está creada. Faltan unos datos para abrir tu expediente.</p>
      {msg && <p className={'alert ' + (msg.ok ? 'ok' : 'bad')} role="status">{msg.text}</p>}
      <form className="card" onSubmit={completar}>
        <label>Nombre completo<input name="nombre" required /></label>
        <label>Fecha de nacimiento<input name="nacimiento" type="date" required /></label>
        <label>Teléfono<input name="telefono" /></label>
        <label>Programa de interés
          <select name="programa"><option value="temporal">Trabajo temporal</option><option value="permanente">Con permanencia</option></select>
        </label>
        <button className="btn" disabled={busy}>Continuar</button>
      </form>
    </section>
  )

  const c = app.candidates || {}
  const idx = Math.max(0, stages.findIndex(s => s.key === app.stage))
  const pct = Math.round(((idx + 1) / stages.length) * 100)
  const docs = mejorPorTipo(app.documents)
  const aCorregir = docs.filter(d => d.status === 'rechazado')
  const extras = (app.extra_document_requests || []).filter(x => !x.fulfilled)
  const faltantes = ['permiso'].filter(t => !app.documents.some(d => d.doc_type === t))
  const porSubir = OBLIGATORIOS.filter(t => !app.documents.some(d => d.doc_type === t))
  const pendientes = aCorregir.length + extras.length + porSubir.length
  const training = app.trainings?.[0]
  const flight = app.flights?.[0]
  const puedeReemplazar = d => d.status === 'rechazado' || d.status === 'pendiente'

  return (
    <section className="wrap dash">
      <div className="dash-head">
        <div className="who">
          {avatarUrl
            ? <img className="avatar lg" src={avatarUrl} alt="Tu foto de perfil" />
            : <span className="avatar lg" aria-hidden="true">{(c.full_name || '?').charAt(0).toUpperCase()}</span>}
          <div>
            <h1>Hola, {c.full_name?.split(' ')[0]}</h1>
            <p className="dash-sub">Bienvenido a tu panel de Canadea. Aquí das seguimiento a tu proceso.</p>
          </div>
        </div>
        <div className="card" style={{ margin: 0, padding: '.7rem 1rem' }}>
          <span className="muted">Tu folio</span><br />
          <b>{app.folio}</b>{' '}
          <button type="button" className="linkbtn" onClick={copiar}>Copiar</button>
        </div>
      </div>

      {msg && <p className={'alert ' + (msg.ok ? 'ok' : 'bad')} role="status">{msg.text}</p>}

      <div className="tabs" role="tablist">
        {[['resumen', 'Resumen'], ['documentos', 'Mis documentos'], ['datos', 'Mis datos']].map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            {l}{k === 'documentos' && pendientes > 0 && <span className="badge">{pendientes}</span>}
          </button>
        ))}
      </div>

      {tab === 'resumen' && (
        <div className="grid2">
          <div>
            {pendientes > 0 && (
              <div className="alert bad">
                <span>Tienes {pendientes} {pendientes === 1 ? 'documento' : 'documentos'} por atender{porSubir.length > 0 && <>: te falta subir {porSubir.map(nombreDoc).join(', ')}</>}.</span>
                <button className="btn small" onClick={() => setTab('documentos')}>Ver documentos</button>
              </div>
            )}
            <div className="card">
              <h3>Tu avance: {label(app.stage)}</h3>
              <div className="progress" aria-label={`Avance ${pct}%`}><i style={{ width: pct + '%' }} /></div>
              <p className="help">{PASOS[app.stage]}</p>
              <ol className="timeline">
                {stages.map((s, i) => <li key={s.key} className={i < idx ? 'done' : i === idx ? 'now' : ''}>{s.label}</li>)}
              </ol>
            </div>
            {training && (
              <div className="notice">
                <h3>Capacitación pagada</h3>
                <p><b>{fecha(training.start_date)}</b> · {training.location}</p>
                <p>{training.details}</p>
              </div>
            )}
            {flight && <div className="card"><h3>Tu vuelo</h3><p>{flight.route} · {fecha(flight.flight_date)}{flight.airline && ` · ${flight.airline}`}</p></div>}
          </div>
          <div>
            <div className="card">
              <h3>Tu proceso</h3>
              <p className="help">Programa: <b>{app.program === 'permanente' ? 'Con permanencia' : 'Trabajo temporal'}</b></p>
              <p className="help">Vacante: <b>{app.job_title || 'Por asignar'}</b></p>
              <p className="help">Empresa: <b>{app.companies?.name || 'Aún sin asignar'}</b></p>
              <p className="help">Registro: <b>{fecha(app.created_at)}</b></p>
            </div>
            <div className="card">
              <h3>Actividad reciente</h3>
              {app.application_status_history?.length ? (
                <ul className="hist">
                  {app.application_status_history.slice(0, 6).map((h, i) => <li key={i}>{label(h.stage)}<span>{fecha(h.changed_at)}</span></li>)}
                </ul>
              ) : <p className="help">Aún no hay movimientos.</p>}
            </div>
            <div className="card">
              <h3>¿Necesitas ayuda?</h3>
              <p className="help">Escríbenos a <a href={`mailto:${agency.correoOficial}`}>{agency.correoOficial}</a> e incluye tu folio.</p>
            </div>
          </div>
        </div>
      )}

      {tab === 'documentos' && (
        <>
          {porSubir.length > 0 && (
            <div className="card">
              <h3>Documentos por subir</h3>
              <p className="help">Aún no has subido estos documentos. Puedes hacerlo ahora o más tarde.</p>
              {porSubir.map(t => (
                <div className="doc" key={t}>
                  <div><b>{nombreDoc(t)}</b></div>
                  {t === 'rostro'
                    ? <FaceCapture onCapture={f => agregar('rostro', f)} />
                    : <DocPicker label="Subir archivo" nombre={t} disabled={busy} onFile={f => agregar(t, f)} />}
                </div>
              ))}
            </div>
          )}
          <div className="card">
            <h3>Mis documentos</h3>
            {docs.map(d => (
              <div className="doc withthumb" key={d.id}>
                <DocThumb path={rutaVisible(d)} url={urls[rutaVisible(d)]} alt={nombreDoc(d.doc_type)} onClick={() => ver(d)} />
                <div>
                  <b>{nombreDoc(d.doc_type)}</b> <span className={'tag ' + d.status}>{ESTADOS[d.status]}</span>
                  <div className="meta">{d.status === 'aprobado' ? 'Verificado por Canadea · ' : 'Actualizado: '}{fecha(d.updated_at)}</div>
                </div>
                <div className="acts">
                  <button type="button" className="mini" onClick={() => ver(d)}>Ver</button>
                  {puedeReemplazar(d) && (
                    d.doc_type === 'rostro'
                      ? <FaceCapture onCapture={f => reemplazar(d, f)} />
                      : <DocPicker label={d.status === 'rechazado' ? 'Subir de nuevo' : 'Reemplazar'} nombre={d.doc_type} disabled={busy} onFile={f => reemplazar(d, f)} />
                  )}
                </div>
                {d.status === 'rechazado' && d.reject_reason && <small>Motivo: {d.reject_reason}</small>}
              </div>
            ))}
            {docs.length === 0 && <p className="help">Aún no has subido documentos.</p>}
          </div>

          {extras.length > 0 && (
            <div className="card">
              <h3>Documentos adicionales solicitados</h3>
              {extras.map(x => (
                <div className="doc" key={x.id}>
                  <div><b>{nombreDoc(x.doc_type)}</b><div className="meta">{x.note}</div></div>
                  <DocPicker label="Subir" nombre={x.doc_type} disabled={busy} onFile={f => cumplir(x, f)} />
                </div>
              ))}
            </div>
          )}

          {faltantes.length > 0 && (
            <div className="card">
              <h3>Agregar un documento</h3>
              <p className="help">Puedes agregar los documentos que aún no tienes cargados (PDF, JPG, PNG o WEBP, máximo 10 MB).</p>
              <div className="toolbar">
                <select value={nuevoTipo} onChange={e => setNuevoTipo(e.target.value)}>
                  <option value="">Elige el documento</option>
                  {faltantes.map(t => <option key={t} value={t}>{nombreDoc(t)}</option>)}
                </select>
                <DocPicker label="Elegir archivo" nombre={nuevoTipo || 'documento'} disabled={busy || !nuevoTipo} onFile={f => agregar(nuevoTipo, f)} />
              </div>
            </div>
          )}
        </>
      )}

      {tab === 'datos' && (
        <div className="grid2">
          <form className="card" onSubmit={guardarDatos}>
            <h3>Mis datos</h3>
            <label>Nombre completo<input name="nombre" defaultValue={c.full_name} required /></label>
            <label>Teléfono<input name="telefono" defaultValue={c.phone || ''} /></label>
            <label>Correo<input value={c.email || ''} disabled readOnly /></label>
            <label>Fecha de nacimiento<input value={c.birth_date || ''} disabled readOnly /></label>
            <p className="help">Para cambiar tu correo o tu fecha de nacimiento, escríbenos a {agency.correoOficial}.</p>
            <button className="btn" disabled={busy}>Guardar cambios</button>
          </form>
          <form className="card" onSubmit={cambiarPass}>
            <h3>Cambiar contraseña</h3>
            <PasswordInput label="Nueva contraseña" name="pass" minLength={8} required autoComplete="new-password" />
            <PasswordInput label="Repite la contraseña" name="pass2" minLength={8} required autoComplete="new-password" />
            <button className="btn" disabled={busy}>Actualizar contraseña</button>
          </form>
        </div>
      )}
    </section>
  )
}
