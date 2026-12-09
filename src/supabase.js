import { createClient } from '@supabase/supabase-js'
const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

// Se lee ANTES de crear el cliente, porque el cliente borra de la dirección los datos del enlace al procesarlos
const enlace = typeof window !== 'undefined' ? window.location.hash + window.location.search : ''
export const recoveryAlCargar = /type=recovery/.test(enlace)               // se llegó desde el correo de "restablecer contraseña"
export const errorEnlace = /error_code=(\w+)/.exec(enlace)?.[1] || (/[#&?]error=/.test(enlace) ? 'error' : '')

export const supabase = url && key ? createClient(url, key) : null
export const demoMode = !supabase
