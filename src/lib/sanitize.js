export function filenameSanitize(name) {
  if (typeof name !== 'string') return '';
  const parts = name.split('/');
  let base = parts[parts.length - 1];
  base = base.replace(/[^A-Za-z0-9._-]/g, '');
  if (!base) base = 'file';
  return base;
}