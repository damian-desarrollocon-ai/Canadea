import { useEffect, useRef, useState } from 'react'

// Subir un documento: elegir un archivo o tomarle foto con la cámara (con un marco para centrarlo)
export default function DocPicker({ onFile, disabled = false, label = 'Elegir archivo', nombre = 'documento' }) {
  const [open, setOpen] = useState(false)
  const [phase, setPhase] = useState('starting') // starting | live | review | archivo | error
  const [shot, setShot] = useState(null)
  const video = useRef(null)
  const stream = useRef(null)

  function stop() { stream.current?.getTracks().forEach(t => t.stop()); stream.current = null }
  function close() { stop(); setOpen(false); setShot(null) }
  useEffect(() => stop, [])
  useEffect(() => {
    if (!open) return
    const onKey = e => e.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])
  useEffect(() => {
    const v = video.current
    if (phase === 'live' && v && stream.current && v.srcObject !== stream.current) { v.srcObject = stream.current; v.play?.() }
  }, [phase])

  async function abrirCamara() {
    setOpen(true); setShot(null); setPhase('starting')
    if (!navigator.mediaDevices?.getUserMedia) return setPhase('error')
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1920 } }, audio: false })
      setPhase('live')
    } catch { setPhase('error') }
  }
  function capturar() {
    const v = video.current
    const sw = Math.min(v.videoWidth, v.videoHeight * 0.75), sh = sw / 0.75      // zona visible (3:4)
    const sx = (v.videoWidth - sw) / 2, sy = (v.videoHeight - sh) / 2
    const fw = sw * 0.88, fh = fw / 1.5                                           // marco del documento
    const c = document.createElement('canvas'); c.width = 1500; c.height = 1000
    c.getContext('2d').drawImage(v, sx + (sw - fw) / 2, sy + (sh - fh) / 2, fw, fh, 0, 0, 1500, 1000)
    c.toBlob(blob => { stop(); setShot({ blob, url: URL.createObjectURL(blob) }); setPhase('review') }, 'image/jpeg', 0.92)
  }
  function usar() { onFile(new File([shot.blob], `${nombre}.jpg`, { type: 'image/jpeg' })); close() }
  // Muestra una vista previa del archivo elegido y pide confirmar antes de usarlo
  function previsualizar(f) {
    setShot({ file: f, url: f.type?.startsWith('image/') ? URL.createObjectURL(f) : null })
    setOpen(true); setPhase('archivo')
  }
  function desdeArchivo(e) { const f = e.target.files[0]; if (f) previsualizar(f); e.target.value = '' }

  return (
    <span className="docpick">
      <label className="filebtn">{label}
        <input type="file" accept=".pdf,image/*" disabled={disabled} onChange={desdeArchivo} />
      </label>
      <button type="button" className="filebtn" disabled={disabled} onClick={abrirCamara}>Tomar foto</button>

      {open && (
        <div className="fc-modal" role="dialog" aria-modal="true" aria-label="Tomar foto del documento">
          {phase === 'starting' && <p className="fc-msg">Solicitando acceso a la cámara…</p>}
          {phase === 'live' && (
            <>
              <div className="fc-stage">
                <video ref={video} playsInline muted style={{ transform: 'none' }} />
                <div className="fc-frame" />
              </div>
              <p className="fc-msg" aria-live="polite">Coloca el documento dentro del marco, con buena luz y sin reflejos</p>
              <button type="button" className="btn gold" onClick={capturar}>Tomar foto</button>
              <button type="button" className="fc-link" onClick={close}>Cancelar</button>
            </>
          )}
          {phase === 'review' && (
            <>
              <div className="fc-stage" style={{ aspectRatio: '3/2' }}><img src={shot.url} alt="Foto del documento" /></div>
              <p className="fc-msg">¿Se lee todo con claridad?</p>
              <button type="button" className="btn gold" onClick={usar}>Usar esta foto</button>
              <button type="button" className="fc-link" onClick={abrirCamara}>Repetir</button>
            </>
          )}
          {phase === 'archivo' && (
            <>
              {shot.url
                ? <div className="fc-stage fc-free"><img src={shot.url} alt="Vista previa del documento" /></div>
                : <div className="fc-card"><div className="thumb pdf big">PDF</div><p>{shot.file.name}</p></div>}
              <p className="fc-msg">¿Es el documento correcto y se ve completo?</p>
              <button type="button" className="btn gold" onClick={() => { onFile(shot.file); close() }}>Usar este documento</button>
              <button type="button" className="fc-link" onClick={close}>Elegir otro</button>
            </>
          )}
          {phase === 'error' && (
            <div className="fc-card">
              <h2>No pudimos usar la cámara</h2>
              <p>Revisa que hayas dado permiso a la cámara en tu navegador, o toma la foto con la cámara de tu dispositivo.</p>
              <label className="fc-upload">Abrir cámara del dispositivo
                <input type="file" accept="image/*" capture="environment" onChange={desdeArchivo} />
              </label>
              <button type="button" className="fc-link" onClick={close}>Cancelar</button>
            </div>
          )}
        </div>
      )}
    </span>
  )
}
