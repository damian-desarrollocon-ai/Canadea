import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { supabase, demoMode } from '../supabase'
import { isStaff, useAuth } from '../auth'
import Logo from '../Logo'
import PasswordInput from '../components/PasswordInput'

export default function Login() {
  const nav = useNavigate()
  const { session, role, loading } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')

  // Si ya hay una sesión abierta, no hace falta volver a iniciar sesión
  if (!demoMode && !loading && session) return <Navigate to={isStaff(role) ? '/admin' : '/cuenta'} replace />

  async function onSubmit(e) {
    e.preventDefault()
    setError('')
    if (demoMode) return nav('/consulta')
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (error) {
      console.error(error)
      const m = error.message || ''
      if (/not confirmed/i.test(m)) return setError('Tu correo aún no está confirmado. Revisa tu bandeja de entrada o pide a la agencia que lo confirme.')
      if (/invalid login/i.test(m)) return setError('Correo o contraseña incorrectos.')
      return setError('No pudimos iniciar sesión. Intenta de nuevo en unos minutos.')
    }
    const { data: p } = await supabase.from('profiles').select('role').eq('id', data.user.id).maybeSingle()
    nav(isStaff(p?.role) ? '/admin' : '/cuenta')
  }

  return (
    <section className="wrap narrow">
      <div className="auth-logo site-logo"><Logo /></div>
      <h1>Ingresar</h1>
      <form onSubmit={onSubmit} className="card">
        <label>Correo<input type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" /></label>
        <PasswordInput label="Contraseña" value={password} onChange={e => setPassword(e.target.value)} required autoComplete="current-password" />
        <p style={{ margin: '-.4rem 0 1rem' }}><Link to="/olvide">¿Olvidaste tu contraseña?</Link></p>
        <button className="btn">Ingresar</button>
        {error && <p className="err" role="alert">{error}</p>}
        {demoMode && <p className="hint">Demo: cualquier dato te lleva a la consulta de folio.</p>}
      </form>
      <p>¿Aún no tienes cuenta? <Link to="/registro">Regístrate</Link></p>
    </section>
  )
}
