export function localDateISO(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${month}-${day}`;
}

export function getAgeInMonths(birthDate, atDate = new Date()) {
  const birth = String(birthDate || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  const at = typeof atDate === "string" ? String(atDate).match(/^(\d{4})-(\d{2})-(\d{2})/) : localDateISO(atDate)?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!birth || !at) return null;
  const [by, bm, bd] = birth.slice(1).map(Number);
  const [ay, am, ad] = at.slice(1).map(Number);
  const months = (ay - by) * 12 + am - bm - (ad < bd ? 1 : 0);
  return months >= 0 ? months : null;
}

export function formatAge(months) {
  if (months < 24) return `${months} bulan`;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return rest ? `${years} tahun ${rest} bulan` : `${years} tahun`;
}

export function formatMonthYear(isoDate) {
  if (!isoDate) return "-";
  return new Date(isoDate).toLocaleDateString("id-ID", { month: "long", year: "numeric" });
}

export function todayISO() {
  return localDateISO();
}
