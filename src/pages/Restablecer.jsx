import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase, recoveryAlCargar, errorEnlace } from '../supabase'
import { useAuth, isStaff } from '../auth'
import PasswordInput from '../components/PasswordInput'
import Logo from '../Logo'

export default function Restablecer() {
  const nav = useNavigate()
  const { session, loading } = useAuth()
  const [recuperando, setRecuperando] = useState(recoveryAlCargar)
  const [p1, setP1] = useState('')
  const [p2, setP2] = useState('')
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)

  useEffect(() => {
    if (!supabase) return
    const { data: sub } = supabase.auth.onAuthStateChange(evento => { if (evento === 'PASSWORD_RECOVERY') setRecuperando(true) })
    return () => sub.subscription.unsubscribe()
  }, [])

  async function onSubmit(e) {
    e.preventDefault()
    setError('')
    if (p1.length < 8) return setError('La contraseña debe tener al menos 8 caracteres.')
    if (p1 !== p2) return setError('Las contraseñas no coinciden.')
    setGuardando(true)
    const { error: err } = await supabase.auth.updateUser({ password: p1 })
    if (err) {
      console.error(err)
      setGuardando(false)
      return setError(/different|same/i.test(err.message) ? 'La nueva contraseña debe ser distinta de la anterior.' : 'No pudimos actualizar tu contraseña. Solicita un enlace nuevo.')
    }
    const { data: p } = await supabase.from('profiles').select('role').eq('id', session.user.id).maybeSingle()
    nav(isStaff(p?.role) ? '/admin' : '/cuenta', { replace: true })
  }

  if (loading) return <section className="wrap narrow"><p>Verificando enlace…</p></section>

  if (!(recuperando && session)) return (
    <section className="wrap narrow">
      <div className="auth-logo site-logo"><Logo /></div>
      <h1>Enlace no válido</h1>
      <p>{errorEnlace === 'otp_expired' ? 'Este enlace venció o ya se usó.' : 'Este enlace no es válido.'} Solicita uno nuevo para crear tu contraseña.</p>
      <Link className="btn" to="/olvide">Solicitar un enlace nuevo</Link>
    </section>
  )

  return (
    <section className="wrap narrow">
      <div className="auth-logo site-logo"><Logo /></div>
      <h1>Crea tu nueva contraseña</h1>
      <form onSubmit={onSubmit} className="card">
        <PasswordInput label="Nueva contraseña" value={p1} onChange={e => setP1(e.target.value)} minLength={8} required autoComplete="new-password" />
        <p className="hint" style={{ marginTop: '-.6rem' }}>Mínimo 8 caracteres.</p>
        <PasswordInput label="Repite la contraseña" value={p2} onChange={e => setP2(e.target.value)} minLength={8} required autoComplete="new-password" />
        {p2 && p1 !== p2 && <p className="err" role="alert" style={{ marginTop: '-.6rem' }}>Las contraseñas no coinciden.</p>}
        <button className="btn" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar contraseña'}</button>
        {error && <p className="err" role="alert">{error}</p>}
      </form>
    </section>
  )
}
