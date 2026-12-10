export const MAX_NAME_LENGTH = 40;

/** Trim and collapse internal whitespace. */
export function cleanName(name: string): string {
  return name.replace(/\s+/g, ' ').trim();
}

/** Key used for case-insensitive uniqueness: "  rahul  K " and "Rahul k" collide. */
export function nameKey(name: string): string {
  return cleanName(name).toLocaleLowerCase('en-IN');
}

export function validateName(name: string): string | null {
  const n = cleanName(name);
  if (!n) return 'Please type a name.';
  if (n.length > MAX_NAME_LENGTH) return `Please use a shorter name (max ${MAX_NAME_LENGTH} letters).`;
  return null;
}

export function initials(name: string): string {
  const parts = cleanName(name).split(' ').filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
