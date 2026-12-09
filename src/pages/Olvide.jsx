import { useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, demoMode } from '../supabase'
import Logo from '../Logo'

export default function Olvide() {
  const [email, setEmail] = useState('')
  const [estado, setEstado] = useState('') // '' | enviando | listo | limite | error

  async function onSubmit(e) {
    e.preventDefault()
    if (demoMode) return setEstado('listo')
    setEstado('enviando')
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/restablecer` })
    if (error) { console.error(error); return setEstado(/rate limit|too many|security purposes/i.test(error.message) ? 'limite' : 'error') }
    setEstado('listo') // siempre el mismo mensaje, exista o no la cuenta
  }

  return (
    <section className="wrap narrow">
      <div className="auth-logo site-logo"><Logo /></div>
      <h1>Restablecer contraseña</h1>
      {estado === 'listo' ? (
        <div className="card">
          <p>Si ese correo tiene una cuenta, te enviamos un enlace para crear una nueva contraseña.</p>
          <p className="help">Revisa tu bandeja de entrada y la carpeta de spam. El enlace vence pronto y solo se puede usar una vez.</p>
          <Link className="btn" to="/login">Volver a iniciar sesión</Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="card">
          <p className="help">Escribe el correo con el que te registraste y te enviaremos un enlace.</p>
          <label>Correo<input type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" /></label>
          <button className="btn" disabled={estado === 'enviando'}>{estado === 'enviando' ? 'Enviando…' : 'Enviar enlace'}</button>
          {estado === 'limite' && <p className="err" role="alert">Hiciste varias solicitudes seguidas. Espera unos minutos e inténtalo de nuevo.</p>}
          {estado === 'error' && <p className="err" role="alert">No pudimos enviar el correo. Inténtalo de nuevo en unos minutos.</p>}
        </form>
      )}
      <p><Link to="/login">← Volver a iniciar sesión</Link></p>
    </section>
  )
}
