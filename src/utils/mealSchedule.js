const DAY_NAMES = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

export function activeMealPlan(plans, date, dayIndex) {
  return (plans || []).filter((plan) => {
    const prefs = plan.input_preferences || {};
    const start = plan.planned_date;
    if (!start || start > date || !Array.isArray(prefs.sessions) || !prefs.sessions.length) return false;
    if (prefs.period === "week") return Array.isArray(prefs.activeDays) && prefs.activeDays.includes(DAY_NAMES[dayIndex]);
    return start === date;
  }).sort((a, b) => String(b.planned_date).localeCompare(String(a.planned_date)) || String(b.created_at || "").localeCompare(String(a.created_at || "")))[0] || null;
}

export function mealChecklistKey(childId, date, planId = "default") {
  return `nutriva_meal_done_${childId}_${date}_${planId}`;
}
