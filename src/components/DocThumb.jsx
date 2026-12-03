import { esPdf } from '../lib/docs'

// Miniatura de un documento: imagen o, si es PDF, una etiqueta. Al tocarla se abre completo.
export default function DocThumb({ path, url, alt, onClick }) {
  if (esPdf(path)) return <button type="button" className="thumb pdf" onClick={onClick} aria-label={`Abrir ${alt}`}>PDF</button>
  return (
    <button type="button" className="thumb" onClick={onClick} aria-label={`Abrir ${alt}`}>
      {url ? <img src={url} alt={alt} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : '…'}
    </button>
  )
}
