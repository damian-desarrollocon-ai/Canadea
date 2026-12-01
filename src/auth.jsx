import { createContext, useContext, useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { supabase } from './supabase'

const STAFF = ['admin', 'reclutador']
const Ctx = createContext({ session: null, role: null, loading: false, avatarUrl: null, signOut: () => {} })
export const useAuth = () => useContext(Ctx)
export const isStaff = role => STAFF.includes(role)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [ready, setReady] = useState(!supabase)      // ya se leyó la sesión guardada en el navegador
  const [role, setRole] = useState(null)
  const [roleReady, setRoleReady] = useState(true)
  const [avatarUrl, setAvatarUrl] = useState(null)

  // 1) Recupera la sesión guardada y escucha inicios y cierres de sesión
  useEffect(() => {
    if (!supabase) return
    let activo = true
    supabase.auth.getSession().then(({ data }) => {
      if (!activo) return
      setSession(data.session); setReady(true)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_evento, s) => { setSession(s); setReady(true) })
    return () => { activo = false; sub.subscription.unsubscribe() }
  }, [])

  // 2) Lee el rol solo cuando cambia la persona (no en cada renovación del token)
  const uid = session?.user?.id
  useEffect(() => {
    if (!supabase || !ready) return
    if (!uid) { setRole(null); setRoleReady(true); return }
    let activo = true
    setRoleReady(false)
    supabase.from('profiles').select('role').eq('id', uid).maybeSingle()
      .then(({ data }) => { if (activo) { setRole(data?.role ?? 'candidato'); setRoleReady(true) } })
    return () => { activo = false }
  }, [uid, ready])

  // 3) Foto de perfil: la foto de rostro que el equipo ya verificó (solo candidatos; el equipo no la usa)
  useEffect(() => {
    if (!supabase || !uid || !roleReady || isStaff(role)) { setAvatarUrl(null); return }
    let activo = true
    ;(async () => {
      const { data } = await supabase.from('documents').select('file_path, verified_path')
        .eq('doc_type', 'rostro').eq('status', 'aprobado').limit(1).maybeSingle()
      const path = data?.verified_path || data?.file_path
      if (!path) { if (activo) setAvatarUrl(null); return }
      const { data: s } = await supabase.storage.from('documentos').createSignedUrl(path, 3600)
      if (activo) setAvatarUrl(s?.signedUrl ?? null)
    })()
    return () => { activo = false }
  }, [uid, role, roleReady])

  const loading = !ready || !roleReady
  const signOut = () => supabase?.auth.signOut()
  return <Ctx.Provider value={{ session, role, loading, avatarUrl, signOut }}>{children}</Ctx.Provider>
}

// Protege rutas: sin sesión → login; `staff` exige rol admin o reclutador
export function RequireAuth({ staff = false, children }) {
  const { session, role, loading } = useAuth()
  if (!supabase) return <section className="wrap"><p>Conecta Supabase en el archivo .env para usar esta sección.</p></section>
  if (loading) return <section className="wrap"><p>Cargando…</p></section>
  if (!session) return <Navigate to="/login" replace />
  if (staff && !isStaff(role)) return <Navigate to="/cuenta" replace />
  return children
}
