const defaults = { meal: false, weight: false, tips: false };

export function readNotificationPrefs(userId) {
  if (!userId) return { ...defaults };
  try {
    const value = JSON.parse(localStorage.getItem(`nutriva_notification_prefs_${userId}`) || "null");
    return { meal: Boolean(value?.meal), weight: Boolean(value?.weight), tips: Boolean(value?.tips) };
  } catch {
    return { ...defaults };
  }
}

export function writeNotificationPrefs(userId, prefs) {
  if (!userId) throw new Error("Akun belum tersedia.");
  localStorage.setItem(`nutriva_notification_prefs_${userId}`, JSON.stringify(prefs));
  return prefs;
}
