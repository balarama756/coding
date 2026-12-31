export const prefix = 'CHATI-FILE-1:'
export const partSize = 4 * 1024 * 1024
export const limit = type => type === 'Document' ? 64 : 16
export const safeGif = value => typeof value === 'string' && /^https:\/\/(?:[a-z0-9-]+\.)*giphy\.com\//i.test(value)

export function unpack(content) {
  if (!content?.startsWith(prefix)) return null
  try {
    const data = JSON.parse(content.slice(prefix.length))
    if (typeof data.caption !== 'string' || typeof data.name !== 'string') return null
    if (data.gif) return safeGif(data.gif) ? data : null
    return typeof data.mime === 'string' && typeof data.key === 'string' && typeof data.iv === 'string' ? data : null
  } catch { return null }
}

const encode = bytes => btoa(String.fromCharCode(...bytes))
const decode = s => Uint8Array.from(atob(s), c => c.charCodeAt(0))
const importKey = bytes => crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['encrypt','decrypt'])

export async function sealFile(file,type) {
  if (!file?.size || file.size > limit(type)*1024*1024) throw Error('Choose a nonempty file up to '+limit(type)+' MB.')
  const mime = file.type.split(';')[0].toLowerCase()
  if (type === 'Media' && !/^(image|video)\//.test(mime)) throw Error('Choose a photo or video.')
  const raw = crypto.getRandomValues(new Uint8Array(32))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const bytes = await crypto.subtle.encrypt({name:'AES-GCM',iv},await importKey(raw),await file.arrayBuffer())
  const meta = {mime, name:file.name || 'Voice recording', size:file.size, key:encode(raw), iv:encode(iv)}
  return {bytes,meta}
}

export async function openFile(bytes,meta) {
  const data = await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(meta.iv)},await importKey(decode(meta.key)),bytes)
  const inline = /^(image\/(png|jpeg|gif|webp|avif|heic|heif)|video\/(mp4|webm|quicktime|ogg)|audio\/(mpeg|mp4|wav|webm|ogg))$/.test(meta.mime)
  return new Blob([data],{type:inline ? meta.mime : 'application/octet-stream'})
}
