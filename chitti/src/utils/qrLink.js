export function qrLink(origin, ticket) {
  return origin + '/auth/login#link=' + ticket
}

export function readTicket(value, origin) {
  if (typeof value !== 'string') return null
  for (const prefix of [qrLink(origin,''),'chati:link:v1:']) {
    if (!value.startsWith(prefix)) continue
    const token = value.slice(prefix.length)
    if (/^[A-Za-z0-9_-]{43}$/.test(token)) return token
  }
  return null
}
