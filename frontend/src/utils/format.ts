export function formatDateTime(
  value: string | Date,
  timeZone = 'Asia/Kolkata'
): string {
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return String(value);
  return new Intl.DateTimeFormat('en-IN', {
    timeZone,
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  }).format(d);
}

export function formatTimeOnly(
  value: string | Date,
  timeZone = 'Asia/Kolkata'
): string {
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return String(value);
  return new Intl.DateTimeFormat('en-IN', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  }).format(d);
}

export function formatCategoryLabel(category: string): string {
  const map: Record<string, string> = {
    HOSPITAL_CLINIC: 'Hospital / Clinic',
    DIAGNOSTIC_LAB: 'Diagnostic Lab',
    BANK: 'Bank Branch',
    GOVERNMENT_OFFICE: 'Government Office',
    SALON: 'Salon & Grooming',
    VEHICLE_SERVICE: 'Vehicle Service'
  };
  return map[category] ?? category;
}
