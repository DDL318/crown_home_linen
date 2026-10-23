import type { Settings } from "@/lib/types";

const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const longNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// Colombo has no daylight saving, so this is the whole time zone story.
function colomboParts(now: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Colombo",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)?.value || "";
  return { day: dayNames.indexOf(get("weekday")), minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}

function toMinutes(value: string, fallback: number) {
  const match = /^(\d{1,2})(?::(\d{2}))?$/.exec(value.trim());
  if (!match) return fallback;
  return Number(match[1]) * 60 + Number(match[2] || 0);
}

function clock(minutes: number) {
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  const suffix = hour < 12 ? "am" : "pm";
  const twelve = hour % 12 || 12;
  return minute ? `${twelve}:${String(minute).padStart(2, "0")} ${suffix}` : `${twelve} ${suffix}`;
}

export function parseOpenDays(value: string) {
  const days = value
    .split(/[\s,]+/)
    .map((item) => dayNames.findIndex((name) => name.toLowerCase() === item.slice(0, 3).toLowerCase()))
    .filter((index) => index >= 0);
  return new Set(days.length ? days : [1, 2, 3, 4, 5, 6]);
}

// Whether a person is at the shop now, and when one next will be. The
// assistant tells customers this when it hands a chat over.
export function shopStatus(now: Date, settings: Pick<Settings, "openDays" | "openFrom" | "openTo">) {
  const { day, minutes } = colomboParts(now);
  const days = parseOpenDays(settings.openDays);
  const from = toMinutes(settings.openFrom, 9 * 60);
  const to = toMinutes(settings.openTo, 17 * 60);
  if (days.has(day) && minutes >= from && minutes < to) {
    return { open: true, summary: `Open now, until ${clock(to)} today.` };
  }
  for (let ahead = 0; ahead <= 7; ahead += 1) {
    const next = (day + ahead) % 7;
    if (!days.has(next)) continue;
    if (ahead === 0 && minutes >= from) continue;
    const when = ahead === 0 ? "today" : ahead === 1 ? "tomorrow" : `on ${longNames[next]}`;
    return { open: false, summary: `Closed now. A person will reply ${when} from ${clock(from)}.` };
  }
  return { open: false, summary: "Closed now. A person will reply when the shop opens." };
}

export function colomboTime(now: Date) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Colombo",
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(now);
}
