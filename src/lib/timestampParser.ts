const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000; // +05:30 fixed (India has no DST)

export interface ParsedTimestampResult {
  valid: boolean;
  /** Epoch ms representing the IST wall-clock time as UTC fields (so getUTCHours() == IST hour!) */
  istWallMs: number;
  /** ISO-like string in IST: YYYY-MM-DD HH:MM:SS */
  istDate: string; // YYYY-MM-DD
  istHour: number; // 0..23
  hasExplicitUtc: boolean;
  hasExplicitIst: boolean;
  rawHour: number;
}

const ISO_RE =
  /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})[T ](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?(?:\.\d+)?\s*(Z|UTC|GMT|IST|[+-]\d{2}:?\d{2})?$/i;
const DMY_RE =
  /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})[T ](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?(?:\.\d+)?\s*(Z|UTC|GMT|IST|[+-]\d{2}:?\d{2})?$/i;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export function formatIstDateFromWallMs(istWallMs: number): string {
  const d = new Date(istWallMs);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

export function formatIstDateTimeFromWallMs(istWallMs: number): string {
  const d = new Date(istWallMs);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(
    d.getUTCDate()
  )} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(
    d.getUTCSeconds()
  )}`;
}

export function parseDateOnlyWallMs(dateStr: string): number {
  const s = (dateStr || "").trim();
  const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) {
    return Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]), 0, 0, 0);
  }
  const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmy) {
    return Date.UTC(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]), 0, 0, 0);
  }
  return NaN;
}

export function parseTimestampToIst(
  raw: string,
  treatNaiveAsUtc: boolean
): ParsedTimestampResult {
  const s = (raw || "").trim();
  if (!s) {
    return {
      valid: false,
      istWallMs: NaN,
      istDate: "",
      istHour: 0,
      hasExplicitUtc: false,
      hasExplicitIst: false,
      rawHour: 0,
    };
  }

  let year = 0;
  let month = 0;
  let day = 0;
  let hour = 0;
  let minute = 0;
  let second = 0;
  let tzToken = "";

  const mIso = s.match(ISO_RE);
  if (mIso) {
    year = Number(mIso[1]);
    month = Number(mIso[2]);
    day = Number(mIso[3]);
    hour = Number(mIso[4]);
    minute = Number(mIso[5]);
    second = Number(mIso[6] || "0");
    tzToken = (mIso[7] || "").toUpperCase();
  } else {
    const mDmy = s.match(DMY_RE);
    if (mDmy) {
      day = Number(mDmy[1]);
      month = Number(mDmy[2]);
      year = Number(mDmy[3]);
      hour = Number(mDmy[4]);
      minute = Number(mDmy[5]);
      second = Number(mDmy[6] || "0");
      tzToken = (mDmy[7] || "").toUpperCase();
    } else {
      const parsed = Date.parse(s);
      if (!Number.isFinite(parsed)) {
        return {
          valid: false,
          istWallMs: NaN,
          istDate: "",
          istHour: 0,
          hasExplicitUtc: false,
          hasExplicitIst: false,
          rawHour: 0,
        };
      }
      const d = new Date(parsed);
      const hasExplicitUtc = /Z$|UTC$|GMT$|[+-]00:?00$/i.test(s);
      const hasExplicitOffset = /[+-]\d{2}:?\d{2}$/i.test(s);
      const hasExplicitIst = /IST$|\+05:?30$/i.test(s);
      const istWallMs =
        hasExplicitUtc || hasExplicitOffset || (treatNaiveAsUtc && !hasExplicitIst)
          ? parsed + IST_OFFSET_MS
          : Date.UTC(
              d.getFullYear(),
              d.getMonth(),
              d.getDate(),
              d.getHours(),
              d.getMinutes(),
              d.getSeconds()
            );
      const istDateObj = new Date(istWallMs);
      return {
        valid: true,
        istWallMs,
        istDate: formatIstDateFromWallMs(istWallMs),
        istHour: istDateObj.getUTCHours(),
        hasExplicitUtc,
        hasExplicitIst,
        rawHour: d.getUTCHours(),
      };
    }
  }

  const baseWallMs = Date.UTC(year, month - 1, day, hour, minute, second);
  if (!Number.isFinite(baseWallMs)) {
    return {
      valid: false,
      istWallMs: NaN,
      istDate: "",
      istHour: 0,
      hasExplicitUtc: false,
      hasExplicitIst: false,
      rawHour: 0,
    };
  }

  let hasExplicitUtc = false;
  let hasExplicitIst = false;
  let istWallMs = baseWallMs;

  if (tzToken === "Z" || tzToken === "UTC" || tzToken === "GMT" || tzToken === "+00:00" || tzToken === "+0000" || tzToken === "-00:00") {
    hasExplicitUtc = true;
    istWallMs = baseWallMs + IST_OFFSET_MS;
  } else if (tzToken === "IST" || tzToken === "+05:30" || tzToken === "+0530") {
    hasExplicitIst = true;
    istWallMs = baseWallMs;
  } else if (/^[+-]\d{2}:?\d{2}$/.test(tzToken)) {
    const sign = tzToken.startsWith("-") ? -1 : 1;
    const clean = tzToken.slice(1).replace(":", "");
    const oh = Number(clean.slice(0, 2));
    const om = Number(clean.slice(2, 4));
    const offsetMs = sign * (oh * 60 + om) * 60 * 1000;
    const utcEpoch = baseWallMs - offsetMs;
    istWallMs = utcEpoch + IST_OFFSET_MS;
    if (offsetMs === 0) hasExplicitUtc = true;
  } else if (treatNaiveAsUtc) {
    istWallMs = baseWallMs + IST_OFFSET_MS;
  } else {
    istWallMs = baseWallMs;
  }

  const istDateObj = new Date(istWallMs);
  return {
    valid: true,
    istWallMs,
    istDate: formatIstDateFromWallMs(istWallMs),
    istHour: istDateObj.getUTCHours(),
    hasExplicitUtc,
    hasExplicitIst,
    rawHour: hour,
  };
}

/**
 * Inspects a raw timestamp string strictly for an explicit timezone token.
 */
export function detectExplicitTimezoneToken(raw: string): "UTC" | "IST" | null {
  const s = (raw || "").trim();
  if (!s) return null;
  if (/(Z|UTC|GMT|[+-]00:?00)\s*$/i.test(s)) return "UTC";
  if (/(IST|\+05:?30)\s*$/i.test(s)) return "IST";
  return null;
}
