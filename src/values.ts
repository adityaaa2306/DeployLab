export function flatten(
  input: unknown,
  prefix = '',
  out: Record<string, unknown> = Object.create(null),
) {
  if (input && typeof input === 'object' && !Array.isArray(input) && Object.keys(input).length) {
    for (const [key, value] of Object.entries(input)) {
      if (!/^[a-zA-Z0-9_./-]+$/.test(key) || key === '__proto__')
        throw Error('Unsupported key in value mapping')
      flatten(value, prefix ? prefix + '.' + key : key, out)
    }
  } else if (prefix) out[prefix] = input
  return out
}
