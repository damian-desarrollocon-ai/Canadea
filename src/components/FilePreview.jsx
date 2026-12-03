import { useEffect, useState } from 'react'

// Vista previa de un archivo que se acaba de elegir (antes de enviarlo)
export default function FilePreview({ file }) {
  const [url, setUrl] = useState(null)
  useEffect(() => {
    if (!file || !file.type?.startsWith('image/')) { setUrl(null); return }
    const u = URL.createObjectURL(file)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [file])
  return (
    <span className="fprev">
      {url ? <img src={url} alt={`Vista previa de ${file.name}`} /> : <span className="thumb pdf">PDF</span>}
      <span className="help">✓ {file.name}</span>
    </span>
  )
}
