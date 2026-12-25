const SHEET_ID = "1b_40U_bCUs-MXz0K5XuLuEmD-HjYhh9TivMTEkerMdk";
const SHEET_NAME = "גיליון1";
const BLOCKED_SHEET = "חסימות";
const EXPENSES_SHEET = "הוצאות";
const GUESTS_SHEET = "אורחים";
const TEMPLATES_SHEET = "תבניות";
const FROM_EMAIL = "shirathatziporim@gmail.com";
const FROM_NAME = "צימר שירת הציפורים";
// כתובות שמותר לשלוח אליהן מייל בדיקה של שידור. מייל שהצימר שולח לעצמו מוצג באפליקציית
// ג'ימייל בטלפון בלי התמונה המוטמעת, ולכן ברירת המחדל היא התיבה של יעקב (בקשת יעקב 21.12.2026).
const TEST_EMAIL = "4103353@gmail.com";
const TEST_EMAILS = [TEST_EMAIL, FROM_EMAIL];
const HOST_PHONE = "050-4103353";
// קישור ישיר לטופס הביקורת של הצימר באתר הישוב (metzad.net).
// ⚠ הפרמטר הוא **מזהה הרשומה** בטבלת "צימרים" ולא שם הצימר — יציב גם אם השם משתנה.
//   האתר מקבל גם שם, אבל שם עובר קידוד ומתקלקל כשהקישור עובר בוואטסאפ.
const METZAD_REVIEW_URL = "https://metzad.net/?review=recu7R502ndpO8cas";
const PDF_URL = "https://raw.githubusercontent.com/shirat-hatziporim/shirat-hatziporim/main/%D7%97%D7%95%D7%91%D7%A8%D7%AA%20%D7%9E%D7%99%D7%93%D7%A2%20%D7%A6%D7%99%D7%9E%D7%A8%20%D7%A9%D7%99%D7%A8%D7%AA%20%D7%94%D7%A6%D7%99%D7%A4%D7%95%D7%A8%D7%99%D7%9D.pdf";

// פענוח בטוח של פרמטר URL.
// ⚠ Apps Script כבר מפענח את e.parameter, ולכן decodeURIComponent נוסף הוא no-op
//   לטקסט רגיל — אבל **זורק URIError** על כל מחרוזת שמכילה '%' בודד (למשל הערה
//   "10% הנחה"). השגיאה נבלעה ב-catch של doGet והשמירה נכשלה בשקט.
//   safeDecode שומר על ההתנהגות הקיימת ונופל חזרה לערך הגולמי במקום להתפוצץ.
function safeDecode(v) {
  if (v === undefined || v === null) return "";
  var s = String(v);
  try { return decodeURIComponent(s); } catch (err) { return s; }
}

// ════════ 🔐 אבטחה (6.10.2026) ════════════════════════════════════════════════
// ה-web app פרוס כ-ANYONE_ANONYMOUS וה-SCRIPT_URL גלוי ב-booking.html, ולכן כל action
// שאינו ברשימה הציבורית דורש מפתח ניהול (פרמטר key). המפתח נשמר ב-Script Properties
// בשם ADMIN_KEY — ⚠ לעולם לא בקוד (עותק המראה של הקובץ ציבורי!).
// PropertiesService לא דורש scope חדש ⇒ לא משבית את ה-web app.
// מצב מעבר: כל עוד ADMIN_KEY לא הוגדר — הכל פתוח כמו קודם (health.html מתריע באדום).
const PUBLIC_ACTIONS = {
  addBooking: 1, getTemplates: 1,
  previewInquiry: 1, previewConfirm: 1, previewReview: 1, previewBroadcast: 1,
  checkVoucher: 1,  // מחזיר פרטי שובר בלי שום פרט אישי; מוגבל בקצב
  // קישור הסרה מרשימת התפוצה (21.12.2026) — דורש חתימה תקפה לכתובת/טלפון; לא מחזיר שום מידע אחר
  unsubscribe: 1, resubscribe: 1
};
// שם callback של JSONP — מזהה JS בלבד. אחרת callback=alert(1)// מזריק קוד לתשובה.
const CALLBACK_RE = /^[A-Za-z_$][\w$.]{0,63}$/;

function adminKeyConfigured() {
  return !!PropertiesService.getScriptProperties().getProperty("ADMIN_KEY");
}

function isAdmin(key) {
  const real = PropertiesService.getScriptProperties().getProperty("ADMIN_KEY");
  if (!real) return true;                       // מצב מעבר — טרם הוגדר מפתח
  if (typeof key !== "string" || key.length !== real.length) return false;
  let diff = 0;                                 // השוואה בזמן קבוע
  for (let i = 0; i < real.length; i++) diff |= real.charCodeAt(i) ^ key.charCodeAt(i);
  return diff === 0;
}

// מונה גלובלי ב-CacheService (Apps Script לא חושף IP). לא אטומי — מספיק לבלימת הצפה.
function rateLimit(bucket, max, windowSec) {
  const c = CacheService.getScriptCache();
  const k = "rl_" + bucket + "_" + Math.floor(Date.now() / 1000 / windowSec);
  const n = Number(c.get(k) || 0) + 1;
  c.put(k, String(n), windowSec + 5);
  if (n > max) throw new Error("rate limited");
}

// מונע פירוש ערך טקסט כנוסחה בגיליון (=IMAGE(...) היה מדליף את הגיליון החוצה).
function cellSafe(v) {
  return (typeof v === "string" && /^[=+\-@\t\r]/.test(v)) ? "'" + v : v;
}

// הזמנה מהטופס הציבורי — רק שדות מותרים; סטטוס/תשלום/דגלים נקבעים כאן ולא ע"י הלקוח.
const PUBLIC_BOOKING_FIELDS = ["name","phone","email","checkin","checkout","guests",
  "extraGuests","children","babies","babyCrib","notes","total","nights","guestExtra","voucherCode"];
const NUMERIC_BOOKING_FIELDS = { guests: 1, extraGuests: 1, children: 1, babies: 1, total: 1, nights: 1 };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function sanitizePublicBooking(b) {
  if (!b || typeof b !== "object") throw new Error("bad booking");
  const out = {};
  PUBLIC_BOOKING_FIELDS.forEach(function(f) {
    if (b[f] === undefined || b[f] === null) return;
    out[f] = NUMERIC_BOOKING_FIELDS[f] ? (Number(b[f]) || 0) : String(b[f]).slice(0, 500);
  });
  if (!DATE_RE.test(out.checkin || "") || !DATE_RE.test(out.checkout || "") || out.checkout <= out.checkin)
    throw new Error("bad dates");
  if (!String(out.name || "").trim()) throw new Error("missing name");
  const id = Number(b.id);
  out.id = (id > 0 && id < 1e14) ? id : Date.now();
  out.status = "pending";
  out.source = "online";
  out.paid = 0;
  out.discount = 0;
  return out;
}

// (24.12.2026) תאריכים תפוסים אינם נחשפים לציבור כלל: getAvailability אינו ב-PUBLIC_ACTIONS.
// בקשה מהטופס על תאריך תפוס נקלטת כ-pending עם CONFLICT_MARK, ויעקב עונה לאורח בעצמו.
const CONFLICT_MARK = "⚠ תאריך תפוס";
function isUnansweredConflict(b) {
  return b.status === "pending" && String(b.notes || "").indexOf(CONFLICT_MARK) === 0;
}
// זמינות לניהול ול-ICS — תאריכים בלבד.
function getAvailability() {
  const booked = getBookings()
    .filter(function(b) { return b.status !== "cancelled" && !isUnansweredConflict(b) && b.checkin && b.checkout; })
    .map(function(b) { return { checkin: String(b.checkin), checkout: String(b.checkout) }; });
  const blocked = getBlocked().map(function(x) { return x.date; });
  return { booked: booked, blocked: blocked };
}

// גרסה ציבורית של getTemplates — רק המחירון (הטופס צריך אותו). תבניות ומטא נשארים לניהול.
function getPublicTemplates() {
  const t = getTemplates();
  return t.shirat_prices !== undefined ? { shirat_prices: t.shirat_prices } : {};
}

// ════════ ייצוא ICS (4.11.2026) ═══════════════════════════════════════════════
// קישור ICS לקריאה ע"י מערכות חיצוניות (למשל "חיבור יומן חיצוני" באתר מיצד).
// תאריכים בלבד — "תפוס", בלי שם/טלפון/סכום. אותו כלל זמינות כמו getAvailability:
// כל הזמנה שאינה cancelled (כולל pending) + תאריכים חסומים.
// ההגנה: ICS_TOKEN ב-Script Properties (⚠ לא בקוד — עותק המראה ציבורי). בלי טוקן מוגדר ⇒ סגור.
// יצירת הטוקן: להריץ פעם אחת setupIcsToken() בעורך Apps Script ולקרוא את הקישור ביומן הריצה.
function icsTokenOk(t) {
  const real = PropertiesService.getScriptProperties().getProperty("ICS_TOKEN");
  if (!real || typeof t !== "string" || t.length !== real.length) return false;
  let diff = 0;
  for (let i = 0; i < real.length; i++) diff |= real.charCodeAt(i) ^ t.charCodeAt(i);
  return diff === 0;
}

function icsCompact(ds) { return String(ds).replace(/-/g, ""); }

function icsNextDay(ds) {
  const m = String(ds).match(/^(\d{4})-(\d{2})-(\d{2})/);
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + 1));
  return d.getUTCFullYear() + String(d.getUTCMonth() + 1).padStart(2, "0") + String(d.getUTCDate()).padStart(2, "0");
}

function buildIcs() {
  const av = getAvailability();
  const stamp = Utilities.formatDate(new Date(), "UTC", "yyyyMMdd'T'HHmmss'Z'");
  const L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Shirat HaTziporim//Booking//HE",
    "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:שירת הציפורים - תפוס"];
  function ev(uid, start, end) {
    L.push("BEGIN:VEVENT", "UID:" + uid + "@shirat-hatziporim", "DTSTAMP:" + stamp,
      "DTSTART;VALUE=DATE:" + start, "DTEND;VALUE=DATE:" + end,
      "SUMMARY:תפוס", "TRANSP:OPAQUE", "END:VEVENT");
  }
  av.booked.forEach(function(b, i) {
    if (!DATE_RE.test(b.checkin) || !DATE_RE.test(b.checkout) || b.checkout <= b.checkin) return;
    ev("b" + i + "-" + icsCompact(b.checkin), icsCompact(b.checkin), icsCompact(b.checkout));
  });
  av.blocked.forEach(function(d) {
    if (!DATE_RE.test(String(d))) return;
    ev("x-" + icsCompact(d), icsCompact(d), icsNextDay(d));
  });
  L.push("END:VCALENDAR");
  return L.join("\r\n") + "\r\n";
}

function serveIcs(p) {
  try {
    rateLimit("ics", 120, 3600);
    if (!icsTokenOk(p.token)) return ContentService.createTextOutput("unauthorized").setMimeType(ContentService.MimeType.TEXT);
    return ContentService.createTextOutput(buildIcs()).setMimeType(ContentService.MimeType.ICAL);
  } catch (err) {
    Logger.log("ics: " + err);
    return ContentService.createTextOutput("error").setMimeType(ContentService.MimeType.TEXT);
  }
}

// הרצה חד-פעמית ידנית בעורך: יוצר ICS_TOKEN אקראי (אם אין) ורושם ביומן את הקישור המלא.
function setupIcsToken() {
  const props = PropertiesService.getScriptProperties();
  let t = props.getProperty("ICS_TOKEN");
  if (!t) {
    t = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, "");
    props.setProperty("ICS_TOKEN", t);
  }
  Logger.log("ICS URL: " + ScriptApp.getService().getUrl() + "?action=ics&token=" + t);
}

function doGet(e) {
  const p = (e && e.parameter) || {};
  const action = p.action;
  if (action === "ics") return serveIcs(p);
  const callback = CALLBACK_RE.test(p.callback || "") ? p.callback : "";
  const admin = isAdmin(p.key);
  let result;
  try {
    if (!admin && !PUBLIC_ACTIONS[action]) {
      result = { error: "unauthorized" };
    } else if (action === "getAvailability") {
      result = getAvailability();
    } else if (action === "authStatus") {
      result = { ok: true, configured: adminKeyConfigured() };
    } else if (action === "get") result = getBookings();
    else if (action === "save") {
      const bookings = JSON.parse(safeDecode(e.parameter.bookings));
      if (!Array.isArray(bookings)) throw new Error("save: הנתונים אינם מערך");
      saveAll(bookings); result = { ok: true, saved: bookings.length };
    } else if (action === "getBlocked") result = getBlocked();
    else if (action === "saveBlocked") {
      const blocked = JSON.parse(safeDecode(e.parameter.blocked));
      saveBlocked(blocked); result = "ok";
    } else if (action === "getExpenses") result = getExpenses();
    else if (action === "saveExpenses") {
      const expenses = JSON.parse(safeDecode(e.parameter.expenses));
      saveExpenses(expenses); result = "ok";
    } else if (action === "getManualGuests") result = getManualGuests();
    else if (action === "saveManualGuests") {
      const guests = JSON.parse(safeDecode(e.parameter.guests));
      saveManualGuests(guests); result = "ok";
    } else if (action === "getTemplates") result = admin ? getTemplates() : getPublicTemplates();
    else if (action === "addBooking") {
      rateLimit("addBooking", 15, 3600);
      const raw = JSON.parse(safeDecode(e.parameter.booking));
      // גם מהניהול עובר חיטוי, אבל מנהל רשאי לקבוע סטטוס
      const booking = sanitizePublicBooking(raw);
      if (admin && adminKeyConfigured() && raw.status) booking.status = String(raw.status);
      result = addPublicBooking(booking);
    } else if (action === "saveTemplate") {
      const key = safeDecode(e.parameter.key);
      const value = safeDecode(e.parameter.value);
      saveTemplate(key, value); result = "ok";
    } else if (action === "sendConfirm") {
      const b = JSON.parse(safeDecode(e.parameter.booking));
      sendConfirmEmail(b); result = "ok";
    } else if (action === "sendInquiry") {
      const email = safeDecode(e.parameter.email);
      sendInquiryEmail(email); result = "ok";
    } else if (action === "previewInquiry") {
      result = previewInquiry();
    } else if (action === "previewConfirm") {
      result = previewConfirm();
    } else if (action === "previewReview") {
      result = previewReview();
    } else if (action === "previewTaken") {
      result = previewTaken();
    } else if (action === "sendTaken") {
      const b = JSON.parse(safeDecode(e.parameter.booking));
      sendTakenEmail(b); result = "ok";
    } else if (action === "sendReminder") {
      const b = JSON.parse(safeDecode(e.parameter.booking));
      sendReminderEmail(b); result = "ok";
    } else if (action === "sendReview") {
      const b = JSON.parse(safeDecode(e.parameter.booking));
      sendReviewEmail(b); result = "ok";
    } else if (action === "saveLeads") {
      const leads = JSON.parse(safeDecode(e.parameter.leads));
      saveLeads(leads); result = "ok";
    } else if (action === "getLeads") {
      result = getLeads();
    } else if (action === "saveTrash") {
      const trash = JSON.parse(safeDecode(e.parameter.trash));
      saveTrash(trash); result = "ok";
    } else if (action === "getTrash") {
      result = getTrash();
    } else if (action === "checkVoucher") {
      if (!(admin && adminKeyConfigured())) rateLimit("checkVoucher", 120, 3600);
      result = checkVoucher(JSON.parse(safeDecode(e.parameter.data)), admin && adminKeyConfigured());
    } else if (action === "getVouchers") {
      result = getVouchers();
    } else if (action === "saveVoucher") {
      result = saveVoucher(JSON.parse(safeDecode(e.parameter.voucher)));
    } else if (action === "deleteVoucher") {
      result = deleteVoucher(safeDecode(e.parameter.code));
    } else if (action === "setVoucherCancelled") {
      result = setVoucherCancelled(safeDecode(e.parameter.code), e.parameter.cancelled === "true");
    } else if (action === "notifyOwner") {
      rateLimit("notifyOwner", 15, 3600);
      const data = JSON.parse(safeDecode(e.parameter.data));
      notifyOwner(data); result = "ok";
    } else if (action === "upsertBooking") {
      const b = JSON.parse(safeDecode(e.parameter.booking));
      result = upsertBooking(b);
    } else if (action === "deleteBooking") {
      result = deleteBookingById(safeDecode(e.parameter.id));
    } else if (action === "chunk") {
      const cache = CacheService.getScriptCache();
      const idx = String(e.parameter.index);
      cache.put("chunk_" + idx, safeDecode(e.parameter.data), CHUNK_TTL);
      cache.put("chunk_total", String(e.parameter.total), CHUNK_TTL);
      result = { ok: true, index: Number(idx) };
    } else if (action === "commitChunks") {
      result = commitChunks(Number(e.parameter.total || 0));
    } else if (action === "getOptOuts") {
      result = getOptOuts();
    } else if (action === "saveOptOuts") {
      saveOptOuts(JSON.parse(safeDecode(e.parameter.optouts)));
      result = "ok";
    } else if (action === "setOptOut") {
      // שינוי של רשומה אחת בשרת (21.12.2026). ⚠ לא saveOptOuts מהמסך: רשימה ישנה בדפדפן
      //   הייתה דורסת את מי שהסיר את עצמו בקישור מאז שהמסך נטען.
      result = setOptOut(safeDecode(e.parameter.email), safeDecode(e.parameter.phone),
        String(e.parameter.on) === "1", safeDecode(e.parameter.note));
    } else if (action === "unsubLinks") {
      // קישורי הסרה אישיים להודעות WhatsApp (מנהל בלבד — החתימה נוצרת רק בשרת)
      const list = JSON.parse(safeDecode(e.parameter.list) || "[]");
      if (!Array.isArray(list)) throw new Error("unsubLinks: הנתונים אינם מערך");
      result = { ok: true, links: list.slice(0, 80).map(function(x) { return unsubLink(x && x.e, x && x.p); }) };
    } else if (action === "unsubscribe") {
      rateLimit("unsub", 120, 3600);
      result = unsubscribeByToken(p.u, p.t);
    } else if (action === "resubscribe") {
      rateLimit("unsub", 120, 3600);
      result = resubscribeByToken(p.u, p.t);
    } else if (action === "getBroadcastHistory") {
      result = getBroadcastHistory();
    } else if (action === "broadcastStatus") {
      result = broadcastStatus(safeDecode(e.parameter.campaign));
    } else if (action === "previewBroadcast") {
      // HTML של מייל התפוצה בלי לשלוח ובלי Drive — לבדיקת רגרסיה ב-health.html
      result = { html: buildBroadcastHtml("שנה טובה מצימר שירת הציפורים!\nשורה שנייה <b>לא מודגשת</b>", "image/jpeg", "בדיקה.jpg", "", unsubLink("preview@example.com", "")) };
    } else result = "ok";
  } catch(err) {
    Logger.log((action || "?") + ": " + err);
    // פרטי שגיאה רק למנהל — לציבור הודעה כללית (לא לחשוף מבנה פנימי)
    result = (admin && adminKeyConfigured()) || !PUBLIC_ACTIONS[action] ? { error: err.toString() } : { error: "server error" };
  }

  const json = JSON.stringify(result);
  if (callback) return ContentService.createTextOutput(callback+"("+json+");").setMimeType(ContentService.MimeType.JAVASCRIPT);
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

// ════════ מייל עם קובץ לכל המתעניינים (11.9.2026) ════════════════════════════
// ⚠ למה POST ולא JSONP: JSONP היא בקשת GET, וכתובת URL מוגבלת ל-~8KB — קובץ לא נכנס בה.
//   הקובץ וההוראות עוברים ב-doPost. הלקוח שולח fetch עם גוף מחרוזת (text/plain) — "בקשה פשוטה"
//   שלא מפעילה preflight של CORS. ⚠ אסור להוסיף Content-Type: application/json בצד הלקוח.
// ⚠ אין כאן שימוש בשירות הדואר MailApp בכוונה: הוא דורש scope חדש (script.send_mail), וכל scope
//   חדש משבית את ה-web app כולו עד אישור ידני בעורך. GmailApp / DriveApp / CacheService / LockService
//   כבר מאושרים בפרויקט.
// ⭐ אידמפוטנטי לפי קמפיין: רשימת מי שכבר קיבל נשמרת ב-CacheService (6 שעות), ולכן ניסיון חוזר
//   של אותה מנה לא שולח פעמיים — גם אם התשובה הקודמת לא הגיעה ללקוח.
const BROADCAST_FOLDER = "קבצים למתעניינים - שירת הציפורים";
const BROADCAST_TTL = 21600;                 // 6 שעות — המקסימום של CacheService
const BROADCAST_MAX_BYTES = 10 * 1024 * 1024;
const BROADCAST_MAX_BATCH = 20;
const BOOKING_PAGE_URL = "https://shirat-hatziporim.github.io/shirat-hatziporim/booking.html";
const SITE_URL = "https://shirathatziporim.com/";
// ⭐ יומן שידורים קבוע (12.9.2026) — מי קיבל איזה קובץ. הזיכרון של CacheService חי 6 שעות בלבד,
//   ולכן שליחה מלשונית האורחים יום אחרי שליחה למתעניינים הייתה שולחת שוב למי שחופף.
//   היומן יושב בגיליון ולכן שורד גם בין מכשירים וגם בין ימים. המפתח הוא הקובץ (שם|גודל),
//   ולא הנושא/הטקסט — אותה מודעה שנשלחת משתי לשוניות עם ניסוח שונה נחשבת אותו שידור.
const BROADCAST_LOG_SHEET = "שידורים";
// היסטוריית שליחות — שורה אחת לכל שידור (לא לכל נמען), מתעדכנת תוך כדי המנות.
const BROADCAST_HISTORY_SHEET = "היסטוריית שידורים";
const BROADCAST_HISTORY_COLS = ["מזהה", "תאריך", "קובץ", "נושא", "מקור", "נשלחו", "דולגו", "נכשלו"];
// ⭐ רשימת "ללא דיוור" (12.9.2026) — מיילים שביקשו לא לקבל דיוור קבוצתי.
// מוחזקת לפי כתובת מייל ולכן חלה גם על אורחים וגם על מתעניינים, ונאכפת בשרת ולא רק במסך.
const OPTOUT_SHEET = "ללא דיוור";

function doPost(e) {
  let result;
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (!isAdmin(body.key)) result = { error: "unauthorized" };
    else if (body.action === "broadcastUpload") result = broadcastUpload(body);
    else if (body.action === "broadcastSend") result = broadcastSend(body);
    else if (body.action === "sendVoucherEmail") result = sendVoucherEmail(body);
    else result = { error: "פעולה לא מוכרת: " + body.action };
  } catch (err) { result = { error: err.toString() }; }
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}

// מפת המיילים שכבר קיבלו את הקובץ הזה (מפתח → true)
function getOptOuts() {
  const rows = getOrCreateSheet(OPTOUT_SHEET).getDataRange().getValues();
  if (rows.length <= 1) return [];
  return rows.slice(1).filter(hasValue).map(function(r) {
    return { email: String(r[0] || "").trim().toLowerCase(), date: String(r[1] || ""), note: String(r[2] || ""),
             phone: normPhone(r[3]) };
  }).filter(function(x) { return x.email || x.phone; });
}

// עמודות: מייל, תאריך, הערה, טלפון. הטלפון נוסף 21.12.2026 (הסרה מהודעות WhatsApp) — בסוף,
// כדי ששורות ישנות לא יזוזו. רשומה מזוהה לפי מייל, ואם אין מייל — לפי טלפון.
function saveOptOuts(list) {
  const seen = {};
  const rows = [];
  (list || []).forEach(function(o) {
    const em = String(o && o.email || "").trim().toLowerCase();
    const ph = normPhone(o && o.phone);
    const k = em || (ph ? "p:" + ph : "");
    if (!k || seen[k]) return;
    seen[k] = true;
    rows.push([em, o.date || "", o.note || "", ph]);
  });
  const sheet = getOrCreateSheet(OPTOUT_SHEET);
  // טקסט ולא מספר — אחרת Sheets מוחק את ה-0 שבתחילת הטלפון
  sheet.getRange(1, 4, Math.max(rows.length + 1, 2), 1).setNumberFormat("@");
  writeSheet(sheet, ["מייל", "תאריך", "הערה", "טלפון"], rows);
}

function optOutMap() {
  const map = {};
  getOptOuts().forEach(function(o) { if (o.email) map[o.email] = true; });
  return map;
}

// ════════ ⭐ קישור הסרה אוטומטי (21.12.2026) ═════════════════════════════════
// בכל מייל שידור ובכל הודעת WhatsApp קבוצתית יש קישור אישי לדף unsubscribe.html (GitHub Pages).
// הדף קורא ל-action=unsubscribe ב-fetch בלי עוגיות — כמו booking.html, כדי שנמען עם כמה חשבונות
// גוגל לא ייפול על הפניית /u/1/. הקישור מכיל את המייל/הטלפון + חתימת HMAC, ולכן אי אפשר להסיר
// כתובת של מישהו אחר. הסוד ב-Script Properties (UNSUB_SECRET, נוצר לבד בפעם הראשונה) — ⚠ לא בקוד.
// Utilities ו-PropertiesService לא דורשים הרשאה חדשה.
// ⚠ GmailApp לא מאפשר כותרת List-Unsubscribe — לכן הקישור בגוף המייל.
const UNSUB_PAGE_URL = "https://shirat-hatziporim.github.io/shirat-hatziporim/unsubscribe.html";
const UNSUB_NOTE = "הסרה עצמית מקישור";

function normEmail(v) {
  const s = String(v || "").trim().toLowerCase();
  return /^[^\s@|]+@[^\s@|]+\.[^\s@|]+$/.test(s) && s.length <= 120 ? s : "";
}

// טלפון ישראלי לצורה אחידה 05XXXXXXXX. Sheets מחזיר לפעמים מספר בלי ה-0, ו-+972 מועתק מוואטסאפ.
function normPhone(v) {
  let d = String(v === null || v === undefined ? "" : v).replace(/\D/g, "");
  if (/^972/.test(d)) d = "0" + d.slice(3);
  if (d.length === 9 && d.charAt(0) !== "0") d = "0" + d;
  return d.length >= 9 && d.length <= 11 ? d : "";
}

function unsubSecret() {
  const props = PropertiesService.getScriptProperties();
  let sec = props.getProperty("UNSUB_SECRET");
  if (!sec) {
    props.setProperty("UNSUB_SECRET", (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ""));
    sec = props.getProperty("UNSUB_SECRET");
  }
  return sec;
}

function unsubSig(id) {
  const raw = Utilities.computeHmacSha256Signature("unsub:" + id, unsubSecret(), Utilities.Charset.UTF_8);
  return Utilities.base64EncodeWebSafe(raw).replace(/=+$/, "").slice(0, 22);
}

// קישור אישי. id = "מייל|טלפון" (אחד מהם יכול להיות ריק). ריק אם אין אף אחד תקין.
function unsubLink(email, phone) {
  const em = normEmail(email), ph = normPhone(phone);
  if (!em && !ph) return "";
  const id = em + "|" + ph;
  const u = Utilities.base64EncodeWebSafe(Utilities.newBlob(id).getBytes()).replace(/=+$/, "");
  return UNSUB_PAGE_URL + "?u=" + u + "&t=" + unsubSig(id);
}

function sameText(a, b) {          // השוואה בזמן קבוע
  a = String(a || ""); b = String(b || "");
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// מחזיר {email, phone} אם החתימה תקפה, אחרת null
function unsubParse(u, t) {
  u = String(u || ""); t = String(t || "");
  if (!/^[A-Za-z0-9_-]{4,300}$/.test(u) || !/^[A-Za-z0-9_-]{22}$/.test(t)) return null;
  let pad = u;
  while (pad.length % 4) pad += "=";
  let id;
  try { id = Utilities.newBlob(Utilities.base64DecodeWebSafe(pad)).getDataAsString("UTF-8"); } catch (err) { return null; }
  const parts = id.split("|");
  if (parts.length !== 2) return null;
  const em = normEmail(parts[0]), ph = normPhone(parts[1]);
  if (em !== parts[0] || ph !== parts[1] || (!em && !ph)) return null;
  if (!sameText(unsubSig(id), t)) return null;
  return { email: em, phone: ph };
}

function optOutMatches(o, em, ph) {
  return (em && o.email === em) || (ph && o.phone === ph);
}

// הוספה/הסרה של רשומה אחת, תחת נעילה. מחזיר את הרשימה המעודכנת.
// on=true ⇒ ללא דיוור. on=false ⇒ חזרה לדיוור (כל רשומה שתואמת את המייל או את הטלפון).
function setOptOut(email, phone, on, note) {
  const em = normEmail(email), ph = normPhone(phone);
  if (!em && !ph) throw new Error("setOptOut: אין מייל או טלפון תקינים");
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error("busy: השרת עסוק, נסו שוב");
  try {
    let list = getOptOuts();
    if (on) {
      const hit = list.filter(function(o) { return optOutMatches(o, em, ph); })[0];
      if (hit) {                                   // משלימים את החסר (טלפון למייל קיים וכו')
        if (!hit.email && em) hit.email = em;
        if (!hit.phone && ph) hit.phone = ph;
      } else {
        list.push({ email: em, phone: ph, date: Utilities.formatDate(new Date(), "Asia/Jerusalem", "dd.MM.yyyy"),
                    note: String(note || "").slice(0, 120) });
      }
    } else {
      list = list.filter(function(o) { return !optOutMatches(o, em, ph); });
    }
    saveOptOuts(list);
    return getOptOuts();
  } finally {
    lock.releaseLock();
  }
}

function unsubscribeByToken(u, t) {
  const who = unsubParse(u, t);
  if (!who) return { error: "invalid" };
  setOptOut(who.email, who.phone, true, UNSUB_NOTE);
  return { ok: true };
}

// "הוסרתי בטעות" — מחזיר לרשימה רק רשומה שנוצרה מהקישור. סימון ידני של יעקב לא נמחק מבחוץ.
function resubscribeByToken(u, t) {
  const who = unsubParse(u, t);
  if (!who) return { error: "invalid" };
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error("busy");
  try {
    const list = getOptOuts();
    const keep = list.filter(function(o) { return !(optOutMatches(o, who.email, who.phone) && o.note === UNSUB_NOTE); });
    const removed = list.length - keep.length;
    if (removed) saveOptOuts(keep);
    return { ok: true, removed: removed };
  } finally {
    lock.releaseLock();
  }
}

function broadcastLogGet(fileKey) {
  if (!fileKey) return {};
  const rows = getOrCreateSheet(BROADCAST_LOG_SHEET).getDataRange().getValues();
  const map = {};
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][1]) === fileKey) map[String(rows[i][0]).trim().toLowerCase()] = true;
  }
  return map;
}

// ⚠ כתיבה בטווח מפורש (setValues) ולא appendRow בלולאה — ראו אירוע 18.8.2026.
function broadcastLogAppend(entries) {
  if (!entries.length) return;
  const sheet = getOrCreateSheet(BROADCAST_LOG_SHEET);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, 3).setValues([["מייל", "קובץ", "תאריך"]]);
    SpreadsheetApp.flush();
  }
  sheet.getRange(sheet.getLastRow() + 1, 1, entries.length, 3).setValues(entries);
  SpreadsheetApp.flush();
}

// שורה אחת לכל שידור. הקריאה מגיעה פעם לכל מנה (5 נמענים), ולכן upsert שמצטבר ולא שורה חדשה.
function broadcastHistoryUpsert(campaign, info) {
  const sheet = getOrCreateSheet(BROADCAST_HISTORY_SHEET);
  const rows = sheet.getDataRange().getValues();
  if (rows.length === 0 || String(rows[0][0]) !== BROADCAST_HISTORY_COLS[0]) {
    sheet.getRange(1, 1, 1, BROADCAST_HISTORY_COLS.length).setValues([BROADCAST_HISTORY_COLS]);
    SpreadsheetApp.flush();
  }
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === campaign) {
      sheet.getRange(i + 1, 6, 1, 3).setValues([[
        Number(rows[i][5] || 0) + info.sent,
        Number(rows[i][6] || 0) + info.skipped,
        Number(rows[i][7] || 0) + info.failed
      ]]);
      SpreadsheetApp.flush();
      return;
    }
  }
  sheet.getRange(sheet.getLastRow() + 1, 1, 1, BROADCAST_HISTORY_COLS.length).setValues([[
    campaign, info.date, info.file, info.subject, info.source, info.sent, info.skipped, info.failed
  ]]);
  SpreadsheetApp.flush();
}

// היסטוריית השליחות, החדשות קודם. ⚠ בלי עמודת המזהה — היא פנימית ולא מעניינת בתצוגה.
function getBroadcastHistory() {
  const rows = getOrCreateSheet(BROADCAST_HISTORY_SHEET).getDataRange().getValues();
  if (rows.length <= 1) return [];
  return rows.slice(1).filter(function(r) { return r[0]; }).map(function(r) {
    return {
      date: String(r[1] || ""), file: String(r[2] || ""), subject: String(r[3] || ""),
      source: String(r[4] || ""), sent: Number(r[5] || 0), skipped: Number(r[6] || 0), failed: Number(r[7] || 0)
    };
  }).reverse().slice(0, 60);
}

function broadcastKey(campaign) {
  const c = String(campaign || "");
  if (!/^bc[0-9]{10,16}$/.test(c)) throw new Error("מזהה קמפיין לא תקין");
  return "bc_" + c;
}

// מצב קמפיין — לבדיקה מהלקוח כשתשובת POST לא נקראה. מחזיר מספר בלבד, לא את רשימת המיילים.
function broadcastStatus(campaign) {
  try {
    const raw = CacheService.getScriptCache().get(broadcastKey(campaign));
    const st = raw ? JSON.parse(raw) : null;
    return { ok: true, exists: !!st, sentCount: st ? st.sent.length : 0 };
  } catch (err) {
    return { error: err.toString() };
  }
}

function broadcastUpload(body) {
  const key = broadcastKey(body.campaign);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return { error: "busy: השרת עסוק, נסו שוב" };
  try {
    const cache = CacheService.getScriptCache();
    const existing = cache.get(key);
    if (existing) {
      const prev = JSON.parse(existing);
      return { ok: true, campaign: body.campaign, fileId: prev.fileId, size: prev.size, reused: true };
    }
    // ⭐ מייל בלי קובץ (21.12.2026) — קמפיין בלי קובץ ב-Drive. אותו מנגנון שליחה, דילוג וקישור הסרה,
    //   במקום טיוטת ג'ימייל ב-BCC (שבה אין קישור הסרה אישי).
    if (body.textOnly === true) {
      const stT = { fileId: "", name: "", mimeType: "", size: 0, sent: [] };
      cache.put(key, JSON.stringify(stT), BROADCAST_TTL);
      return { ok: true, campaign: body.campaign, fileId: "", size: 0, textOnly: true };
    }
    if (!body.data) return { error: "לא התקבל קובץ" };
    const bytes = Utilities.base64Decode(String(body.data));
    if (bytes.length > BROADCAST_MAX_BYTES) return { error: "הקובץ גדול מדי (מקסימום 10MB)" };
    const name = String(body.name || "קובץ").slice(0, 120);
    const mimeType = String(body.mimeType || "application/octet-stream");
    const folders = DriveApp.getFoldersByName(BROADCAST_FOLDER);
    const folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(BROADCAST_FOLDER);
    const file = folder.createFile(Utilities.newBlob(bytes, mimeType, name));
    const st = { fileId: file.getId(), name: name, mimeType: mimeType, size: bytes.length, sent: [] };
    cache.put(key, JSON.stringify(st), BROADCAST_TTL);
    return { ok: true, campaign: body.campaign, fileId: st.fileId, size: st.size };
  } finally {
    lock.releaseLock();
  }
}

function broadcastSend(body) {
  const key = broadcastKey(body.campaign);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return { error: "busy: השרת עסוק, נסו שוב" };
  try {
    const cache = CacheService.getScriptCache();
    const raw = cache.get(key);
    if (!raw) return { error: "expired: הקובץ כבר לא שמור בשרת — יש לשלוח מחדש" };
    const st = JSON.parse(raw);
    // מייל בדיקה: נמען אחד, לא נרשם ברשימת "כבר קיבל" — כדי שאפשר יהיה לבדוק שוב ושוב,
    // ושהבדיקה לא תגרום לדילוג על הכתובת הזו בשליחה האמיתית.
    const isTest = body.test === true;
    const subject = String(body.subject || "").trim().slice(0, 150) || FROM_NAME;
    const message = String(body.message || "").slice(0, 5000);
    const emails = (Array.isArray(body.emails) ? body.emails : []).slice(0, isTest ? 1 : BROADCAST_MAX_BATCH)
      .map(function(x) { return String(x || "").trim().toLowerCase(); })
      // 🔐 מייל בדיקה — רק לכתובות שב-TEST_EMAILS, לעולם לא לכתובת שרירותית
      .map(function(x) { return isTest ? (TEST_EMAILS.indexOf(x) !== -1 ? x : TEST_EMAIL) : x; });
    // שמות מקבילים ל-emails (אופציונלי) — להחלפת {שם} בכל מייל בנפרד. רשימת המתעניינים
    // לא שולחת שמות, ואז {שם} פשוט לא מוחלף — התנהגות זהה לקודם.
    const names = Array.isArray(body.names) ? body.names : [];
    // מזהה הקובץ ליומן השידורים (שם|גודל). בלי מזהה — אין דילוג ואין רישום (תאימות לאחור).
    const fileKey = String(body.fileKey || "").slice(0, 200);
    const already = (!isTest && fileKey) ? broadcastLogGet(fileKey) : {};
    // מייל בדיקה נשלח תמיד — הוא הולך אל יעקב עצמו, לא אל הנמענים
    const optedOut = isTest ? {} : optOutMap();
    const logEntries = [];
    const stamp = Utilities.formatDate(new Date(), "Asia/Jerusalem", "dd.MM.yyyy HH:mm");
    const blob = st.fileId ? DriveApp.getFileById(st.fileId).getBlob().setName(st.name) : null;
    const isImage = /^image\//.test(st.mimeType);
    // תמונה מקישור ציבורי ולא מוטמעת (cid) — באפליקציית ג'ימייל באנדרואיד התמונה המוטמעת הופיעה
    // שבורה (21.12.2026). אם השיתוף נכשל — חוזרים לתמונה מוטמעת כמו קודם.
    const imgUrl = isImage ? broadcastImageUrl(st.fileId) : "";
    const res = { ok: true, sent: [], skipped: [], optedOut: [], failed: [], quotaExceeded: false };
    for (let i = 0; i < emails.length; i++) {
      const to = emails[i];
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) { res.failed.push({ email: to, error: "כתובת לא תקינה" }); continue; }
      if (optedOut[to]) { res.skipped.push(to); res.optedOut.push(to); continue; }
      if (!isTest && (st.sent.indexOf(to) !== -1 || already[to])) { res.skipped.push(to); continue; }
      try {
        const name = String(names[i] || "").trim();
        const msg = personalize(message, name);
        const unsub = unsubLink(to, "");
        const html = buildBroadcastHtml(msg, st.mimeType, st.name, imgUrl, unsub);
        const plain = BROADCAST_REASON + "\n\n" + (msg.trim() ? msg.trim() + "\n\n" : "") + FROM_NAME + " | " + HOST_PHONE + "\n" + BOOKING_PAGE_URL + "\n" + SITE_URL
          + (unsub ? "\n\nלהסרה מרשימת התפוצה: " + unsub : "");
        const opts = { htmlBody: html, name: FROM_NAME, replyTo: FROM_EMAIL };
        if (!isImage && blob) opts.attachments = [blob];
        else if (isImage && !imgUrl) opts.inlineImages = { broadcastimg: blob };
        GmailApp.sendEmail(to, personalize(subject, name), plain, opts);
        res.sent.push(to);
        if (!isTest) {
          st.sent.push(to);
          cache.put(key, JSON.stringify(st), BROADCAST_TTL);   // שמירה אחרי כל מייל — התקדמות חלקית לא הולכת לאיבוד
          already[to] = true;
          if (fileKey) logEntries.push([to, fileKey, stamp]);
        }
      } catch (err) {
        const m = err.toString();
        if (/too many times|Service invoked|quota|limit exceeded/i.test(m)) {
          res.quotaExceeded = true;
          res.failed.push({ email: to, error: "מגבלת שליחה יומית" });
          break;
        }
        res.failed.push({ email: to, error: m });
      }
    }
    // הרישום ליומן ובהיסטוריה בסוף — כתיבה אחת לגיליון במקום אחת לכל מייל
    try {
      if (!isTest && fileKey) broadcastLogAppend(logEntries);
      if (!isTest && (res.sent.length || res.skipped.length || res.failed.length)) {
        broadcastHistoryUpsert(String(body.campaign), {
          date: stamp,
          file: st.name || "(ללא קובץ)",
          subject: subject,
          source: String(body.source || "").slice(0, 30),
          sent: res.sent.length,
          skipped: res.skipped.length,
          failed: res.failed.length
        });
      }
    } catch (err) { res.logError = err.toString(); }
    res.total = st.sent.length;
    return res;
  } finally {
    lock.releaseLock();
  }
}

// {שם} → שם הנמען. בלי שם — מסירים את הפלייסהולדר ומנקים רווח/פסיק מיותר שנשאר
// ("שלום {שם}," ⇒ "שלום,"), כדי שלא יישלח מייל עם סוגריים מסולסלים.
function personalize(text, name) {
  const t = String(text || "");
  if (!/\{שם\}/.test(t)) return t;
  const n = String(name || "").trim();
  if (n) return t.replace(/\{שם\}/g, n);
  return t.replace(/ *\{שם\}/g, "").replace(/^([^\S\n]*)([,،] *)/gm, "$1");
}

function escHtml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

// גוף מייל התפוצה. תמונה מוטמעת בראש המייל (cid:broadcastimg) — המודעה עצמה היא הכותרת.
// קובץ שאינו תמונה (PDF) מצורף, ובראש המייל מופיע הלוגו הטקסטואלי הרגיל.
// למה הנמען מקבל את המייל (24.12.2026) — כדי שלא יסמנו כספאם. מופיע לפני תוכן ההודעה.
const BROADCAST_REASON = "קיבלתם מייל זה כי בעבר התעניינתם או נפשתם בצימר שירת הציפורים.";

function buildBroadcastHtml(message, mimeType, name, imgUrl, unsubUrl) {
  const isImage = /^image\//.test(String(mimeType || ""));
  const text = String(message || "").trim();
  const paras = text ? escHtml(text).split(/\n{2,}/).map(function(p) {
    return "<p style='font-size:15px;color:#333;margin:0 0 14px;line-height:1.8;font-family:Arial,sans-serif;'>" + p.replace(/\n/g, "<br>") + "</p>";
  }).join("") : "";
  const top = isImage
    ? "<tr><td style='padding:0;line-height:0;'><img src='" + (imgUrl ? escHtml(imgUrl) : "cid:broadcastimg") + "' alt='צימר שירת הציפורים' width='600' style='display:block;width:100%;max-width:600px;height:auto;border:0;'></td></tr>"
    : hdr("&#x1F426; עדכון מצימר שירת הציפורים");
  const attach = (isImage || !name) ? "" : bx("<p style='margin:0;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x1F4CE; מצורף קובץ: <strong>" + escHtml(name || "") + "</strong></p>", "#c8860a");
  const body = "<tr><td style='padding:24px 24px 28px;font-family:Arial,sans-serif;'>"
    + "<p style='margin:0 0 16px;font-size:13px;line-height:1.6;color:#777;font-family:Arial,sans-serif;'>" + BROADCAST_REASON + "</p>"
    + paras + attach
    + "<p style='margin:8px 0 18px;text-align:center;'><a href='" + BOOKING_PAGE_URL + "' style='display:inline-block;background:#2d5a27;color:#fff;text-decoration:none;padding:12px 26px;border-radius:6px;font-size:15px;font-weight:700;font-family:Arial,sans-serif;'>לשליחת בקשת הזמנה</a></p>"
    // קישור לאתר הצימר (בקשת יעקב 21.12.2026) — על מילים, לא כתובת גלויה
    + "<table cellpadding='0' cellspacing='0' align='center' style='margin:0 auto 16px;'><tr><td style='border:1.5px solid #c8a96a;border-radius:10px;background:#faf7f0;'>"
    + "<a href='" + SITE_URL + "' style='display:block;padding:12px 22px;text-decoration:none;text-align:center;font-family:Arial,sans-serif;'>"
    + "<span style='display:block;font-size:15px;font-weight:700;color:#2d5a27;'>&#x1F3E1; לאתר הצימר</span>"
    + "<span style='display:block;font-size:13px;color:#7a6a58;margin-top:3px;'>תמונות, מחירים ופרטים &#x2190;</span>"
    + "</a></td></tr></table>"
    + "<p style='margin:0;font-size:14px;color:#666;text-align:center;font-family:Arial,sans-serif;'>לפרטים והזמנות: <strong>" + HOST_PHONE + "</strong></p>"
    + "</td></tr>";
  // שורת ההסרה — בתחתית המייל, מתחת לפוטר ובאותו רקע (בקשת יעקב 11.9.2026).
  // ⚠ ה-media query של wrap() כופה p{font-size:13px!important} במובייל, ולכן הגודל כאן חייב
  //   !important inline. text-size-adjust מצמצם את ההגדלה האוטומטית של Gmail באנדרואיד.
  const optout = "<table width='100%' cellpadding='0' cellspacing='0' style='background:#f5f2ec;'><tr><td style='padding:0 32px 18px;text-align:center;'>"
    + "<p class='optout' style='margin:0;font-size:11px!important;line-height:1.5!important;color:#aaa;text-align:center;font-family:Arial,sans-serif;-webkit-text-size-adjust:100%;text-size-adjust:100%;'>לא מעוניינים לקבל מאיתנו עדכונים?<br>"
    + "נא לא לסמן את ההודעה כספאם, אפשר פשוט להסיר את עצמכם:<br>"
    // ⭐ קישור הסרה אוטומטי (21.12.2026) — במקום "השיבו למייל". בלי קישור (לא אמור לקרות) — הנוסח הישן.
    + (unsubUrl
        ? "<a href='" + escHtml(unsubUrl) + "' style='color:#8a8a8a;text-decoration:underline;'>להסרה מרשימת התפוצה לחצו כאן</a></p>"
        : "השיבו למייל זה ונסיר אתכם מהרשימה.</p>")
    + "</td></tr></table>";
  return wrap(top + body + ftr() + optout);
}

// קישור ציבורי לתמונת השידור (צפייה בלבד, רק לקובץ הזה). ריק אם השיתוף נכשל.
function broadcastImageUrl(fileId) {
  try {
    const f = DriveApp.getFileById(fileId);
    if (f.getSharingAccess() !== DriveApp.Access.ANYONE_WITH_LINK) {
      f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    }
    return "https://lh3.googleusercontent.com/d/" + fileId + "=w1200";
  } catch (err) {
    return "";
  }
}

// ── שמירה בחלקים (CacheService) ───────────────────────────────────────────────
// TTL של החלקים. הועלה מ-300 ל-600 שניות: רצף של 6 קריאות JSONP איטיות
// (ראו "תקיעות ב-/exec") יכול לחרוג בקלות מחמש דקות ולהפקיע חלק באמצע.
const CHUNK_TTL = 600;

// סדר העמודות בלשונית ההזמנות. היה משוכפל inline ב-saveAll וב-addBooking —
// רוכז לקבוע אחד כדי ש-upsertBooking לא יוכל לסטות מהם.
const BOOKING_HEADERS = ["id","name","phone","email","checkin","checkout","guests","extraGuests","babies","babyCrib","status","notes","paid","total","nights","guestExtra","discount","deposit","depositMethod","rating","receiptIssued","source","balanceMethod","sentConfirm","sentReminder","sentReview","sentAutoReminder","sentAutoReview","voucherCode","voucherValue","voucherOverride","children"];

// כשנוספות עמודות ל-BOOKING_HEADERS — מרחיבים את הגיליון ומעדכנים את שורת הכותרות,
// אחרת getRange חורג מגבולות הגיליון ו-getBookings לא מכיר את השדות החדשים.
function ensureBookingColumns(sheet) {
  const n = BOOKING_HEADERS.length;
  if (sheet.getMaxColumns() < n) sheet.insertColumnsAfter(sheet.getMaxColumns(), n - sheet.getMaxColumns());
  if (sheet.getLastRow() > 0 && String(sheet.getRange(1, n).getValue()) !== BOOKING_HEADERS[n - 1])
    sheet.getRange(1, 1, 1, n).setValues([BOOKING_HEADERS]);
}

// מחבר את החלקים שנשמרו ב-CacheService וכותב לגיליון.
// 🔴 באג שתוקן 26.8.2026 — "הזמנה נשמרה ונעלמה":
//   הגרסה הקודמת עשתה str += (cache.get("chunk_"+i) || "") ואז JSON.parse.
//   אם חלק אחד לא הגיע (timeout של 10 שניות בצד הלקוח, או פקיעת TTL) —
//   ה-JSON יצא קטוע, JSON.parse זרק, השגיאה נבלעה ב-catch של doGet,
//   והלקוח לא בדק את התשובה בכלל ⇒ "מסונכרן ✅" בזמן ששום דבר לא נכתב.
// עכשיו: אימות מפורש שכל החלקים קיימים, ושגיאה מפורשת ללקוח. לעולם לא נכתבת
// לגיליון רשימה חלקית — עדיף להיכשל ברעש מאשר להצליח בשקט.
function commitChunks(expectedTotal) {
  const cache = CacheService.getScriptCache();
  const stored = parseInt(cache.get("chunk_total") || "0", 10);
  const total = expectedTotal || stored;

  if (!total) return { error: "commitChunks: אין חלקים בזיכרון — לא נכתב דבר" };
  if (expectedTotal && stored !== expectedTotal) {
    return { error: "commitChunks: אי-התאמה במספר החלקים (לקוח " + expectedTotal + " / זיכרון " + stored + ") — לא נכתב דבר" };
  }

  const keys = [];
  for (let i = 0; i < total; i++) keys.push("chunk_" + i);
  const map = cache.getAll(keys) || {};

  const missing = [];
  let str = "";
  for (let i = 0; i < total; i++) {
    const part = map["chunk_" + i];
    if (part === undefined || part === null) { missing.push(i); continue; }
    str += part;
  }
  if (missing.length) {
    return { error: "commitChunks: חסרים חלקים " + missing.join(",") + " מתוך " + total + " — לא נכתב דבר" };
  }

  let parsed;
  try { parsed = JSON.parse(str); }
  catch (err) { return { error: "commitChunks: JSON לא תקין (" + str.length + " תווים) — לא נכתב דבר" }; }
  if (!Array.isArray(parsed)) return { error: "commitChunks: הנתונים אינם מערך — לא נכתב דבר" };

  saveAll(parsed);

  // ניקוי החלקים כדי שלא יישארו שאריות מנסיון קודם.
  for (let i = 0; i < total; i++) cache.remove("chunk_" + i);
  cache.remove("chunk_total");

  return { ok: true, saved: parsed.length };
}

// ── כתיבה נקודתית של הזמנה בודדת ─────────────────────────────────────────────
// ⭐ נוסף 26.8.2026. עד אז **כל** עריכה שלחה מחדש את כל הגיליון: ~10KB של JSON
//   שהתפצל ל-6+ קריאות JSONP. אחרי encodeURIComponent (כל " : , { } הופך ל-3
//   תווים, עברית ל-6) ה-URL של חלק בודד הגיע ל-6,000–10,000 תווים — מעל התקרה
//   של Google, שמחזירה 414 והדפדפן מדווח "jsonp error". זו הייתה הסיבה
//   לכישלון השמירה של 26.8.2026.
// upsertBooking שולח **הזמנה אחת** — URL קצר, קריאה אחת, ובלי מסלול chunk בכלל.
function upsertBooking(b) {
  if (!b || b.id === undefined || b.id === null || b.id === "") {
    return { error: "upsertBooking: חסר id — לא נכתב דבר" };
  }
  const lock = LockService.getScriptLock();
  try { lock.waitLock(20000); }
  catch (err) { return { error: "upsertBooking: הגיליון תפוס — נסה שוב" }; }
  try {
    const sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName(SHEET_NAME);
    const headers = BOOKING_HEADERS;
    ensureBookingColumns(sheet);
    const voucherProblem = voucherHardError(b);
    if (voucherProblem) return { error: "שובר: " + voucherProblem };
    const last = sheet.getLastRow();
    if (last === 0) sheet.getRange(1, 1, 1, headers.length).setValues([headers]);

    // איתור השורה לפי id (עמודה A בלבד — קריאה זולה).
    let rowIdx = -1;
    if (last > 1) {
      const ids = sheet.getRange(2, 1, last - 1, 1).getValues();
      for (let i = 0; i < ids.length; i++) {
        if (String(ids[i][0]) === String(b.id)) { rowIdx = i + 2; break; }
      }
    }
    const row = headers.map(function(h) {
      if (h === "phone" && b[h]) return cellSafe(String(b[h]));
      return b[h] !== undefined && b[h] !== null ? cellSafe(b[h]) : "";
    });
    const target = rowIdx > 0 ? rowIdx : Math.max(sheet.getLastRow(), 1) + 1;
    sheet.getRange(target, 1, 1, headers.length).setValues([row]);
    SpreadsheetApp.flush();
    return { ok: true, id: b.id, row: target, created: rowIdx < 0 };
  } catch (err) {
    return { error: "upsertBooking: " + err.toString() };
  } finally {
    lock.releaseLock();
  }
}

// מחיקת הזמנה בודדת לפי id (מוחקת את השורה עצמה, לא מרוקנת אותה).
function deleteBookingById(id) {
  if (id === undefined || id === null || id === "") {
    return { error: "deleteBooking: חסר id" };
  }
  const lock = LockService.getScriptLock();
  try { lock.waitLock(20000); }
  catch (err) { return { error: "deleteBooking: הגיליון תפוס — נסה שוב" }; }
  try {
    const sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName(SHEET_NAME);
    const last = sheet.getLastRow();
    if (last <= 1) return { ok: true, deleted: 0 };
    const ids = sheet.getRange(2, 1, last - 1, 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0]) === String(id)) {
        sheet.deleteRow(i + 2);
        SpreadsheetApp.flush();
        return { ok: true, deleted: 1, id: id };
      }
    }
    return { ok: true, deleted: 0, id: id };
  } catch (err) {
    return { error: "deleteBooking: " + err.toString() };
  } finally {
    lock.releaseLock();
  }
}

function hdr(subtitle) {
  return "<table width='100%' cellpadding='0' cellspacing='0' style='background:#f0ece3;'><tr><td style='padding:28px 32px;text-align:center;'>"
    + "<h1 style='color:#3a3a3a;margin:0;font-size:22px;font-weight:700;font-family:Arial,sans-serif;'>צימר שירת הציפורים</h1>"
    + "<p style='color:#7a7a7a;margin:6px 0 0;font-size:13px;font-family:Arial,sans-serif;'>" + subtitle + "</p>"
    + "</td></tr></table>";
}

function ftr() {
  return "<table width='100%' cellpadding='0' cellspacing='0' style='background:#f5f2ec;border-top:1px solid #e0dbd0;'><tr><td style='padding:18px 32px;text-align:center;'>"
    + "<p style='font-size:13px;color:#888;margin:0;font-family:Arial,sans-serif;'>צימר שירת הציפורים</p>"
    + "<p style='font-size:12px;color:#aaa;margin:4px 0 0;font-family:Arial,sans-serif;'>" + FROM_EMAIL + " | " + HOST_PHONE + "</p>"
    + "</td></tr></table>";
}

function wrap(content) {
  return "<!DOCTYPE html><html dir='rtl' lang='he'><head><meta charset='UTF-8'>"
    + "<meta name='viewport' content='width=device-width,initial-scale=1'>"
    + "<style>@media only screen and (max-width:620px){"
    + "table[class=outer]{width:100%!important;}"
    + "td{padding-left:12px!important;padding-right:12px!important;}"
    + "h1{font-size:18px!important;}"
    + "p{font-size:13px!important;}"
    + "}"
    + "</style>"
    + "</head>"
    + "<body style='margin:0;padding:0;background:#f5f5f5;font-family:Arial,sans-serif;direction:rtl;'>"
    + "<table width='100%' cellpadding='0' cellspacing='0' style='background:#f5f5f5;padding:20px 0;'><tr><td align='center' style='padding:0 8px;'>"
    + "<table class='outer' width='600' cellpadding='0' cellspacing='0' style='max-width:600px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e0dbd0;'>"
    + content
    + "</table></td></tr></table></body></html>";
}

function reviewBtn(url, label, star) {
  return "<p style='margin:0 0 10px;text-align:center;font-family:Arial,sans-serif;'>"
    + "<a href='" + url + "' style='display:inline-block;width:240px;background:#5a9e4f;color:#fff;text-decoration:none;padding:12px 10px;border-radius:6px;font-size:15px;font-weight:700;font-family:Arial,sans-serif;text-align:center;'>"
    + (star ? "&#x2B50; " : "") + label + "</a></p>";
}

function bx(content, color) {
  return "<table width='100%' cellpadding='0' cellspacing='0' style='background:#f9f7f3;border-radius:8px;border-right:4px solid " + color + ";margin-bottom:24px;'><tr><td style='padding:16px 20px;'>" + content + "</td></tr></table>";
}

function rw(label, value) {
  return "<p style='margin:0 0 8px;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&bull; " + label + ": <strong>" + value + "</strong></p>";
}

function fd(ds) {
  if (!ds) return "";
  const d = new Date(ds);
  return d.getDate() + "." + (d.getMonth()+1) + "." + d.getFullYear();
}

// ── טבלת "פרטי ההזמנה" (אישור + תזכורת) ──
// שתי עמודות: תווית | ערך. התאריך העברי יושב בשורה קטנה מתחת לערך, באותה עמודה —
// כך הכל מיושר אחיד (במקום <br> בתוך שורת תבליט, שנראה לא מסודר).
function dRow(label, value, sub, last) {
  const border = last ? "" : "border-bottom:1px solid #ebe5d9;";
  return "<tr>"
    + "<td style='padding:9px 0 9px 12px;" + border + "width:120px;white-space:nowrap;vertical-align:top;font-size:14px;color:#777;font-family:Arial,sans-serif;'>" + label + "</td>"
    + "<td style='padding:9px 0;" + border + "vertical-align:top;font-size:14px;color:#222;font-family:Arial,sans-serif;'><strong>" + value + "</strong>"
    + (sub ? "<div style='margin-top:3px;font-size:12px;color:#8a6a3a;font-weight:400;'>" + sub + "</div>" : "")
    + "</td></tr>";
}
// rows = [[label, value, sub?], ...] — שורה ריקה (null) מדולגת
function detailsTable(rows) {
  rows = rows.filter(function(r) { return r; });
  return "<table width='100%' cellpadding='0' cellspacing='0' dir='rtl' style='border-collapse:collapse;'>"
    + rows.map(function(r, i) { return dRow(r[0], r[1], r[2], i === rows.length - 1); }).join("")
    + "</table>";
}
// שורת תאריך: לועזי + מתחתיו התאריך העברי ("יום ו׳, ה׳ חשוון תשפ״ז")
function dateRow(label, ds) { return [label, fd(ds), hebDateStr(ds)]; }
// "🕯 שבת: פרשת נח" — רק אם השהייה כוללת שבת
function shabbatRow(b) {
  const s = stayShabbatLine(b.checkin, b.checkout);
  return s ? ["&#x1F56F; שבת", s] : null;
}

// ════════ לוח עברי + פרשות שבוע (מנהג ארץ ישראל) — חישוב מקומי, ללא רשת ════════
// אין כאן קריאת רשת בכוונה: הוספת הרשאת רשת הייתה מחייבת אישור מחדש של הסקריפט.
// האלגוריתם אומת מול @hebcal/core על פני עשרות שנים (ראו health.html / יומן הסקיל).
var HEB_EPOCH = -1373427; // R.D. של א׳ תשרי שנה 1
var HEB_MONTHS = ["", "ניסן", "אייר", "סיוון", "תמוז", "אב", "אלול", "תשרי", "חשוון", "כסלו", "טבת", "שבט", "אדר", "אדר ב׳"];
var PARASHOT = ["בראשית","נח","לך לך","וירא","חיי שרה","תולדות","ויצא","וישלח","וישב","מקץ","ויגש","ויחי",
  "שמות","וארא","בא","בשלח","יתרו","משפטים","תרומה","תצוה","כי תשא","ויקהל","פקודי",
  "ויקרא","צו","שמיני","תזריע","מצורע","אחרי מות","קדושים","אמור","בהר","בחוקותי",
  "במדבר","נשא","בהעלותך","שלח","קרח","חוקת","בלק","פינחס","מטות","מסעי",
  "דברים","ואתחנן","עקב","ראה","שופטים","כי תצא","כי תבוא","נצבים","וילך","האזינו","וזאת הברכה"];
function hebLeap(y) { return ((7 * y + 1) % 19) < 7; }
function hebElapsed(y) {
  var m = Math.floor((235 * y - 234) / 19);
  var parts = 12084 + 13753 * m;
  var d = m * 29 + Math.floor(parts / 25920);
  if ((3 * (d + 1)) % 7 < 3) d++;
  return d;
}
var _hebNY = {};
function hebNewYear(y) {
  if (_hebNY[y] !== undefined) return _hebNY[y];
  var a = hebElapsed(y - 1), b = hebElapsed(y), c = hebElapsed(y + 1);
  var delay = (c - b === 356) ? 2 : (b - a === 382) ? 1 : 0;
  return _hebNY[y] = HEB_EPOCH + b + delay;
}
function hebYearDays(y) { return hebNewYear(y + 1) - hebNewYear(y); }
function hebMonthDays(y, m) {
  if (m === 2 || m === 4 || m === 6 || m === 10 || m === 13) return 29;
  if (m === 12) return hebLeap(y) ? 30 : 29;
  if (m === 8) return hebYearDays(y) % 10 === 5 ? 30 : 29;
  if (m === 9) return hebYearDays(y) % 10 === 3 ? 29 : 30;
  return 30;
}
function hebToRd(y, m, d) {
  var rd = hebNewYear(y) + d - 1, i;
  var last = hebLeap(y) ? 13 : 12;
  if (m < 7) {
    for (i = 7; i <= last; i++) rd += hebMonthDays(y, i);
    for (i = 1; i < m; i++) rd += hebMonthDays(y, i);
  } else {
    for (i = 7; i < m; i++) rd += hebMonthDays(y, i);
  }
  return rd;
}
function gregToRd(y, m, d) {
  var py = y - 1;
  return 365 * py + Math.floor(py / 4) - Math.floor(py / 100) + Math.floor(py / 400)
    + Math.floor((367 * m - 362) / 12) + (m <= 2 ? 0 : (((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0) ? -1 : -2)) + d;
}
function rdToGregStr(rd) {
  var d = new Date(Date.UTC(1970, 0, 1) + (rd - 719163) * 86400000);
  return d.getUTCFullYear() + "-" + String(d.getUTCMonth() + 1).padStart(2, "0") + "-" + String(d.getUTCDate()).padStart(2, "0");
}
function dsToRd(ds) {
  var p = String(ds).slice(0, 10).split("-");
  return gregToRd(+p[0], +p[1], +p[2]);
}
function rdToHeb(rd) {
  var y = Math.floor((rd - HEB_EPOCH) / 365.2468) + 1;
  while (hebNewYear(y) > rd) y--;
  while (hebNewYear(y + 1) <= rd) y++;
  var left = rd - hebNewYear(y), last = hebLeap(y) ? 13 : 12;
  var order = [];
  for (var i = 7; i <= last; i++) order.push(i);
  for (i = 1; i <= 6; i++) order.push(i);
  for (var k = 0; k < order.length; k++) {
    var md = hebMonthDays(y, order[k]);
    if (left < md) return { y: y, m: order[k], d: left + 1 };
    left -= md;
  }
  return null;
}
function hebGematria(n) {
  var ones = ["", "א", "ב", "ג", "ד", "ה", "ו", "ז", "ח", "ט"], tens = ["", "י", "כ", "ל", "מ", "נ", "ס", "ע", "פ", "צ"], hund = ["", "ק", "ר", "ש", "ת"];
  n = n % 1000; var s = "";
  while (n >= 400) { s += "ת"; n -= 400; }
  if (n >= 100) { s += hund[Math.floor(n / 100)]; n %= 100; }
  if (n === 15) s += "טו"; else if (n === 16) s += "טז"; else s += tens[Math.floor(n / 10)] + ones[n % 10];
  return s.length === 1 ? s + "׳" : s.slice(0, -1) + "״" + s.slice(-1);
}
function hebMonthName(y, m) { return (m === 12 && hebLeap(y)) ? "אדר א׳" : HEB_MONTHS[m]; }
// "יום ו׳, ה׳ חשוון תשפ״ז"
function hebDateStr(ds) {
  if (!ds) return "";
  try {
    var rd = dsToRd(ds), h = rdToHeb(rd);
    if (!h) return "";
    var dow = ((rd % 7) + 7) % 7; // 0=ראשון
    return "יום " + ["א","ב","ג","ד","ה","ו","ש"][dow] + "׳, " + hebGematria(h.d) + " " + hebMonthName(h.y, h.m) + " " + hebGematria(h.y);
  } catch (e) { return ""; }
}
// חג שבו לא קוראים פרשת שבוע (ארץ ישראל)
function hebNoParashaDay(h) {
  if (h.m === 7) return h.d === 1 || h.d === 2 || h.d === 10 || (h.d >= 15 && h.d <= 22);
  if (h.m === 1) return h.d >= 15 && h.d <= 21;
  if (h.m === 3) return h.d === 6;
  return false;
}
function hebShabbatsIn(fromRd, toRd) { // fromRd < shabbat <= toRd, ללא חגים
  var out = [], rd = fromRd + 1;
  while (((rd % 7) + 7) % 7 !== 6) rd++;
  for (; rd <= toRd; rd += 7) if (!hebNoParashaDay(rdToHeb(rd))) out.push(rd);
  return out;
}
function hebFill(map, shabbats, from, to, combos) {
  var k = (to - from + 1) - shabbats.length;
  if (k < 0 || k > combos.length) return false;
  var join = {};
  for (var i = 0; i < k; i++) join[combos[i]] = true;
  var p = from;
  for (var s = 0; s < shabbats.length; s++) {
    if (join[p]) { map[shabbats[s]] = PARASHOT[p] + "-" + PARASHOT[p + 1]; p += 2; }
    else { map[shabbats[s]] = PARASHOT[p]; p += 1; }
  }
  return p === to + 1;
}
var _hebCycle = {};
// לוח הקריאה ממחרת שמיני עצרת של שנה Y ועד שמיני עצרת של Y+1
function hebCycle(Y) {
  if (_hebCycle[Y]) return _hebCycle[Y];
  // השנה העברית מתחילה בתשרי — ולכן ניסן/סיוון/אב שאחרי שמיני עצרת שייכים לאותה שנה Y
  var map = {}, leap = hebLeap(Y);
  var start = hebToRd(Y, 7, 22), pesach = hebToRd(Y, 1, 15), shavuot = hebToRd(Y, 3, 6);
  var av9 = hebToRd(Y, 5, 9), end = hebToRd(Y + 1, 7, 22);
  // לפני פסח: בדרך כלל צו בשנה פשוטה ומצורע במעוברת — אך לא תמיד (למשל אחרי מות), ולכן גמיש
  var aShab = hebShabbatsIn(start, pesach - 1), aCombos = leap ? [21, 26] : [21];
  var base = leap ? 27 : 24, tries = [base, base + 1, base + 2, base - 1], aEnd = base;
  for (var t = 0; t < tries.length; t++) {
    var k = (tries[t] + 1) - aShab.length;
    if (k >= 0 && k <= aCombos.length) { aEnd = tries[t]; break; }
  }
  hebFill(map, aShab, 0, aEnd, aCombos);
  // מפסח עד שבת חזון (דברים בשבת שלפני ט׳ באב או בו) — קטע אחד, כי במדבר לא תמיד צמודה לשבועות
  hebFill(map, hebShabbatsIn(pesach - 1, av9), aEnd + 1, 43, [41, 26, 28, 31, 38]);
  hebFill(map, hebShabbatsIn(av9, end), 44, 52, [50]);
  return _hebCycle[Y] = map;
}
// פרשת השבת שבתאריך ds (חייב להיות שבת), או "" בחג
function parashaOnShabbat(ds) {
  var rd = dsToRd(ds), h = rdToHeb(rd);
  if (!h) return "";
  var Y = (h.m === 7 && h.d <= 22) ? h.y - 1 : h.y;
  return hebCycle(Y)[rd] || "";
}
// השבתות שבתוך השהייה (כולל יום היציאה) — לשורת "שבת פרשת …" במיילים
function stayShabbatLine(checkin, checkout) {
  if (!checkin || !checkout) return "";
  var a = dsToRd(checkin), b = dsToRd(checkout), out = [];
  for (var rd = a; rd <= b && out.length < 4; rd++) {
    if (((rd % 7) + 7) % 7 !== 6) continue;
    var p = parashaOnShabbat(rdToGregStr(rd));
    out.push(p ? "פרשת " + p : "חג");
  }
  return out.join(" · ");
}


function sendMail(to, subject, htmlBody) {
  GmailApp.sendEmail(to, subject, "", {
    htmlBody: htmlBody,
    name: FROM_NAME,
    replyTo: FROM_EMAIL
  });
}

function sendConfirmEmail(b) {
  if (!b.email) return;
  const templates = getTemplates();
  if (templates.confirm && templates.confirm.trim()) {
    const text = templates.confirm
      .replace(/{שם}/g, b.name||"")
      .replace(/{כניסה}/g, fd(b.checkin))
      .replace(/{יציאה}/g, fd(b.checkout))
      .replace(/{כניסה_עברי}/g, hebDateStr(b.checkin))
      .replace(/{יציאה_עברי}/g, hebDateStr(b.checkout))
      .replace(/{פרשה}/g, stayShabbatLine(b.checkin, b.checkout))
      .replace(/{לילות}/g, b.nights||"")
      .replace(/{סכום}/g, Number(b.total||0).toLocaleString())
      .replace(/{סוג}/g, b.roomLabel||"");
    GmailApp.sendEmail(b.email, "אישור הזמנה - שירת הציפורים", text, {
      name: FROM_NAME, replyTo: FROM_EMAIL
    });
    return;
  }
  sendMail(b.email, "אישור הזמנה - שירת הציפורים", buildConfirmHtml(b));
}

// בונה את ה-HTML המלא של מייל האישור (מסלול מעוצב, ללא תבנית מותאמת)
function buildConfirmHtml(b) {
  return wrap(hdr("&#x2705; אישור הזמנה") + buildConfirmBody(b) + ftr());
}

// מחזיר את ה-HTML של מייל האישור בלי לשלוח — לבדיקת רגרסיה ב-health.html (שעות 15:00/11:00)
function previewReview() {
  return { html: buildReviewHtml({ name: "בדיקה", email: "", checkin: "2026-07-15", checkout: "2026-07-17" }) };
}

function previewConfirm() {
  // שישי→שבת 16–17.10.2026: ה׳–ו׳ חשוון תשפ״ז, שבת פרשת נח — לבדיקת התאריך העברי והפרשה
  return { html: buildConfirmHtml({ name: "בדיקה", checkin: "2026-10-16", checkout: "2026-10-17", nights: 1, guests: 2, extraGuests: 0, babies: 0, total: 1200 }),
    discountHtml: buildConfirmHtml({ name: "בדיקה", checkin: "2026-10-16", checkout: "2026-10-17", nights: 1, guests: 4, extraGuests: 2, children: 2, babies: 1, total: 1000, discount: 200 }),
    adultsHtml: buildConfirmHtml({ name: "בדיקה", checkin: "2026-10-16", checkout: "2026-10-17", nights: 1, guests: 2, extraGuests: 2, children: 0, babies: 0, total: 1600 }) };
}

// שורות האורחים: מבוגרים (עד 2), ילדים (האורחים הנוספים), תינוקות.
// ⚠ הזמנה מהטופס הציבורי שומרת ב-guests את הסך הכל (כולל הנוספים) — לכן המבוגרים מוגבלים ל-2.
function guestRows(b) {
  const extra = Number(b.extraGuests) || 0, total = Math.min(Number(b.guests) || 2, 2) + extra, babies = Number(b.babies) || 0;
  // בלי שדה "ילדים" (הזמנות ישנות / טופס ציבורי) — הנוספים נחשבים ילדים
  const children = (b.children === undefined || b.children === "") ? extra : Number(b.children) || 0;
  const adults = total - children;
  return [
    ["&#x1F46B; מבוגרים", adults],
    children > 0 ? ["&#x1F9D2; ילדים", children] : null,
    babies > 0 ? ["&#x1F476; תינוקות", babies] : null
  ];
}

// שורות המחיר: עם הנחה — מחיר לפני הנחה, ההנחה (ושובר אם יש) והסכום לתשלום. בלי הנחה — "עלות" בלבד.
// b.total הוא הסכום אחרי ההנחה והשובר, ולכן המחיר המקורי משוחזר בחיבור.
function priceRows(b) {
  const nis = function(n) { return "&#8362;" + Number(n || 0).toLocaleString(); };
  const total = "<span style='color:#5a9e4f;font-size:15px;'>" + nis(b.total) + "</span>";
  const discount = Number(b.discount) || 0, voucher = Number(b.voucherValue) || 0;
  if (discount <= 0) return [["&#x1F4B0; עלות", total]];
  return [
    ["&#x1F3F7; מחיר מלא", "<span style='text-decoration:line-through;color:#999;'>" + nis((Number(b.total) || 0) + discount + voucher) + "</span>"],
    ["&#x2702; הנחה", "<span style='color:#c0392b;'>" + nis(discount) + "</span>"],
    voucher > 0 ? ["&#x1F381; שובר מתנה", nis(voucher)] : null,
    ["&#x1F4B0; לתשלום", total]
  ];
}

// גוף מייל האישור (מסלול ה-HTML המעוצב)
function buildConfirmBody(b) {
  const body = "<tr><td style='padding:28px 24px;font-family:Arial,sans-serif;'>"
    + "<p style='font-size:16px;color:#222;margin:0 0 8px;line-height:1.8;'>שלום וברכה <strong>" + escHtml(b.name || "") + "</strong>,</p>"
    + "<p style='font-size:15px;color:#444;margin:0 0 24px;line-height:1.8;'>שמחים לאשר את הזמנתכם בצימר שירת הציפורים!</p>"
    + "<p style='font-size:15px;color:#222;font-weight:700;margin:0 0 12px;'>&#x1F4C5; פרטי ההזמנה:</p>"
    + bx(
        detailsTable([
          dateRow("&#x1F4C5; הגעה", b.checkin),
          dateRow("&#x1F4C5; יציאה", b.checkout),
          shabbatRow(b),
          ["&#x1F319; לילות", b.nights||""]
        ].concat(guestRows(b), priceRows(b))),
        "#5a9e4f"
      )
    + "<p style='font-size:15px;color:#222;font-weight:700;margin:0 0 10px;'>&#x1F4B3; נא להעביר מקדמה בסך 500 ש\"ח:</p>"
    + bx(
        "<p style='margin:0 0 8px;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x1F4B8; בנק הפועלים, סניף 290, חשבון 213193 על שם יעקב גרזון</p>"
        + "<p style='margin:0 0 10px;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x1F4F1; ביט / פייבוקס: <strong>" + HOST_PHONE + "</strong></p>"
        + "<p style='margin:0;font-size:14px;color:#8b6000;font-weight:700;font-family:Arial,sans-serif;'>&#x1F449; נא לשלוח אסמכתא לאחר התשלום</p>",
        "#c8860a"
      )
    + bx(
        "<p style='margin:0 0 10px;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x1F4C4; מצורפת חוברת מידע על הצימר</p>"
        + "<a href='" + PDF_URL + "' style='display:inline-block;background:#5a9e4f;color:#fff;text-decoration:none;padding:10px 20px;border-radius:6px;font-size:14px;font-weight:700;font-family:Arial,sans-serif;'>לחץ לפתיחת חוברת המידע</a>",
        "#5a9e4f"
      )
    + bx(
        "<p style='margin:0 0 6px;font-size:14px;color:#222;font-weight:700;font-family:Arial,sans-serif;'>&#x1F4CB; מדיניות ביטולים</p>"
        + "<p style='margin:0;font-size:14px;color:#444;font-family:Arial,sans-serif;'><a href='https://shirathatziporim.com/#faq-cancel' style='color:#3d7a33;font-weight:700;'>לצפייה בתנאי הביטול</a></p>",
        "#5a9e4f"
      )
    + bx(
        "<p style='margin:0 0 6px;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x1F4CD; כתובת: <strong>נחל קדם 93, מיצד</strong></p>"
        + "<p style='margin:0 0 6px;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x1F552; כניסה מהשעה <strong>15:00</strong> | יציאה עד השעה <strong>11:00</strong></p>"
        + "<p style='margin:0 0 6px;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x1F319; במוצאי שבת &ndash; יציאה עד <strong>שעה וחצי לאחר צאת השבת</strong></p>"
        + "<p style='margin:0 0 6px;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x1F68C; תחבורה: קו 364 מירושלים | קו 411 מביתר</p>"
        + "<p style='margin:0;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x2139; מידע תחבורה: <strong>*8787</strong></p>",
        "#aaa"
      )
    + "<p style='font-size:14px;color:#666;margin:0 0 4px;font-family:Arial,sans-serif;'>לכל שאלה: <strong>" + HOST_PHONE + "</strong></p>"
    + "<p style='font-size:16px;color:#5a9e4f;font-weight:700;margin:24px 0 0;text-align:center;font-family:Arial,sans-serif;'>&#x1F426; מחכים לבואכם!</p>"
    + "</td></tr>";
  return body;
}

function sendReminderEmail(b) {
  if (!b.email) return;
  const templates = getTemplates();
  if (templates.reminder && templates.reminder.trim()) {
    const balance = Math.max(0, (b.total||0) - (b.paid||0));
    const text = templates.reminder
      .replace(/{שם}/g, b.name||"")
      .replace(/{כניסה}/g, fd(b.checkin))
      .replace(/{יציאה}/g, fd(b.checkout))
      .replace(/{כניסה_עברי}/g, hebDateStr(b.checkin))
      .replace(/{יציאה_עברי}/g, hebDateStr(b.checkout))
      .replace(/{פרשה}/g, stayShabbatLine(b.checkin, b.checkout))
      .replace(/{לילות}/g, b.nights||"")
      .replace(/{יתרה}/g, balance > 0 ? Number(balance).toLocaleString() + ' ש"ח' : 'שולם במלואו');
    GmailApp.sendEmail(b.email, "מחר אתם מגיעים! תזכורת - שירת הציפורים", text, {
      name: FROM_NAME, replyTo: FROM_EMAIL
    });
    return;
  }
  const body = "<tr><td style='padding:28px 24px;font-family:Arial,sans-serif;'>"
    + "<p style='font-size:16px;color:#222;margin:0 0 8px;line-height:1.8;'>שלום וברכה <strong>" + escHtml(b.name || "") + "</strong>,</p>"
    + "<p style='font-size:15px;color:#444;margin:0 0 24px;line-height:1.8;'>מזכירים לכם שמחר אתם מגיעים אלינו! מחכים לכם ומתרגשים לארח אתכם.</p>"
    + "<p style='font-size:15px;color:#222;font-weight:700;margin:0 0 12px;'>&#x1F4C5; פרטי ההזמנה:</p>"
    + bx(
        detailsTable([
          dateRow("&#x1F4C5; הגעה", b.checkin),
          dateRow("&#x1F4C5; יציאה", b.checkout),
          shabbatRow(b),
          ["&#x1F319; לילות", b.nights||""]
        ]),
        "#5a9e4f"
      )
    + bx(
        "<p style='margin:0 0 6px;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x1F4CD; כתובת: <strong>נחל קדם 93, מיצד</strong></p>"
        + "<p style='margin:0 0 6px;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x1F552; כניסה החל מ: <strong>15:00</strong></p>"
        + "<p style='margin:0 0 6px;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x1F68C; תחבורה: קו 364 מירושלים | קו 411 מביתר</p>"
        + "<p style='margin:0;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x2139; מידע תחבורה: <strong>*8787</strong></p>",
        "#aaa"
      )
    + bx(
        "<p style='margin:0 0 8px;font-size:14px;color:#2d5a27;font-family:Arial,sans-serif;'>&#x1F4C4; חוברת המידע עם כל הפרטים לשהייה:</p>"
        + "<a href='" + PDF_URL + "' style='display:inline-block;background:#5a9e4f;color:#fff;text-decoration:none;padding:10px 20px;border-radius:6px;font-size:14px;font-weight:700;font-family:Arial,sans-serif;'>חוברת מידע</a>",
        "#5a9e4f"
      )
    + "<p style='font-size:14px;color:#666;margin:0 0 4px;font-family:Arial,sans-serif;'>לכל שאלה: <strong>" + HOST_PHONE + "</strong></p>"
    + "<p style='font-size:16px;color:#5a9e4f;font-weight:700;margin:24px 0 0;text-align:center;font-family:Arial,sans-serif;'>&#x1F426; מחכים לכם!</p>"
    + "</td></tr>";
  sendMail(b.email, "מחר אתם מגיעים! תזכורת - שירת הציפורים", wrap(hdr("&#x23F0; תזכורת להגעה מחר") + body + ftr()));
}

// תשובה לאורח שביקש תאריך תפוס (25.12.2026). נשלח רק בלחיצה מלוח הניהול.
function buildTakenHtml(b) {
  const p = "<p style='font-size:15px;color:#444;margin:0 0 16px;line-height:1.8;'>";
  const body = "<tr><td style='padding:28px 24px;font-family:Arial,sans-serif;'>"
    + "<p style='font-size:16px;color:#222;margin:0 0 8px;line-height:1.8;'>שלום וברכה <strong>" + escHtml(b.name || "") + "</strong>,</p>"
    + p + "תודה רבה שפניתם אלינו!</p>"
    + p + "לצערנו, התאריך שביקשתם כבר תפוס:</p>"
    + bx(detailsTable([dateRow("&#x1F4C5; הגעה", b.checkin), dateRow("&#x1F4C5; יציאה", b.checkout)]), "#c8860a")
    + p + "נשמח מאוד לארח אתכם בזמן אחר. אפשר להשיב למייל הזה עם תאריך שמתאים לכם, או לשלוח בקשה חדשה:</p>"
    + "<p style='margin:0 0 24px;text-align:center;'><a href='" + BOOKING_PAGE_URL + "' style='display:inline-block;background:#5a9e4f;color:#fff;text-decoration:none;padding:12px 26px;border-radius:6px;font-size:15px;font-weight:700;'>בחירת תאריך אחר</a></p>"
    + "<p style='font-size:14px;color:#666;margin:0;'>לכל שאלה: <strong>" + HOST_PHONE + "</strong></p>"
    + "<p style='font-size:15px;color:#5a9e4f;font-weight:700;margin:24px 0 0;text-align:center;'>&#x1F426; בברכה, יעקב | צימר שירת הציפורים</p>"
    + "</td></tr>";
  return wrap(hdr("לגבי התאריך שביקשתם") + body + ftr());
}

function sendTakenEmail(b) {
  if (!b.email) throw new Error("no email");
  sendMail(b.email, "לגבי התאריך שביקשתם - שירת הציפורים", buildTakenHtml(b));
}

function previewTaken() {
  return { html: buildTakenHtml({ name: "בדיקה", checkin: "2027-01-01", checkout: "2027-01-02" }) };
}

function sendReviewEmail(b) {
  if (!b.email) return;
  const templates = getTemplates();
  if (templates.review && templates.review.trim()) {
    const text = templates.review
      .replace(/{שם}/g, b.name||"")
      .replace(/{כניסה}/g, fd(b.checkin))
      .replace(/{יציאה}/g, fd(b.checkout))
      .replace(/{המלצה}/g, METZAD_REVIEW_URL);
    GmailApp.sendEmail(b.email, "תודה שהתארחתם - שירת הציפורים", text, {
      name: FROM_NAME, replyTo: FROM_EMAIL
    });
    return;
  }
  sendMail(b.email, "תודה שהתארחתם - שירת הציפורים", buildReviewHtml(b));
}

// גוף מייל הביקורת (מסלול ה-HTML המעוצב). מופרד מ-sendReviewEmail כדי ש-previewReview
// יוכל להחזיר בדיוק את אותו HTML בלי לשלוח — אותו זוג כמו buildConfirmHtml/previewConfirm.
function buildReviewHtml(b) {
  const body = "<tr><td style='padding:28px 24px;font-family:Arial,sans-serif;'>"
    + "<p style='font-size:16px;color:#222;margin:0 0 8px;line-height:1.8;'>שלום וברכה <strong>" + escHtml(b.name || "") + "</strong>,</p>"
    + "<p style='font-size:15px;color:#444;margin:0 0 16px;line-height:1.8;'>רצינו להודות לכם מקרב לב על שבחרתם להתארח אצלנו בצימר &quot;שירת הציפורים&quot;.</p>"
    + "<p style='font-size:15px;color:#444;margin:0 0 24px;line-height:1.8;'>שמחנו מאוד לארח אתכם, ומקווים שנהנתם מהשהות, מהאווירה הנעימה ומהשקט הייחודי של המקום.</p>"
    + bx(
        "<p style='margin:0 0 14px;font-size:14px;color:#444;font-family:Arial,sans-serif;line-height:1.8;'>נשמח מאוד אם תמליצו עלינו לחברים ומכרים, וכן אם תוכלו להקדיש רגע קצר לשתף את חוויתכם ולהשאיר המלצה &ndash; הדבר מסייע לנו רבות בהמשך הדרך.</p>"
        + "<p style='margin:0 0 14px;font-size:14px;color:#444;font-family:Arial,sans-serif;line-height:1.8;'>ככל שההמלצה מופיעה ביותר מקומות כך היא מסייעת לנו יותר, ונשמח על כל אחד מהם:</p>"
        + reviewBtn("https://mamimush.co.il/rooms/%D7%A6%D7%99%D7%9E%D7%A8%D7%99%D7%9D-308/", "המלצה באתר מאמימוש")
        + reviewBtn("https://dira4shabat.co.il/listing/%D7%A6%D7%99%D7%9E%D7%A8-%D7%A9%D7%99%D7%A8%D7%AA-%D7%94%D7%A6%D7%99%D7%A4%D7%95%D7%A8%D7%99%D7%9D-%D7%9E%D7%99%D7%A6%D7%93/", "המלצה באתר דירה לשבת")
        + reviewBtn("https://charedi.net/tzimar/25569/", "המלצה באתר הלוח החרדי")
        + reviewBtn(METZAD_REVIEW_URL, "המלצה באתר הישוב מיצד", true)
        + "<p style='margin:14px 0 0;font-size:13px;color:#777;font-family:Arial,sans-serif;line-height:1.7;'>בשלושת אתרי הפרסום ההמלצה נכתבת בתחתית המודעה. באתר מיצד נפתח טופס קצר עם דירוג בכוכבים.</p>",
        "#5a9e4f"
      )
    + "<p style='font-size:14px;color:#666;margin:0 0 4px;font-family:Arial,sans-serif;'>לכל צורך או ביקור נוסף בעתיד &ndash; נשמח לעמוד לשירותכם: <strong>" + HOST_PHONE + "</strong></p>"
    + "<p style='font-size:15px;color:#5a9e4f;font-weight:700;margin:24px 0 0;text-align:center;font-family:Arial,sans-serif;'>&#x1F426; בברכה ובהערכה, יעקב | צימר שירת הציפורים</p>"
    + "</td></tr>";
  return wrap(hdr("&#x2B50; שמחנו לארח אתכם!") + body + ftr());
}

// שורת פרטים במייל המתעניינים: אייקון, תווית אפורה וערך מודגש באותה שורה (בלי עמודות — ג'ימייל בטלפון מצר עמודות)
function inqInfoRow(icon, label, valueHtml, last) {
  return "<p style='margin:0 0 " + (last ? "0" : "10px") + ";font-size:15px;line-height:22px;color:#2b2b2b;font-family:Arial,sans-serif;'>"
    + icon + " <span style='color:#8a8577;font-weight:400;'>" + label + ":</span> <strong>" + valueHtml + "</strong></p>";
}

// כפתור משני במייל המתעניינים: כרטיס ירקרק ברוחב מלא, ממורכז, בתא אחד (אייקון+כותרת בשורה, הסבר מתחת). משני לכפתור ההזמנה הכהה
function inqCardBtn(url, icon, title, sub) {
  return "<table width='100%' cellpadding='0' cellspacing='0' style='margin:0 0 10px;'><tr>"
    + "<td align='center' style='background:#eef5ea;border:1px solid #cfe0c8;border-radius:12px;'>"
    + "<a href='" + url + "' style='display:block;text-decoration:none;padding:12px 14px;text-align:center;font-family:Arial,sans-serif;'>"
    + "<span style='display:block;font-size:16px;line-height:22px;font-weight:700;color:#2d5a27;'>" + icon + " " + title + "</span>"
    + "<span style='display:block;font-size:13px;line-height:18px;color:#6b7b66;margin-top:2px;'>" + sub + "</span>"
    + "</a></td></tr></table>";
}

function buildInquiryHtml() {
  const features = "<p style='margin:0 0 7px;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x1F6C1; חדר שינה מרווח &#8212; מיטה זוגית נוחה במיוחד (מיטה יהודית), ארון גדול וג&#39;קוזי זוגי מפנק (1.20 &times; 1.80 מ&#39;)</p>"
    + "<p style='margin:0 0 7px;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x1F6BF; חדר רחצה נוסף עם מקלחון מסאז&#39; יוקרתי</p>"
    + "<p style='margin:0 0 7px;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x1F6CB; סלון מרווח &#8212; ספה נפתחת למיטה זוגית, שולחן וכיסאות</p>"
    + "<p style='margin:0 0 7px;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x2615; מטבח מאובזר &#8212; מקרר גדול, כיור כפול, כיריים אינדוקציה, תנור, מכונת קפה ומקציף חלב, כלים וסירים בשריים וחלביים, מערכת שמע</p>"
    + "<p style='margin:0 0 7px;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x1F9FA; מאובזר עד הפרט האחרון &#8212; לול לתינוק, מייבש שיער ומגהץ</p>"
    + "<p style='margin:0 0 7px;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x1F333; חצר פרטית גדולה &#8212; דשא סינטטי, פינת ישיבה, ערסל, מנגל גז ותאורת אווירה</p>"
    + "<p style='margin:0 0 7px;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x1F304; מול הצימר &#8212; מצפה לים המלח עם ספסלים וגינת משחקים לילדים</p>"
    + "<p style='margin:0 0 7px;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x1F54D; בית כנסת הרמח&quot;ל בקרבת מקום (קבלת שבת בסגנון קרליבך)</p>"
    + "<p style='margin:0;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x1F46A; מתאים לזוגות ולמשפחות עד 4 נופשים</p>";

  const shabat = "<p style='margin:0 0 7px;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x1F372; פלטת שבת, מיחם מים ושעון שבת</p>"
    + "<p style='margin:0;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x1F56F; אביזרי שבת &#8212; קרש וסכין לחלות, מפה, פמוטות ונרות שבת</p>";

  const payments = "<p style='margin:0 0 7px;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x1F4B3; מקבלים <strong>כרטיס אשראי מילואים</strong></p>"
    + "<p style='margin:0;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x1F3E5; ניתן לקבל <strong>החזר מקופות החולים</strong> להבראה אחרי לידה</p>";

  const prices = "<p style='margin:0 0 6px;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x1F319; אמצע שבוע: <strong>800 ש&#34;ח ללילה</strong></p>"
    + "<p style='margin:0 0 6px;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x1F4C5; סוף שבוע (שישי-שבת): <strong>1,200 ש&#34;ח</strong></p>"
    + "<p style='margin:0 0 6px;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x1F381; חבילת חמישי+שישי+שבת: <strong>1,700 ש&#34;ח</strong></p>"
    + "<p style='margin:0 0 6px;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x279C; תוספת יציאה ראשון: <strong>350 ש&#34;ח</strong></p>"
    + "<p style='margin:0;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x279C; תוספת מיטות (עד 2): <strong>200 ש&#34;ח לאדם</strong></p>";

  const body = "<tr><td style='padding:28px 24px;font-family:Arial,sans-serif;'>"
    + "<p style='font-size:16px;color:#222;margin:0 0 8px;line-height:1.8;'>שלום וברכה,</p>"
    + "<p style='font-size:15px;color:#444;margin:0 0 24px;line-height:1.8;'>תודה רבה על פנייתכם. מצרף לכם פרטים על הצימר שלנו:</p>"
    + "<p style='font-size:15px;color:#222;font-weight:700;margin:0 0 12px;font-family:Arial,sans-serif;'>&#x1F3D8; מידע על הישוב:</p>"
    + bx(
        "<p style='margin:0 0 8px;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x1F4CD; <a href='https://waze.com/ul?q=%D7%9E%D7%99%D7%A6%D7%93' style='color:#2d5a27;font-weight:700;'>מיצד, הרי יהודה</a> &#8212; כ-35 דקות מירושלים</p>"
        + "<p style='margin:0 0 8px;font-size:14px;font-weight:700;color:#2d5a27;font-family:Arial,sans-serif;'>&#x1F3D8; ישוב מיצד &#8212; ישוב חרדי עם אווירה שקטה ופסטורלית</p>"
        + "<p style='margin:0 0 6px;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x26EA; בתי כנסיות ומקווה</p>"
        + "<p style='margin:0 0 6px;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x1F6D2; סופרמרקט מורחב וחנות מאכלי שבת ופיצוחים</p>"
        + "<p style='margin:0 0 6px;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x1F355; חנות פיצה</p>"
        + "<p style='margin:0;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x1F9C6; חנות פלאפל ובשרים</p>",
        "#aaa"
      )
    + "<p style='font-size:15px;color:#222;font-weight:700;margin:0 0 12px;font-family:Arial,sans-serif;'>&#x2728; מה מחכה לכם בצימר:</p>"
    + bx(features, "#5a9e4f")
    + "<p style='font-size:15px;color:#222;font-weight:700;margin:0 0 12px;font-family:Arial,sans-serif;'>&#x1F56F; אבזור מלא לשבת:</p>"
    + bx(shabat, "#1565c0")
    + "<p style='font-size:15px;color:#222;font-weight:700;margin:0 0 12px;font-family:Arial,sans-serif;'>&#x1F4B0; מחירון לזוג:</p>"
    + bx(prices, "#c8860a")
    + "<p style='font-size:15px;color:#222;font-weight:700;margin:0 0 12px;font-family:Arial,sans-serif;'>&#x1F4B3; החזרים ותשלומים:</p>"
    + bx(payments, "#5a9e4f")
    + bx(
        "<p style='margin:0 0 12px;font-size:14px;color:#2d5a27;font-weight:700;font-family:Arial,sans-serif;line-height:1.8;'>&#x1F4AC; נשאר רק לדעת כמה אנשים אתם ולמתי תרצו להגיע - ונשריין לכם את התאריך המתאים!</p>"
        + "<a href='https://shirat-hatziporim.github.io/shirat-hatziporim/booking.html' style='display:block;background:#2d5a27;color:#ffffff;text-decoration:none;padding:14px 16px;border-radius:10px;font-size:16px;font-weight:700;text-align:center;font-family:Arial,sans-serif;'>&#x1F4C5; לשליחת בקשת הזמנה</a>",
        "#5a9e4f"
      )
    + bx(
        inqInfoRow("&#x1F4CD;", "כתובת", "<a href='https://waze.com/ul?q=%D7%A0%D7%97%D7%9C%20%D7%A7%D7%93%D7%9D%2093%20%D7%9E%D7%99%D7%A6%D7%93&amp;navigate=yes' style='color:#2d5a27;text-decoration:none;'>נחל קדם 93, מיצד</a>")
        + inqInfoRow("&#x1F552;", "שעות", "כניסה 15:00 &middot; יציאה 11:00")
        + inqInfoRow("&#x1F319;", "במוצ&quot;ש", "יציאה שעה וחצי אחרי צאת השבת")
        + inqInfoRow("&#x1F4DE;", "טלפון", "<a href='tel:" + HOST_PHONE.replace(/[^0-9]/g, "") + "' style='color:#2d5a27;text-decoration:none;'>" + HOST_PHONE + "</a>", true),
        "#5a9e4f"
      )
    + "<p style='font-size:15px;color:#222;font-weight:700;margin:0 0 12px;font-family:Arial,sans-serif;'>&#x1F517; קבצים וקישורים:</p>"
    + "<table width='100%' cellpadding='0' cellspacing='0' style='margin:0 0 14px;'><tr><td>"
    + inqCardBtn("https://raw.githubusercontent.com/shirat-hatziporim/shirat-hatziporim/main/%D7%90%D7%98%D7%A8%D7%A7%D7%A6%D7%99%D7%95%D7%AA%20%D7%92%D7%95%D7%A9%20%D7%A2%D7%A6%D7%99%D7%95%D7%9F.pdf", "&#x1F5FA;", "קובץ אטרקציות", "מקומות לטייל בסביבה (PDF)")
    + inqCardBtn(SITE_URL, "&#x1F310;", "אתר הצימר", "תמונות, מחירים ופרטים")
    + "</td></tr></table>"
    + "<p style='font-size:15px;color:#5a9e4f;font-weight:700;margin:0;text-align:center;font-family:Arial,sans-serif;'>&#x1F426; נשמח לארח אתכם לחוויה מיוחדת ובלתי נשכחת!</p>"
    + "</td></tr>";
  return wrap(hdr("&#x1F426; חוויית נופש רגועה, פרטית ומפנקת") + body + ftr());
}

function sendInquiryEmail(toEmail) {
  sendMail(toEmail, "מידע על צימר שירת הציפורים", buildInquiryHtml());
}

// מחזיר את ה-HTML של מייל המתעניינים בלי לשלוח — לשימוש health.html (בדיקת רגרסיה לתוספת החופש)
function previewInquiry() {
  return { html: buildInquiryHtml() };
}

function getIsraelDate() {
  const now = new Date();
  const israelStr = now.toLocaleDateString("en-US", {timeZone:"Asia/Jerusalem", weekday:"short"});
  return israelStr;
}

function isShabat() {
  return getIsraelDate() === "Sat";
}

function dailyEmailTrigger() {
  if (isShabat()) {
    Logger.log("שבת - לא שולחים הודעות");
    return;
  }

  const bookings = getBookings();
  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate()+1);
  const tomorrowStr = Utilities.formatDate(tomorrow, "Asia/Jerusalem", "yyyy-MM-dd");
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate()-1);
  const yesterdayStr = Utilities.formatDate(yesterday, "Asia/Jerusalem", "yyyy-MM-dd");
  let updated = false;
  bookings.forEach(function(b) {
    if (b.status === "cancelled" || isUnansweredConflict(b)) return;
    if (!b.email) return;
    if (b.checkin === tomorrowStr && !b.sentAutoReminder) {
      try { sendReminderEmail(b); b.sentAutoReminder = true; updated = true; Logger.log("תזכורת: #" + b.id); }
      catch(err) { Logger.log("שגיאה תזכורת: " + err); }
    }
    if (b.checkout === yesterdayStr && !b.sentAutoReview) {
      try { sendReviewEmail(b); b.sentAutoReview = true; updated = true; Logger.log("ביקורת: #" + b.id); }
      catch(err) { Logger.log("שגיאה ביקורת: " + err); }
    }
  });
  if (updated) saveAll(bookings);
}

// רץ במוצאי שבת (שבת 22:00) ומשלים את מה ש-dailyEmailTrigger דילג עליו בשבת:
// • תזכורת לנכנסים מחר (יום ראשון) — ריצת שבת 09:00 נחסמת ע"י isShabat()
// • ביקורת ליוצאי שישי ושבת
// ⚠ באג שתוקן 8.2026: הטריגר היה מוגדר ליום ראשון 21:00, ולכן "מחר" היה יום שני
//   (כפילות מיותרת עם הריצה היומית) ואילו נכנסי יום ראשון לא קיבלו תזכורת כלל.
function motzeiShabatTrigger() {
  const bookings = getBookings();

  const dayStr = function(offset) {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return Utilities.formatDate(d, "Asia/Jerusalem", "yyyy-MM-dd");
  };

  const sundayStr   = dayStr(1);   // מחר — יום ראשון
  const saturdayStr = dayStr(0);   // היום — שבת
  const fridayStr   = dayStr(-1);  // אתמול — יום שישי

  let updated = false;
  bookings.forEach(function(b) {
    if (b.status === "cancelled" || isUnansweredConflict(b)) return;
    if (!b.email) return;

    if (b.checkin === sundayStr && !b.sentAutoReminder) {
      try { sendReminderEmail(b); b.sentAutoReminder = true; updated = true; Logger.log("מוצש תזכורת ליום ראשון: #" + b.id); }
      catch(err) { Logger.log("שגיאה: " + err); }
    }

    if (b.checkout === fridayStr && !b.sentAutoReview) {
      try { sendReviewEmail(b); b.sentAutoReview = true; updated = true; Logger.log("מוצש ביקורת יום שישי: #" + b.id); }
      catch(err) { Logger.log("שגיאה: " + err); }
    }

    if (b.checkout === saturdayStr && !b.sentAutoReview) {
      try { sendReviewEmail(b); b.sentAutoReview = true; updated = true; Logger.log("מוצש ביקורת שבת: #" + b.id); }
      catch(err) { Logger.log("שגיאה: " + err); }
    }
  });
  if (updated) saveAll(bookings);
}

// רושם בלשונית "תבניות" את התזמון שנוצר בפועל, כדי ש-health.html יוכל לאמת אותו
// דרך ה-action הקיים getTemplates (ה-API של Apps Script לא חושף שעה/יום של טריגר).
// מפתחות "_trigger_*" אינם מתנגשים עם תבניות המייל confirm/reminder/review/inquiry.
function noteTrigger(key, schedule) {
  try {
    saveTemplate(key, schedule + " · עודכן " + Utilities.formatDate(new Date(), "Asia/Jerusalem", "dd.MM.yyyy HH:mm"));
  } catch(err) { Logger.log("noteTrigger: " + err); }
}

function createMotzeiShabatTrigger() {
  ScriptApp.getProjectTriggers().forEach(function(t) {
    if (t.getHandlerFunction() === "motzeiShabatTrigger") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("motzeiShabatTrigger")
    .timeBased()
    .onWeekDay(ScriptApp.WeekDay.SATURDAY)
    .atHour(22)
    .create();
  noteTrigger("_trigger_motzeiShabat", "SATURDAY 22:00");
  Logger.log("טריגר מוצאי שבת נוצר (שבת 22:00) ✅");
}

function createDailyTrigger() {
  ScriptApp.getProjectTriggers().forEach(function(t) {
    if (t.getHandlerFunction() === "dailyEmailTrigger") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("dailyEmailTrigger").timeBased().everyDays(1).atHour(9).create();
  noteTrigger("_trigger_daily", "DAILY 09:00");
  Logger.log("טריגר יומי נוצר בהצלחה");
}

// ════════ 🎁 שוברי מתנה (10.12.2026) ════════════════════════════════════════
// לשונית "שוברים" מחזיקה את הגדרות השובר בלבד. "מומש" / "שמור" **לא נשמרים** — הם נגזרים
// מההזמנות: הזמנה מאושרת עם voucherCode = מומש, ממתינה = שמור. לכן מחיקה/ביטול של הזמנה
// משחררים את השובר לבד, ואין שני מקורות אמת שיכולים להתפצל.
// כל כללי הבדיקה נמצאים כאן בלבד (voucherEvaluate) — גם לוח הניהול וגם הטופס הציבורי שואלים את השרת.
const VOUCHERS_SHEET = "שוברים";
const VOUCHER_HEAD_URL = "https://shirat-hatziporim.github.io/shirat-hatziporim/voucher-email-head.jpg";
const VOUCHER_HEADERS = ["code","type","nights","amount","title","dayType","includeHolidays","expiresOn",
  "expiryApplies","buyerName","buyerPhone","recipientName","dedication","pricePaid","notes","cancelled","createdAt","maxDaysBefore"];
const VOUCHER_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // בלי O/0, I/1, L — קל להקריא בטלפון
const VOUCHER_DEFAULT_PRICES = { weekday: 800, weekend: 1200, packageDeal: 1700 };

// "sh7k2m 9qxa" ⇒ "SH-7K2M-9QXA"
function voucherNormalizeCode(code) {
  let s = String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (s.indexOf("SH") === 0) s = s.slice(2);
  return s.length === 8 ? "SH-" + s.slice(0, 4) + "-" + s.slice(4) : "";
}

function voucherAddDays(ds, n) { return rdToGregStr(dsToRd(ds) + n); }
function voucherDow(ds) { return dsToRd(ds) % 7; } // 0=ראשון ... 5=שישי, 6=שבת
function voucherShortDate(ds) { const p = String(ds).split("-"); return Number(p[2]) + "." + Number(p[1]) + "." + p[0]; }

// שם החג/החופשה של תאריך, או "". כולל ערבי חג, חול המועד, בין הזמנים של הקיץ ותקופות שהוגדרו ידנית.
function voucherHolidayName(ds, periods) {
  const h = rdToHeb(dsToRd(ds));
  const m = h.m, d = h.d;
  if (m === 1 && d >= 14 && d <= 21) return d === 14 ? "ערב פסח" : d === 15 ? "פסח" : d === 21 ? "שביעי של פסח" : "חול המועד פסח";
  if (m === 3 && (d === 5 || d === 6)) return d === 5 ? "ערב שבועות" : "שבועות";
  if (m === 6 && d === 29) return "ערב ראש השנה";
  if (m === 7 && (d === 1 || d === 2)) return "ראש השנה";
  if (m === 7 && (d === 9 || d === 10)) return d === 9 ? "ערב יום כיפור" : "יום כיפור";
  if (m === 7 && d >= 14 && d <= 22) return d === 14 ? "ערב סוכות" : d === 15 ? "סוכות" : d === 22 ? "שמחת תורה" : "חול המועד סוכות";
  if ((m === 5 && d >= 9) || (m === 6 && d <= 3)) return "בין הזמנים (קיץ)";
  const p = (periods || []).filter(function(x) { return x && x.from && ds >= x.from && ds <= (x.to || x.from); })[0];
  return p ? (p.name || "תקופה חסומה") : "";
}

// לילות השהייה. יציאה ביום ראשון אחרי עוד לילה = "תוספת יציאה בראשון": הלילה של מוצ"ש
// משולם בנפרד ולא נספר בשובר.
function voucherStay(checkin, checkout) {
  const total = dsToRd(checkout) - dsToRd(checkin);
  const sundayExtra = total >= 2 && voucherDow(checkout) === 0;
  const counted = [];
  for (let i = 0; i < total - (sundayExtra ? 1 : 0); i++) counted.push(voucherAddDays(checkin, i));
  // ימים שבהם הצימר תפוס — יציאה בשבת = מוצ"ש, ולכן גם השבת עצמה
  const occupied = [];
  const end = voucherDow(checkout) === 6 ? voucherAddDays(checkout, 1) : checkout;
  for (let ds = checkin; ds < end; ds = voucherAddDays(ds, 1)) occupied.push(ds);
  return { counted: counted, occupied: occupied, sundayExtra: sundayExtra };
}

// שווי הלינה לזוג שהשובר מכסה: בלי תוספת מיטה, בלי תוספת ראשון ובלי תוספת הקיץ.
function voucherLodgingValue(counted, prices) {
  const p = prices || VOUCHER_DEFAULT_PRICES;
  const night = function(ds) {
    const dow = voucherDow(ds);
    return (dow === 5 || dow === 6 || voucherHolidayIsPriced(ds)) ? p.weekend : p.weekday;
  };
  let sum = 0, i = 0;
  if (counted.length >= 2 && voucherDow(counted[0]) === 4) { // חבילת חמישי עד מוצ"ש
    sum = p.packageDeal;
    i = (counted.length > 2 && voucherDow(counted[2]) === 6) ? 3 : 2;
  }
  while (i < counted.length) {
    if (voucherDow(counted[i]) === 5 && i + 1 < counted.length) { sum += p.weekend; i += 2; continue; }
    sum += night(counted[i]); i++;
  }
  return sum;
}
// חג ממש (לא חול המועד ולא קיץ) מתומחר כסופ"ש — כמו בלוח הניהול
function voucherHolidayIsPriced(ds) {
  const n = voucherHolidayName(ds, []);
  return !!n && n.indexOf("חול המועד") === -1 && n.indexOf("בין הזמנים") === -1;
}

function voucherStatus(v, bookings, today) {
  const mine = (bookings || []).filter(function(b) {
    return b.status !== "cancelled" && voucherNormalizeCode(b.voucherCode) === v.code;
  });
  const done = mine.filter(function(b) { return b.status !== "pending"; })[0];
  if (done) return { status: "redeemed", bookingId: done.id };
  if (v.cancelled) return { status: "cancelled" };
  if (mine.length) return { status: "reserved", bookingId: mine[0].id };
  if (v.expiresOn && today > v.expiresOn) return { status: "expired" };
  return { status: "active" };
}

// הבדיקה עצמה. פונקציה טהורה: v=שובר (או null), req={checkin,checkout,total,bookingId},
// ctx={today, bookings, periods, prices}.
// hard=true ⇒ אי אפשר לעקוף (לא קיים / בוטל / כבר בשימוש). שאר השגיאות — המנהל רשאי לאשר עם סיבה.
function voucherEvaluate(v, req, ctx) {
  const out = { ok: false, hard: false, errors: [], value: 0 };
  const fail = function(code, msg, hard) { out.errors.push({ code: code, msg: msg }); if (hard) out.hard = true; };
  if (!v) { fail("notfound", "לא נמצא שובר עם הקוד הזה. כדאי לבדוק שהוקלד נכון.", true); return out; }

  const bookings = ctx.bookings || [];
  const mineId = String(req.bookingId || "");
  const attached = !!mineId && bookings.some(function(b) {
    return String(b.id) === mineId && voucherNormalizeCode(b.voucherCode) === v.code;
  });
  const others = bookings.filter(function(b) {
    return b.status !== "cancelled" && String(b.id) !== mineId && voucherNormalizeCode(b.voucherCode) === v.code;
  });
  if (v.cancelled) fail("cancelled", "השובר בוטל.", true);
  if (others.length) fail("used", "השובר כבר משויך להזמנה אחרת.", true);

  const hasDates = DATE_RE.test(req.checkin || "") && DATE_RE.test(req.checkout || "") && req.checkout > req.checkin;
  const byBooking = v.expiryApplies === "booking" || v.expiryApplies === "both";
  const byStay = v.expiryApplies !== "booking";
  // תוקף לפי מועד ההזמנה — לא נבדק שוב על הזמנה שהשובר כבר שמור בה
  if (v.expiresOn && !attached && ctx.today > v.expiresOn)
    fail("expired", "השובר פג תוקף ב-" + voucherShortDate(v.expiresOn) + (byBooking ? " (אפשר היה להזמין רק עד תאריך זה)." : "."));
  if (!hasDates) { fail("nodates", "בחרו תאריכי כניסה ויציאה כדי לבדוק התאמה."); return out; }

  const stay = voucherStay(req.checkin, req.checkout);
  const n = stay.counted.length;
  const lastNight = stay.occupied[stay.occupied.length - 1];
  if (v.expiresOn && byStay && lastNight > v.expiresOn)
    fail("expiry_stay", "השובר תקף לאירוח עד " + voucherShortDate(v.expiresOn) + ", והתאריכים שנבחרו חורגים מזה.");

  // "מקסימום X ימים לפני": אי אפשר לתפוס תאריך רחוק עם שובר. 0 = בלי הגבלה.
  if (v.maxDaysBefore > 0 && dsToRd(req.checkin) - dsToRd(ctx.today) > v.maxDaysBefore)
    fail("too_early", "את השובר אפשר לממש לכל היותר " + v.maxDaysBefore + " ימים לפני הכניסה. לתאריך הזה אפשר להזמין החל מ-" + voucherShortDate(voucherAddDays(req.checkin, -v.maxDaysBefore)) + ".");

  if (v.type !== "amount" && n !== v.nights)
    fail("nights", "השובר הוא ל" + (v.nights === 1 ? "לילה אחד" : "-" + v.nights + " לילות") + ", ובהזמנה " + (n === 1 ? "לילה אחד" : n + " לילות") + ".");

  if (v.dayType === "weekday") {
    const bad = stay.counted.filter(function(ds) { const d = voucherDow(ds); return d === 5 || d === 6; });
    if (bad.length) fail("daytype", "השובר תקף לאמצע שבוע בלבד, וההזמנה כוללת סוף שבוע (" + bad.map(voucherShortDate).join(", ") + ").");
  } else if (v.dayType === "weekend") {
    const hasFriday = stay.counted.some(function(ds) { return voucherDow(ds) === 5; });
    const bad = stay.counted.filter(function(ds) { const d = voucherDow(ds); return !(d === 5 || d === 6 || (d === 4 && hasFriday)); });
    if (bad.length) fail("daytype", "השובר תקף לסוף שבוע בלבד, וההזמנה כוללת ימי חול (" + bad.map(voucherShortDate).join(", ") + ").");
  }

  if (!v.includeHolidays) {
    const hits = [];
    stay.occupied.forEach(function(ds) {
      const name = voucherHolidayName(ds, ctx.periods);
      if (name) hits.push(voucherShortDate(ds) + " " + name);
    });
    if (hits.length) fail("holiday", "השובר לא כולל חופשות וחגים: " + hits.slice(0, 4).join(", ") + (hits.length > 4 ? " ועוד" : "") + ".");
  }

  const total = Math.max(0, Number(req.total) || 0);
  let value;
  if (v.type === "amount") value = v.amount;
  else {
    value = voucherLodgingValue(stay.counted, ctx.prices);
    if (n > v.nights && n > 0) value = Math.round(value * v.nights / n); // חריגה שאושרה: מכסה רק את חלקו
  }
  out.value = total ? Math.min(value, total) : value;
  out.ok = out.errors.length === 0;
  return out;
}

// קלט מלוח הניהול ⇒ רשומת שובר תקינה, או שגיאה ברורה.
function voucherSanitize(input) {
  const x = input || {};
  const text = function(s, max) { return String(s === undefined || s === null ? "" : s).trim().slice(0, max); };
  const type = ["nights", "amount", "package"].indexOf(x.type) !== -1 ? x.type : "nights";
  const v = {
    type: type,
    nights: type === "amount" ? 0 : Math.floor(Number(x.nights) || 0),
    amount: type === "amount" ? Math.round(Number(x.amount) || 0) : 0,
    title: text(x.title, 120),
    dayType: ["weekday", "weekend", "any"].indexOf(x.dayType) !== -1 ? x.dayType : "any",
    includeHolidays: x.includeHolidays === true,
    expiresOn: text(x.expiresOn, 10),
    expiryApplies: ["stay", "booking", "both"].indexOf(x.expiryApplies) !== -1 ? x.expiryApplies : "stay",
    buyerName: text(x.buyerName, 80),
    buyerPhone: text(x.buyerPhone, 30),
    recipientName: text(x.recipientName, 80),
    dedication: text(x.dedication, 300),
    pricePaid: Math.max(0, Math.round(Number(x.pricePaid) || 0)),
    notes: text(x.notes, 300),
    maxDaysBefore: Math.min(730, Math.max(0, Math.floor(Number(x.maxDaysBefore) || 0)))
  };
  if (type !== "amount" && (v.nights < 1 || v.nights > 14)) throw new Error("מספר הלילות צריך להיות בין 1 ל-14");
  if (type === "amount" && v.amount < 1) throw new Error("חסר סכום לשובר");
  if (type === "package" && !v.title) throw new Error("חסר שם לחבילה");
  if (v.expiresOn && !DATE_RE.test(v.expiresOn)) throw new Error("תאריך תפוגה לא תקין");
  return v;
}

function voucherToday() { return Utilities.formatDate(new Date(), "Asia/Jerusalem", "yyyy-MM-dd"); }

function voucherSheet() {
  const sheet = getOrCreateSheet(VOUCHERS_SHEET);
  if (sheet.getMaxColumns() < VOUCHER_HEADERS.length)
    sheet.insertColumnsAfter(sheet.getMaxColumns(), VOUCHER_HEADERS.length - sheet.getMaxColumns());
  return sheet;
}

function readVouchers() {
  const rows = voucherSheet().getDataRange().getValues();
  if (rows.length <= 1) return [];
  const headers = rows[0];
  return rows.slice(1).filter(hasValue).map(function(r) {
    const v = {};
    headers.forEach(function(h, i) { v[h] = r[i] instanceof Date ? Utilities.formatDate(r[i], "Asia/Jerusalem", "yyyy-MM-dd") : String(r[i]); });
    v.nights = Number(v.nights) || 0;
    v.amount = Number(v.amount) || 0;
    v.pricePaid = Number(v.pricePaid) || 0;
    v.maxDaysBefore = Number(v.maxDaysBefore) || 0;
    v.includeHolidays = v.includeHolidays === "true";
    v.cancelled = v.cancelled === "true";
    return v;
  });
}

// שורה אחת, כטקסט (@) — אחרת Sheets הופך תאריך ל-Date ומוחק 0 מוביל בטלפון
function writeVoucherRow(rowNumber, v) {
  const sheet = voucherSheet();
  if (sheet.getLastRow() === 0) sheet.getRange(1, 1, 1, VOUCHER_HEADERS.length).setValues([VOUCHER_HEADERS]);
  const target = rowNumber || sheet.getLastRow() + 1;
  const range = sheet.getRange(target, 1, 1, VOUCHER_HEADERS.length);
  range.setNumberFormat("@");
  range.setValues([VOUCHER_HEADERS.map(function(h) { return cellSafe(String(v[h] === undefined || v[h] === null ? "" : v[h])); })]);
  SpreadsheetApp.flush();
}

function voucherRowNumber(code) {
  const sheet = voucherSheet();
  const last = sheet.getLastRow();
  if (last <= 1) return 0;
  const codes = sheet.getRange(2, 1, last - 1, 1).getValues();
  for (let i = 0; i < codes.length; i++) if (String(codes[i][0]) === code) return i + 2;
  return 0;
}

function newVoucherCode(existing) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const hex = Utilities.getUuid().replace(/-/g, "").slice(16) + Utilities.getUuid().replace(/-/g, "");
    let s = "";
    for (let i = 0; i < 8; i++) s += VOUCHER_ALPHABET.charAt(parseInt(hex.substr(i * 2 + 16, 2), 16) % VOUCHER_ALPHABET.length);
    const code = "SH-" + s.slice(0, 4) + "-" + s.slice(4);
    if (!existing[code]) return code;
  }
  throw new Error("לא הצלחתי ליצור קוד ייחודי");
}

function getVouchers() {
  const bookings = getBookings(), today = voucherToday();
  const list = readVouchers().map(function(v) {
    const s = voucherStatus(v, bookings, today);
    v.status = s.status;
    v.bookingId = s.bookingId || "";
    return v;
  });
  return { ok: true, vouchers: list, periods: voucherPeriods() };
}

function saveVoucher(input) {
  const v = voucherSanitize(input);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error("הגיליון תפוס — נסו שוב");
  try {
    const existing = {};
    readVouchers().forEach(function(x) { existing[x.code] = x; });
    let code = voucherNormalizeCode(input.code), row = 0;
    if (code) {
      if (!existing[code]) throw new Error("השובר לא נמצא");
      row = voucherRowNumber(code);
      v.cancelled = existing[code].cancelled;
      v.createdAt = existing[code].createdAt;
    } else {
      code = newVoucherCode(existing);
      v.cancelled = false;
      v.createdAt = voucherToday();
    }
    v.code = code;
    writeVoucherRow(row, v);
    v.status = voucherStatus(v, getBookings(), voucherToday()).status;
    return { ok: true, voucher: v };
  } finally {
    lock.releaseLock();
  }
}

function setVoucherCancelled(code, cancelled) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error("הגיליון תפוס — נסו שוב");
  try {
    const c = voucherNormalizeCode(code);
    const v = readVouchers().filter(function(x) { return x.code === c; })[0];
    if (!v) throw new Error("השובר לא נמצא");
    if (cancelled && voucherStatus(v, getBookings(), voucherToday()).status === "redeemed")
      throw new Error("השובר כבר מומש — קודם צריך להסיר אותו מההזמנה");
    v.cancelled = cancelled;
    writeVoucherRow(voucherRowNumber(c), v);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

// מחיקה סופית — רק לשובר מבוטל או שפג, ורק כשאין הזמנה פעילה שמשתמשת בו.
function deleteVoucher(code) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error("הגיליון תפוס — נסו שוב");
  try {
    const c = voucherNormalizeCode(code);
    const v = readVouchers().filter(function(x) { return x.code === c; })[0];
    if (!v) throw new Error("השובר לא נמצא");
    const status = voucherStatus(v, getBookings(), voucherToday()).status;
    if (status !== "cancelled" && status !== "expired")
      throw new Error("אפשר למחוק רק שובר מבוטל או שפג תוקפו");
    voucherSheet().deleteRow(voucherRowNumber(c));
    SpreadsheetApp.flush();
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

// תקופות חסומות ידניות: [{from,to,name}] — נשמרות בלשונית "תבניות" תחת voucher_periods
function voucherPeriods() {
  try {
    const a = JSON.parse(getTemplates().voucher_periods || "[]");
    return Array.isArray(a) ? a : [];
  } catch (e) { return []; }
}

function voucherPrices() {
  const out = { weekday: VOUCHER_DEFAULT_PRICES.weekday, weekend: VOUCHER_DEFAULT_PRICES.weekend, packageDeal: VOUCHER_DEFAULT_PRICES.packageDeal };
  try {
    const p = JSON.parse(getTemplates().shirat_prices || "{}");
    Object.keys(out).forEach(function(k) { if (Number(p[k]) > 0) out[k] = Number(p[k]); });
  } catch (e) {}
  return out;
}

// בדיקת שובר מול תאריכים. admin=false (הטופס הציבורי) — בלי שמות, טלפונים והערות.
function checkVoucher(req, admin) {
  const code = voucherNormalizeCode(req.code);
  const v = code ? readVouchers().filter(function(x) { return x.code === code; })[0] || null : null;
  const bookings = getBookings(), today = voucherToday();
  const res = voucherEvaluate(v, {
    checkin: req.checkin, checkout: req.checkout, total: req.total,
    bookingId: admin ? req.bookingId : ""
  }, { today: today, bookings: bookings, periods: voucherPeriods(), prices: voucherPrices() });
  res.found = !!v;
  if (v) {
    res.voucher = { code: v.code, type: v.type, nights: v.nights, amount: v.amount, title: v.title, dayType: v.dayType,
      includeHolidays: v.includeHolidays, expiresOn: v.expiresOn, expiryApplies: v.expiryApplies, maxDaysBefore: v.maxDaysBefore,
      status: voucherStatus(v, bookings, today).status };
    if (admin) { res.voucher.recipientName = v.recipientName; res.voucher.buyerName = v.buyerName; res.voucher.notes = v.notes; }
  }
  return res;
}

// מייל מעוצב עם השובר והברכה שנכתבה בלוח הניהול. POST בלבד (עם מפתח) — ברכה בעברית ארוכה מדי ל-URL.
// העיצוב זהה לשובר להדפסה (vouchers.js ← voucherHtml). Gmail לא טוען פונטים מהרשת, ולכן הראש
// (נוף, לוגו, "שובר מתנה" ב-Bona Nova) הוא תמונה מוכנה.
function buildVoucherEmail(v, message) {
  const nights = v.nights === 1 ? "לילה אחד" : v.nights === 2 ? "שני לילות" : v.nights + " לילות";
  const what = v.type === "amount" ? "שובר בשווי ₪" + v.amount : (v.type === "package" ? v.title + " · " : "") + nights + " לזוג";
  const days = v.dayType === "weekday" ? "אמצע שבוע (ראשון עד חמישי)" : v.dayType === "weekend" ? "סוף שבוע (חמישי עד מוצ\"ש)" : "כל ימות השבוע";
  const expiry = !v.expiresOn ? "ללא תאריך תפוגה"
    : "בתוקף " + (v.expiryApplies === "booking" ? "להזמנה" : v.expiryApplies === "both" ? "להזמנה ולאירוח" : "לאירוח") + " עד " + voucherShortDate(v.expiresOn);
  const d = v.maxDaysBefore;
  const span = d === 7 ? "שבוע" : d === 14 ? "שבועיים" : d === 30 ? "חודש" : d === 1 ? "יום אחד" : d + " ימים";
  const rows = (v.type === "amount" ? [] : [["לילות", nights]]).concat([
    ["ימים", days],
    ["חופשות וחגים", v.includeHolidays ? "כולל חופשות וחגים" : "לא כולל חופשות, חגים ובין הזמנים"],
    ["תוקף", expiry],
    ["מתי מזמינים", d > 0 ? "מימוש לכל היותר " + span + " לפני הכניסה" : "אפשר להזמין לכל תאריך עתידי"]
  ]);
  const sans = "font-family:Heebo,Arial,sans-serif;";
  const serif = "font-family:Bona Nova,Frank Ruhl Libre,David,Times New Roman,serif;font-weight:700;";
  const div = function(style, html) { return "<div style='" + sans + style + "'>" + html + "</div>"; };
  // אם הברכה כבר פונה בשם — לא חוזרים עליו ב"לכבוד"
  const showName = v.recipientName && String(message).indexOf(v.recipientName) === -1;
  const cell = "padding:10px 4px;border-top:1px solid #eadfc8;font-size:14px;" + sans;
  return "<!DOCTYPE html><html dir='rtl' lang='he'><head><meta charset='UTF-8'><meta name='viewport' content='width=device-width,initial-scale=1'></head>"
    + "<body style='margin:0;padding:0;background:#e9e4da;'>"
    + "<table dir='rtl' width='100%' cellpadding='0' cellspacing='0' style='background:#e9e4da;'><tr><td align='center' style='padding:16px 8px;'>"
    + "<table width='100%' cellpadding='0' cellspacing='0' style='max-width:620px;background:#fbf7ef;border-radius:18px;overflow:hidden;'>"
    + "<tr><td style='padding:0;background:#2c3323;'><img src='" + VOUCHER_HEAD_URL + "' alt='שובר מתנה — צימר שירת הציפורים, מיצד' width='620' style='display:block;width:100%;height:auto;color:#fbf7ef;font-size:24px;text-align:center;'></td></tr>"
    + "<tr><td style='padding:14px;'>"
    + "<div style='border:1.5px solid #d4b483;border-radius:12px;padding:22px 16px;text-align:center;color:#2a241c;'>"
    + (showName ? div("font-size:15px;color:#7a6a58;", "לכבוד") + "<div style='" + serif + "font-size:28px;margin:2px 0 10px;'>" + escHtml(v.recipientName) + "</div>" : "")
    + (message ? div("font-size:16px;line-height:1.7;color:#4a4034;margin:0 0 14px;", emojiToHtml(escHtml(message)).replace(/\n/g, "<br>")) : "")
    + "<div style='" + serif + "font-size:28px;color:#8a6420;margin:10px 0 16px;'>" + emojiToHtml(escHtml(what)) + "</div>"
    + "<table dir='rtl' width='100%' cellpadding='0' cellspacing='0'>"
    + rows.map(function(r) {
        return "<tr><td align='right' style='" + cell + "color:#7a6a58;white-space:nowrap;vertical-align:top;'>" + r[0] + "</td>"
          + "<td align='left' style='" + cell + "color:#2a241c;font-weight:700;padding-right:14px;'>" + escHtml(r[1]) + "</td></tr>";
      }).join("")
    + "</table>"
    + "<div dir='ltr' style='" + sans + "display:inline-block;margin:18px auto 10px;border:2px dashed #b8955a;border-radius:10px;background:#fff;padding:10px 20px;font-size:23px;font-weight:800;letter-spacing:2px;color:#2a241c;'>" + escHtml(v.code) + "</div>"
    + div("font-size:14px;font-weight:700;color:#2a241c;margin-bottom:8px;", "השובר אישי ואינו ניתן להעברה")
    + div("font-size:13px;color:#6a5e50;line-height:1.8;margin-bottom:12px;", "למימוש: בוחרים תאריכים ומזינים את הקוד")
    + "<a href='" + BOOKING_PAGE_URL + "' style='" + sans + "display:inline-block;background:#2c3323;color:#f3dcae;text-decoration:none;padding:12px 28px;border-radius:12px;font-size:15px;font-weight:700;'>לבחירת תאריכים והזמנה</a>"
    + div("font-size:13px;color:#6a5e50;margin-top:12px;", "או מתקשרים <span dir='ltr'>" + HOST_PHONE + "</span>")
    + "</div></td></tr>"
    + "<tr><td style='" + sans + "text-align:center;font-size:12px;color:#7a6a58;padding:2px 16px 18px;line-height:1.7;'>"
    + (v.type === "amount" ? "" : "השובר מכסה לינה לזוג. תוספת מיטה, יציאה ביום ראשון ותוספת בין הזמנים בתשלום נפרד.<br>")
    + "בכפוף לזמינות · נחל קדם 93, מיצד</td></tr>"
    + "</table></td></tr></table></body></html>";
}

// GmailApp משבש אימוג'י (תווים מחוץ ל-BMP) ל-���. בגוף ה-HTML ממירים לישות, ומהנושא מסירים.
function emojiToHtml(s) {
  return String(s).replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, function(c) { return "&#" + c.codePointAt(0) + ";"; });
}
function plainSubject(s) {
  return String(s || "").replace(/[\uD800-\uDFFF\u200D\uFE0F]/g, "").replace(/\s+/g, " ").trim().slice(0, 150);
}

function sendVoucherEmail(body) {
  const to = String(body.to || "").trim();
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(to)) throw new Error("כתובת המייל לא תקינה");
  const code = voucherNormalizeCode(body.code);
  const v = readVouchers().filter(function(x) { return x.code === code; })[0];
  if (!v) throw new Error("השובר לא נמצא");
  if (v.cancelled) throw new Error("השובר בוטל — לא נשלח");
  const subject = plainSubject(body.subject) || "שובר מתנה לצימר שירת הציפורים";
  sendMail(to, subject, buildVoucherEmail(v, String(body.message || "").trim().slice(0, 1500)));
  return { ok: true };
}

// חסימה שאי אפשר לעקוף, לפני כתיבת הזמנה מלוח הניהול. "" = מותר.
function voucherHardError(b) {
  if (!b.voucherCode || b.status === "cancelled") return "";
  const code = voucherNormalizeCode(b.voucherCode);
  const v = code ? readVouchers().filter(function(x) { return x.code === code; })[0] || null : null;
  const res = voucherEvaluate(v, { bookingId: b.id }, { today: voucherToday(), bookings: getBookings() });
  if (!res.hard) return "";
  return res.errors.filter(function(e) { return e.code !== "nodates" && e.code !== "expired"; })
    .map(function(e) { return e.msg; }).join(" ");
}

function getOrCreateSheet(name) {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  return ss.getSheetByName(name) || ss.insertSheet(name);
}

function getBookings() {
  const sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName(SHEET_NAME);
  const rows = sheet.getDataRange().getValues();
  if (rows.length <= 1) return [];
  const headers = rows[0];
  return rows.slice(1).map(function(r) {
    const obj = {};
    headers.forEach(function(h, i) {
      let val = r[i];
      if ((h === "checkin" || h === "checkout") && val instanceof Date) {
        val = val.getFullYear()+"-"+String(val.getMonth()+1).padStart(2,"0")+"-"+String(val.getDate()).padStart(2,"0");
      }
      obj[h] = val;
    });
    return obj;
  });
}

// מסנן כפילויות לפי id — שומר את המופע הראשון. מזהי הזמנה אמורים להיות ייחודיים (max+1),
// ולכן שני רשומות עם אותו id הן תמיד שכפול. רשומות ללא id נשמרות כמות שהן.
function dedupeById(bookings) {
  const seen = {};
  const unique = [];
  let dropped = 0;
  (bookings || []).forEach(function(b) {
    const id = (b && b.id !== undefined && b.id !== null && b.id !== "") ? String(b.id) : "";
    if (id) {
      if (seen[id]) { dropped++; return; }
      seen[id] = true;
    }
    unique.push(b);
  });
  if (dropped > 0) Logger.log("⚠ נמנעה כתיבת " + dropped + " הזמנות כפולות (id זהה)");
  return unique;
}

function saveAll(bookingsRaw) {
  const bookings = dedupeById(bookingsRaw);
  const sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName(SHEET_NAME);
  const headers = BOOKING_HEADERS;
  ensureBookingColumns(sheet);
  const before = sheet.getLastRow();

  // כתיבה אחת (setValues) במקום appendRow בלולאה. appendRow תלוי ב"שורה האחרונה"
  // שהגיליון מדווח עליה, ולכן ריקון שלא נכנס לתוקף מייצר שורות שרד — כך נוצרה
  // הכפילות של 18.8.2026. setValues כותב לטווח מפורש ולא תלוי במצב הקודם.
  const values = [headers].concat(bookings.map(function(b) {
    return headers.map(function(h) {
      if (h === "phone" && b[h]) return cellSafe(String(b[h]));
      return b[h] !== undefined && b[h] !== null ? cellSafe(b[h]) : "";
    });
  }));
  sheet.getRange(1, 1, values.length, headers.length).setValues(values);

  // ניקוי מפורש של כל שורה שנשארה מתחת לנתונים החדשים (אם הרשימה התקצרה).
  if (before > values.length) {
    sheet.getRange(values.length + 1, 1, before - values.length, headers.length).clearContent();
  }
  SpreadsheetApp.flush();
}

function addBooking(b) {
  const sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName(SHEET_NAME);
  const headers = BOOKING_HEADERS;
  ensureBookingColumns(sheet);
  if (sheet.getLastRow() === 0) sheet.appendRow(headers);
  sheet.appendRow(headers.map(function(h) {
    if (h === "phone" && b[h]) return cellSafe(String(b[h]));
    return b[h] !== undefined ? cellSafe(b[h]) : "";
  }));
}

// יציאה בשבת = יציאה במוצאי שבת ⇒ התאריך תפוס עד ראשון. זהה ל-effCheckout ב-booking.html.
function effCheckoutDs(co) {
  const p = String(co).split("-");
  const d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  if (d.getDay() !== 6) return String(co);
  d.setDate(d.getDate() + 1);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

// ⭐ (20.10.2026) בדיקת זמינות בשרת. קודם הבדיקה הייתה רק בדפדפן, ואם טעינת הזמינות נכשלה
// (הפניית /u/1/ אצל גולש עם כמה חשבונות גוגל) — הטופס איפשר להזמין תאריך תפוס.
function findDateConflict(b) {
  const ci = b.checkin, co = effCheckoutDs(b.checkout);
  const taken = getBookings().some(function(x) {
    if (x.status === "cancelled" || !x.checkin || !x.checkout) return false;
    return ci < effCheckoutDs(String(x.checkout)) && co > String(x.checkin);
  });
  if (taken) return "taken";
  const blocked = getBlocked().some(function(x) { return x.date >= b.checkin && x.date < b.checkout; });
  return blocked ? "blocked" : "";
}

// הזמנה מהטופס הציבורי: בדיקת זמינות + כתיבה תחת נעילה (מונע שתי הזמנות מקבילות לאותו תאריך),
// ואז מייל לבעלים מאותה ריצה — אם ההזמנה נשמרה, גם המייל נשלח (קודם זו הייתה קריאה נפרדת שנכשלה בשקט).
function addPublicBooking(b) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return { ok: false, reason: "busy" };
  try {
    if (findDateConflict(b)) b.notes = CONFLICT_MARK + " — להשיב לאורח. " + (b.notes || "");
    if (b.voucherCode) {
      const check = checkVoucher({ code: b.voucherCode, checkin: b.checkin, checkout: b.checkout, total: b.total }, false);
      if (!check.ok) return { ok: false, reason: "voucher", errors: check.errors };
      b.voucherCode = check.voucher.code;
      b.voucherValue = check.value;
      b.total = Math.max(0, (Number(b.total) || 0) - check.value);   // total = מה שנשאר לשלם
    }
    // (24.12.2026) מזהה מהדפדפן לא יכול להתנגש בהזמנה קיימת — מחיקה/עדכון לפי id היו פוגעים בה
    const used = {};
    getBookings().forEach(function(x) { used[String(x.id)] = 1; });
    while (used[String(b.id)]) b.id = Date.now() + Math.floor(Math.random() * 1000);
    addBooking(b);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  let emailSent = true;
  try {
    notifyOwner({ name: b.name, phone: b.phone, email: b.email || "לא הוזן", checkin: b.checkin,
      checkout: b.checkout, nights: b.nights, guests: b.guests, total: b.total,
      notes: (b.voucherCode ? "🎁 שובר מתנה " + b.voucherCode + " — כוסו ₪" + b.voucherValue + ". " : "") + (b.notes || ""), bookingId: b.id });
  } catch (err) {
    emailSent = false;
    Logger.log("addPublicBooking notify #" + b.id + ": " + err);
  }
  return { ok: true, id: b.id, emailSent: emailSent };
}

function getBlocked() {
  const sheet = getOrCreateSheet(BLOCKED_SHEET);
  const rows = sheet.getDataRange().getValues();
  if (rows.length <= 1) return [];
  return rows.slice(1).filter(hasValue).map(function(r) {
    let date = r[0];
    if (date instanceof Date) {
      date = date.getFullYear()+"-"+String(date.getMonth()+1).padStart(2,"0")+"-"+String(date.getDate()).padStart(2,"0");
    }
    return {date: String(date), note: r[1]||""};
  });
}

// ⭐ כתיבה בטוחה ללשונית (12.9.2026). מחליף את הדפוס clearContents + appendRow בלולאה,
// שהוא בדיוק מה שגרם לאירוע 18.8.2026: clearContents לא נכנס לתוקף מיד, ולכן appendRow
// ממשיך לכתוב אחרי השורה האחרונה הישנה — נוצרות שורות ריקות בראש והנתונים נדחפים למטה
// (או שנשארות שורות שרד בסוף). כאן: setValues לטווח מפורש + ניקוי מפורש של הזנב + flush.
function writeSheet(sheet, headers, rows) {
  const before = sheet.getLastRow();
  const values = [headers].concat(rows.map(function(r) { return r.map(cellSafe); }));
  sheet.getRange(1, 1, values.length, headers.length).setValues(values);
  if (before > values.length) {
    sheet.getRange(values.length + 1, 1, before - values.length, sheet.getLastColumn() || headers.length).clearContent();
  }
  SpreadsheetApp.flush();
}

// שורה ריקה = אין בה שום ערך. מסננים בקריאה כדי ששורות שרד מתקלות ישנות לא יוצגו כרשומות ריקות.
function hasValue(r) {
  for (let i = 0; i < r.length; i++) if (String(r[i] === null || r[i] === undefined ? "" : r[i]).trim() !== "") return true;
  return false;
}

function saveBlocked(blocked) {
  writeSheet(getOrCreateSheet(BLOCKED_SHEET), ["date","note"],
    blocked.map(function(b) { return [b.date, b.note||""]; }));
}

function getExpenses() {
  const sheet = getOrCreateSheet(EXPENSES_SHEET);
  const rows = sheet.getDataRange().getValues();
  if (rows.length <= 1) return [];
  return rows.slice(1).filter(hasValue).map(function(r) {
    let date = r[0];
    if (date instanceof Date) {
      date = date.getFullYear()+"-"+String(date.getMonth()+1).padStart(2,"0")+"-"+String(date.getDate()).padStart(2,"0");
    }
    return {date: String(date), desc: r[1]||"", amount: Number(r[2]||0)};
  });
}

function saveExpenses(expenses) {
  writeSheet(getOrCreateSheet(EXPENSES_SHEET), ["date","desc","amount"],
    expenses.map(function(e) { return [e.date, e.desc, e.amount]; }));
}

function getManualGuests() {
  const sheet = getOrCreateSheet(GUESTS_SHEET);
  const rows = sheet.getDataRange().getValues();
  if (rows.length <= 1) return [];
  const headers = rows[0];
  return rows.slice(1).filter(hasValue).map(function(r) {
    const obj = {};
    headers.forEach(function(h, i) { obj[h] = r[i] !== undefined ? r[i] : ""; });
    return obj;
  });
}

function saveManualGuests(guests) {
  const headers = ["name","phone","email","rating","notes"];
  writeSheet(getOrCreateSheet(GUESTS_SHEET), headers, guests.map(function(g) {
    return headers.map(function(h) {
      if (h === "phone" && g[h]) return String(g[h]);
      return g[h] !== undefined ? g[h] : "";
    });
  }));
}

function getTemplates() {
  const sheet = getOrCreateSheet(TEMPLATES_SHEET);
  const rows = sheet.getDataRange().getValues();
  const result = {};
  rows.forEach(function(r) { if (r[0] && r[1] !== undefined) result[r[0]] = r[1]; });
  return result;
}

function saveTemplate(key, value) {
  const sheet = getOrCreateSheet(TEMPLATES_SHEET);
  const rows = sheet.getDataRange().getValues();
  for (let i = 0; i < rows.length; i++) {
    if (rows[i][0] === key) { sheet.getRange(i+1, 2).setValue(cellSafe(value)); return; }
  }
  sheet.appendRow([cellSafe(key), cellSafe(value)]);
}

const LEADS_SHEET = "מתעניינים";

function saveLeads(leads) {
  writeSheet(getOrCreateSheet(LEADS_SHEET), ["email","phone","date"], leads.map(function(l) {
    return [l.email||"", l.phone ? String(l.phone) : "", l.date||""];
  }));
}

function getLeads() {
  const sheet = getOrCreateSheet(LEADS_SHEET);
  const rows = sheet.getDataRange().getValues();
  if (rows.length <= 1) return [];
  return rows.slice(1).filter(hasValue).map(function(r) {
    return {email: r[0]||"", phone: r[1]||"", date: r[2]||""};
  });
}

const TRASH_SHEET = "סל מחזור";

function saveTrash(items) {
  writeSheet(getOrCreateSheet(TRASH_SHEET),
    ["סוג","שם","מייל","טלפון","תאריך כניסה","תאריך יציאה","סטטוס","תאריך מחיקה","נתונים מלאים"],
    items.map(function(item) {
      return [
        item._type==="booking"?"הזמנה":"מתעניין",
        item.name||"",
        item.email||"",
        item.phone ? String(item.phone) : "",
        item.checkin||"",
        item.checkout||"",
        item.status||"",
        item._deletedAt||"",
        JSON.stringify(item)
      ];
    }));
}

function getTrash() {
  const sheet = getOrCreateSheet(TRASH_SHEET);
  const rows = sheet.getDataRange().getValues();
  if (rows.length <= 1) return [];
  return rows.slice(1).filter(hasValue).map(function(r) {
    try {
      return JSON.parse(r[8]||"{}");
    } catch(e) {
      return {name:r[1]||"",email:r[2]||"",phone:r[3]||"",_type:r[0]==="הזמנה"?"booking":r[0]==="אורח"?"guest":"lead",_deletedAt:r[7]||""};
    }
  }).filter(function(x){ return x && Object.keys(x).length > 0; });
}

function notifyOwner(d) {
  var fd = function(ds) {
    if (!ds) return "";
    var dt = new Date(ds);
    return dt.getDate() + "." + (dt.getMonth()+1) + "." + dt.getFullYear();
  };
  var html = wrap(
    hdr("&#x1F514; בקשת הזמנה חדשה!")
    + "<tr><td style='padding:28px 24px;font-family:Arial,sans-serif;'>"
    + "<p style='font-size:16px;color:#222;margin:0 0 16px;line-height:1.8;'>התקבלה בקשת הזמנה חדשה דרך אתר הבוקינג:</p>"
    + bx(
        "<p style='margin:0 0 8px;font-size:15px;font-weight:700;color:#1a1a2e;font-family:Arial,sans-serif;'>" + escHtml(d.name||"") + "</p>"
        + "<p style='margin:0 0 6px;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x1F4DE; " + escHtml(d.phone||"") + "</p>"
        + "<p style='margin:0;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x2709; " + escHtml(d.email||"לא הוזן") + "</p>",
        "#1565c0"
      )
    + bx(
        "<p style='margin:0 0 8px;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x1F4C5; כניסה: <strong>" + fd(d.checkin) + "</strong> | יציאה: <strong>" + fd(d.checkout) + "</strong></p>"
        + "<p style='margin:0 0 8px;font-size:13px;color:#8a6a3a;font-family:Arial,sans-serif;'>" + hebDateStr(d.checkin) + " &ndash; " + hebDateStr(d.checkout) + (stayShabbatLine(d.checkin, d.checkout) ? " | &#x1F56F; " + stayShabbatLine(d.checkin, d.checkout) : "") + "</p>"
        + "<p style='margin:0 0 8px;font-size:14px;color:#444;font-family:Arial,sans-serif;'>&#x1F319; לילות: <strong>" + (d.nights||"") + "</strong> | אורחים: <strong>" + (d.guests||"") + "</strong></p>"
        + "<p style='margin:0;font-size:15px;color:#2d5a27;font-weight:700;font-family:Arial,sans-serif;'>&#x20AA;" + Number(d.total||0).toLocaleString() + " סהכ</p>",
        "#5a9e4f"
      )
    + (d.notes ? bx("<p style='margin:0;font-size:14px;color:#444;font-family:Arial,sans-serif;'><strong>הערות:</strong> " + escHtml(d.notes) + "</p>", "#c8860a") : "")
    + "<p style='margin:0 0 10px;font-size:14px;color:#666;font-family:Arial,sans-serif;'>לאישור ההזמנה:</p>"
    + "<a href='https://shirat-hatziporim.github.io/shirat-hatziporim/shirat-hatziporim.html' style='display:inline-block;background:#1a1a2e;color:#fff;text-decoration:none;padding:10px 20px;border-radius:6px;font-size:14px;font-weight:700;font-family:Arial,sans-serif;'>&#x1F4CB; פתח מערכת ההזמנות</a>"
    + "</td></tr>"
    + ftr()
  );
  GmailApp.sendEmail(FROM_EMAIL, "בקשת הזמנה חדשה — " + (d.name||"") + " | " + fd(d.checkin), "", {
    htmlBody: html,
    name: "אתר הבוקינג"
  });
}

function dailyBackup() {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  const backupName = "גיבוי שירת הציפורים - " + Utilities.formatDate(new Date(), "Asia/Jerusalem", "dd.MM.yyyy HH:mm");

  const backup = SpreadsheetApp.create(backupName);
  const sheets = ss.getSheets();
  const defaultSheet = backup.getSheets()[0];

  sheets.forEach(function(sheet) {
    const newSheet = sheet.copyTo(backup);
    newSheet.setName("_" + sheet.getName());
  });

  backup.deleteSheet(defaultSheet);

  backup.getSheets().forEach(function(sheet) {
    if (sheet.getName().indexOf("_") === 0) {
      sheet.setName(sheet.getName().substring(1));
    }
  });

  const backupFile = DriveApp.getFileById(backup.getId());

  const folders = DriveApp.getFoldersByName("גיבויים - שירת הציפורים");
  const folder = folders.hasNext() ? folders.next() : DriveApp.createFolder("גיבויים - שירת הציפורים");

  folder.addFile(backupFile);
  DriveApp.getRootFolder().removeFile(backupFile);

  const files = folder.getFiles();
  const allFiles = [];
  while (files.hasNext()) {
    allFiles.push(files.next());
  }
  allFiles.sort(function(a, b) { return b.getDateCreated() - a.getDateCreated(); });
  if (allFiles.length > 30) {
    allFiles.slice(30).forEach(function(f) { f.setTrashed(true); });
  }

  Logger.log("גיבוי נוצר בהצלחה: " + backupName);
}

function createBackupTrigger() {
  ScriptApp.getProjectTriggers().forEach(function(t) {
    if (t.getHandlerFunction() === "dailyBackup") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("dailyBackup")
    .timeBased()
    .everyDays(1)
    .atHour(2)
    .create();
  noteTrigger("_trigger_backup", "DAILY 02:00");
  Logger.log("טריגר גיבוי יומי נוצר בהצלחה ✅");
}
