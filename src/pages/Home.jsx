import { useLayoutEffect } from 'react'
import { Link } from 'react-router-dom'
import { agency, stages } from '../brand'

// Fotos: guarda tus imágenes en public/images/ con estos nombres. Si no existen, se ve un arte de respaldo.
const img = name => ({ '--img': `url(/images/${name})` })

const faqs = [
  ['¿Tiene costo registrarme?', 'La información de costos te la da la agencia directamente y por escrito. No pagues a nadie por canales que no te indique la agencia.'],
  ['¿Cómo sé en qué paso va mi proceso?', 'Con tu folio y tu fecha de nacimiento consultas tu avance cuando quieras, y te avisamos por correo en cada cambio.'],
  ['¿Qué documentos necesito?', 'Pasaporte, CV e INE. Si ya cuentas con un permiso, súbelo también. En algunos casos te pediremos documentos adicionales.'],
  ['¿Qué pasa si rechazan un documento?', 'Verás el motivo escrito por nuestro equipo y podrás subirlo de nuevo.'],
  ['¿Quién paga la capacitación?', 'Cuando aplica, la empresa que te selecciona la paga. Te mostramos fecha, lugar y detalles en tu seguimiento.'],
]

const steps = [
  ['Regístrate', 'Sube tu pasaporte, CV e INE, y tu permiso si ya lo tienes.'],
  ['Validamos tu documentación', 'Revisamos tus documentos para confirmar que cumplan con los requisitos establecidos. Si es necesario, te indicaremos qué corregir.'],
  ['Selección de vacantes', 'Con base en tu experiencia, habilidades y trayectoria, buscamos oportunidades laborales que se ajusten a tu perfil.'],
  ['Recibe tu propuesta laboral', 'La empresa interesada te enviará por correo electrónico su propuesta y condiciones laborales para que puedas evaluar y elegir tu mejor opción.'],
  ['Cita en Relaciones Exteriores', 'Te indicamos la fecha, el lugar y los documentos que debes llevar a tu cita en Relaciones Exteriores.'],
  ['Coordinación de viaje', 'Gestionamos la programación de tu vuelo conforme a las indicaciones y fechas establecidas para tu incorporación laboral.'],
]

// Revela los elementos con data-reveal al entrar en pantalla (sin JS o con movimiento reducido, todo se ve normal)
function useReveal() {
  useLayoutEffect(() => {
    const els = document.querySelectorAll('[data-reveal]')
    if (!('IntersectionObserver' in window)) { els.forEach(e => e.classList.add('in')); return }
    document.documentElement.classList.add('js-reveal')
    const io = new IntersectionObserver(entries => entries.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) }
    }), { threshold: 0.12, rootMargin: '0px 0px -40px 0px' })
    els.forEach(e => io.observe(e))
    return () => { io.disconnect(); document.documentElement.classList.remove('js-reveal') }
  }, [])
}

export default function Home() {
  useReveal()
  return (
    <>
      <section className="h-hero">
        <div className="site-inner h-hero-grid">
          <div>
            <h1>Tu camino hacia una oportunidad laboral en Canadá comienza aquí.</h1>
            <p className="h-lead">Te acompañamos durante cada etapa del proceso de vinculación laboral, desde tu registro y revisión documental hasta la identificación de oportunidades de empleo. Consulta el avance de tu proceso en cualquier momento.</p>
            <div className="h-cta">
              <Link className="btn" to="/registro">Iniciar mi registro</Link>
              <Link className="btn line" to="/consulta">Consultar mi folio</Link>
            </div>
          </div>
          <div className="h-visual">
            <div className="ph" style={img('hero.jpg')} role="img" aria-label="Trabajadores en un campo agrícola" />
            <div className="h-track" aria-label="Ejemplo de seguimiento de folio">
              <div className="h-track-head"><span>Folio</span><b>CDA-2026-000087</b></div>
              <ol>{stages.map((s, i) => <li key={s.key} className={i < 3 ? 'done' : i === 3 ? 'now' : ''} style={{ '--i': i }}>{s.label}</li>)}</ol>
              <p className="h-track-foot">Ejemplo ilustrativo</p>
            </div>
          </div>
        </div>
      </section>

      <section className="h-strip">
        <div className="site-inner h-strip-grid" data-reveal>
          <p><b>Seguimiento por folio</b>Consulta tu avance cuando quieras</p>
          <p><b>Documentos protegidos</b>Acceso restringido al equipo autorizado</p>
          <p><b>Avisos por correo</b>En cada cambio de etapa</p>
        </div>
      </section>

      <section className="h-section">
        <div className="site-inner h-intro" data-reveal>
          <h2>Conectamos talento mexicano con oportunidades en Canadá</h2>
          <div>
            <p>Las empresas agrícolas canadienses requieren personal comprometido y capacitado.</p>
            <p>Facilitamos el vínculo entre empleadores y trabajadores mediante un proceso organizado y transparente.</p>
          </div>
        </div>
      </section>

      <section className="h-section h-alt">
        <div className="site-inner">
          <article id="empleadores" className="h-row" data-reveal>
            <div className="ph" style={img('empleadores.jpg')} role="img" aria-label="Empresa agrícola en Canadá" />
            <div>
              <h3>Soluciones para empleadores</h3>
              <p>Identificamos y presentamos candidatos conforme a las necesidades de cada empresa, facilitando la coordinación y el seguimiento del proceso de selección.</p>
              <a className="h-more" href="/#contacto">Contactar al equipo Canadea</a>
            </div>
          </article>
          <article id="candidatos" className="h-row flip" data-reveal>
            <div className="ph" style={img('candidatos.jpg')} role="img" aria-label="Trabajador agrícola" />
            <div>
              <h3>Tu próxima oportunidad comienza aquí</h3>
              <p>Registra tus datos, integra tu documentación y da seguimiento a tu proceso para acceder a oportunidades de empleo agrícola en Canadá.</p>
              <Link className="h-more" to="/registro">Iniciar mi registro</Link>
            </div>
          </article>
          <article id="conoce" className="h-row" data-reveal>
            <div className="ph" style={img('conoce.jpg')} role="img" aria-label="Campo agrícola al amanecer" />
            <div>
              <h3>Conoce CANADEA</h3>
              <p>Información clara, procesos transparentes y acompañamiento en cada etapa de tu vinculación laboral.</p>
              <a className="h-more" href="#proceso">Conoce nuestro proceso</a>
            </div>
          </article>
        </div>
      </section>

      <section className="h-band" style={img('campo.jpg')}>
        <div className="site-inner">
          <h2>Un proceso claro, de tu registro a tu llegada a Canadá</h2>
          <Link className="btn gold" to="/registro">Empezar mi registro</Link>
        </div>
      </section>

      <section className="h-section">
        <div className="site-inner">
          <h2>Por qué elegirnos</h2>
          <div className="h-three" data-reveal>
            <div><h3>Transparencia</h3><p>Tu folio muestra en qué etapa estás, qué documentos están aprobados y por qué se rechazó alguno.</p></div>
            <div><h3>Respaldo</h3><p>Agencia de reclutamiento con permiso: <b>{agency.permiso || 'por confirmar'}</b>.</p></div>
            <div><h3>Acompañamiento</h3><p>Capacitación, selección y vuelo se coordinan y se te informan por escrito.</p></div>
          </div>
        </div>
      </section>

      <section id="proceso" className="h-section h-alt">
        <div className="site-inner">
          <h2>Así es el proceso</h2>
          <ol className="h-steps">
            {steps.map(([t, d], i) => <li key={t} data-reveal style={{ '--d': `${i * 110}ms` }}><span>{i + 1}</span><h3>{t}</h3><p>{d}</p></li>)}
          </ol>
          <div className="h-steps-cta"><Link className="btn" to="/registro">Iniciar mi registro</Link></div>
        </div>
      </section>

      <section className="h-section">
        <div className="site-inner">
          <h2>Programas</h2>
          <div className="h-prog-list" data-reveal>
            <div className="h-prog"><h3>Trabajo temporal</h3><p>Contratos por temporada en cultivos y empaque.</p></div>
            <div className="h-prog"><h3>Con permanencia</h3><p>Puestos con posibilidad de continuidad para perfiles agrícolas.</p></div>
          </div>
        </div>
      </section>

      <section id="faq" className="h-section h-alt">
        <div className="site-inner h-faq" data-reveal>
          <h2>Preguntas frecuentes</h2>
          {faqs.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
        </div>
      </section>

      <section id="contacto" className="h-cta-band">
        <div className="site-inner" data-reveal>
          <div>
            <h2>Empieza tu registro hoy</h2>
            <p>Tarda unos minutos. Solo necesitas tus documentos a la mano.</p>
            {agency.correoOficial && <p>¿Dudas? Escríbenos a <a className="h-mail" href={`mailto:${agency.correoOficial}`}>{agency.correoOficial}</a></p>}
          </div>
          <Link className="btn gold" to="/registro">Iniciar mi registro</Link>
        </div>
      </section>
    </>
  )
}
