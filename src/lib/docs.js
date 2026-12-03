import { useEffect, useState } from 'react'
import { supabase } from '../supabase'

export const NOMBRES = { pasaporte: 'Pasaporte', cv: 'CV', ine: 'INE', ine_anverso: 'INE (anverso)', ine_reverso: 'INE (reverso)', rostro: 'Foto de rostro', permiso: 'Permiso de trabajo' }
export const nombreDoc = t => NOMBRES[t] || t
export const ESTADOS = { pendiente: 'En revisión', aprobado: 'Verificado', rechazado: 'Requiere corrección' }
export const fecha = d => (d ? new Date(d).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }) : '')

// Abre un documento privado con un enlace temporal de 60 segundos
export async function abrirDocumento(path) {
  const w = window.open('', '_blank')
  try {
    const { data, error } = await supabase.storage.from('documentos').createSignedUrl(path, 60)
    if (error) throw error
    w.location = data.signedUrl
  } catch (e) { w?.close(); throw e }
}

export const esPdf = path => /\.pdf$/i.test(path || '')

// Enlaces temporales (1 hora) para mostrar varias imágenes a la vez: { ruta: url }
export function useUrls(paths) {
  const [urls, setUrls] = useState({})
  const clave = JSON.stringify([...new Set(paths.filter(Boolean))].sort())
  useEffect(() => {
    const lista = JSON.parse(clave)
    if (!lista.length) { setUrls({}); return }
    let activo = true
    supabase.storage.from('documentos').createSignedUrls(lista, 3600).then(({ data }) => {
      if (!activo || !data) return
      setUrls(Object.fromEntries(data.filter(x => x.signedUrl).map(x => [x.path, x.signedUrl])))
    })
    return () => { activo = false }
  }, [clave])
  return urls
}
