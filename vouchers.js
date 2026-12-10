// 🎁 שוברי מתנה — מסך הניהול, ההדפסה, ושדה השובר בטופס ההזמנה.
// כללי ההתאמה (תוקף, לילות, ימים, חגים) נמצאים רק בשרת (Code.gs ← voucherEvaluate). כאן רק מציגים.
(function () {
  "use strict";
  var R = window.React;
  var h = R.createElement;
  var useState = R.useState, useEffect = R.useEffect, useRef = R.useRef;
  var BOOKING_URL = "https://shirat-hatziporim.github.io/shirat-hatziporim/booking.html";
  var NO_TRANSFER = "השובר אישי ואינו ניתן להעברה";

  // המפתח מצורף לבקשה אוטומטית ע"י ה-hook שבראש shirat-hatziporim.html
  function call(params, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var cb = "cb_v_" + Math.random().toString(36).slice(2);
      var s = document.createElement("script");
      var done = false;
      function finish(err, data) {
        if (done) return;
        done = true;
        delete window[cb];
        s.remove();
        if (err) reject(err);
        else if (data && data.error) reject(new Error(data.error));
        else resolve(data);
      }
      window[cb] = function (d) { finish(null, d); };
      s.onerror = function () { finish(new Error("אין תקשורת עם השרת")); };
      setTimeout(function () { finish(new Error("השרת לא הגיב בזמן")); }, timeoutMs || 30000);
      var qs = Object.keys(params).map(function (k) { return k + "=" + encodeURIComponent(params[k]); }).join("&");
      s.src = window.SCRIPT_URL + "?" + qs + "&callback=" + cb + "&t=" + Date.now() + "&authuser=0";
      document.head.appendChild(s);
    });
  }

  function normCode(code) {
    var s = String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (s.indexOf("SH") === 0) s = s.slice(2);
    return s.length === 8 ? "SH-" + s.slice(0, 4) + "-" + s.slice(4) : "";
  }
  function date(ds) { if (!ds) return ""; var p = ds.split("-"); return Number(p[2]) + "." + Number(p[1]) + "." + p[0]; }
  function money(n) { return "₪" + Number(n || 0).toLocaleString("he-IL"); }
  function nightsText(n) { return n === 1 ? "לילה אחד" : n === 2 ? "שני לילות" : n + " לילות"; }
  function whatText(v) {
    if (v.type === "amount") return "שובר בשווי " + money(v.amount);
    if (v.type === "package") return v.title + " · " + nightsText(v.nights) + " לזוג";
    return nightsText(v.nights) + " לזוג";
  }
  function daysText(v) {
    return v.dayType === "weekday" ? "אמצע שבוע (ראשון עד חמישי)" : v.dayType === "weekend" ? "סוף שבוע (חמישי עד מוצ\"ש)" : "כל ימות השבוע";
  }
  function holidaysText(v) { return v.includeHolidays ? "כולל חופשות וחגים" : "לא כולל חופשות, חגים ובין הזמנים"; }
  function expiryText(v) {
    if (!v.expiresOn) return "ללא תאריך תפוגה";
    var what = v.expiryApplies === "booking" ? "להזמנה עד " : v.expiryApplies === "both" ? "להזמנה ולאירוח עד " : "לאירוח עד ";
    return "בתוקף " + what + date(v.expiresOn);
  }
  function advanceText(v) {
    var d = Number(v.maxDaysBefore) || 0;
    if (!d) return "אפשר להזמין לכל תאריך עתידי";
    var span = d === 7 ? "שבוע" : d === 14 ? "שבועיים" : d === 30 ? "חודש" : d === 1 ? "יום אחד" : d + " ימים";
    return "מימוש לכל היותר " + span + " לפני הכניסה";
  }
  var STATUS = {
    active: { label: "פעיל", bg: "#e8f5e9", c: "#2e7d32" },
    reserved: { label: "שמור להזמנה ממתינה", bg: "#e3f2fd", c: "#1565c0" },
    redeemed: { label: "מומש", bg: "#ede7f6", c: "#6a1b9a" },
    expired: { label: "פג תוקף", bg: "#fff3e0", c: "#e65100" },
    cancelled: { label: "מבוטל", bg: "#fce4ec", c: "#c62828" }
  };

  var font = "'Heebo',sans-serif";
  var inputStyle = { width: "100%", padding: "9px 12px", borderRadius: 10, border: "1.5px solid #e0d8cc", background: "#fdfaf6", fontSize: "1rem", fontFamily: font, color: "#1a1a2e" };
  function btn(bg, c, extra) {
    return Object.assign({ minHeight: 40, padding: "8px 16px", borderRadius: 10, border: "none", background: bg, color: c, fontFamily: font, fontWeight: 700, fontSize: 14, cursor: "pointer" }, extra || {});
  }
  function badge(status) {
    var s = STATUS[status] || STATUS.active;
    return h("span", { style: { background: s.bg, color: s.c, borderRadius: 20, padding: "3px 10px", fontSize: 12, fontWeight: 700, whiteSpace: "nowrap" } }, s.label);
  }
  function field(label, control) {
    return h("label", { style: { display: "block", marginBottom: 12 } },
      h("span", { style: { display: "block", fontSize: 12, color: "#7a6a58", marginBottom: 4, fontWeight: 600 } }, label), control);
  }
  function choice(options, value, onChange) {
    return h("div", { style: { display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 } }, options.map(function (o) {
      var on = value === o[0];
      return h("button", { key: String(o[0]), type: "button", "aria-pressed": on, onClick: function () { onChange(o[0]); },
        style: btn(on ? "#1a1a2e" : "#f0eee8", on ? "#fff" : "#5a4e40", { flex: "1 1 auto" }) }, o[1]);
    }));
  }
  function modal(title, onClose, children) {
    return h("div", { style: { position: "fixed", inset: 0, background: "rgba(20,20,35,.55)", zIndex: 150, display: "flex", alignItems: "center", justifyContent: "center" } },
      h("div", { role: "dialog", "aria-modal": true, "aria-label": title, style: { background: "#fff", borderRadius: 20, width: "min(560px,96vw)", maxHeight: "90vh", overflowY: "auto", direction: "rtl", padding: "18px 20px", fontFamily: font } },
        h("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 } },
          h("h2", { style: { fontSize: 18, color: "#1a1a2e" } }, title),
          h("button", { type: "button", "aria-label": "סגירה", onClick: onClose, style: btn("none", "#888", { fontSize: 22, minWidth: 40 }) }, "✕")),
        children));
  }

  // ── תצוגת שובר להדפסה / שמירה כ-PDF ──
  function esc(s) {
    return String(s || "").replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; });
  }
  function voucherHtml(v) {
    var logo = new URL("icon-512.png", window.location.href).href;
    var view = new URL("voucher-view-2.jpg", window.location.href).href;
    var row = function (k, val) { return "<div class='row'><span>" + k + "</span><strong>" + esc(val) + "</strong></div>"; };
    return "<!DOCTYPE html><html lang='he' dir='rtl'><head><meta charset='UTF-8'><meta name='viewport' content='width=device-width,initial-scale=1'>"
      + "<title>שובר מתנה " + esc(v.code) + "</title>"
      + "<link href='https://fonts.googleapis.com/css2?family=Bona+Nova:wght@700&family=Heebo:wght@400;500;700;800&display=swap' rel='stylesheet'>"
      + "<style>"
      + "@page{size:A4;margin:10mm}"
      + "*{margin:0;padding:0;box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}"
      + "body{font-family:Heebo,Arial,sans-serif;background:#e9e4da;color:#2a241c;padding:16px}"
      + ".v{max-width:620px;margin:0 auto;background:#fbf7ef;border-radius:18px;overflow:hidden;box-shadow:0 10px 40px rgba(0,0,0,.18)}"
      // ההצללה חזקה יותר למטה, מאחורי הכיתוב; למעלה הנוף נשאר בהיר. הצבע בשכבה האחרונה בלבד.
      + ".head{background:linear-gradient(180deg,rgba(20,22,16,.15) 0%,rgba(20,22,16,.35) 45%,rgba(20,22,16,.82) 100%),url('" + esc(view) + "') center/cover no-repeat,#2c3323;color:#fbf7ef;text-align:center;padding:26px 20px 22px;text-shadow:0 1px 8px rgba(0,0,0,.7)}"
      + ".head img{width:92px;height:92px;border-radius:50%;object-fit:cover;border:2px solid #d4b483}"
      + ".brand{font-size:15px;font-weight:700;color:#f3dcae;margin-top:10px;letter-spacing:1px}"
      + "h1{font-family:'Bona Nova',Heebo,serif;font-size:44px;margin-top:4px}"
      + ".body{margin:14px;border:1.5px solid #d4b483;border-radius:12px;padding:22px 20px;text-align:center}"
      + ".to{font-size:15px;color:#7a6a58}.name{font-family:'Bona Nova',Heebo,serif;font-size:28px;margin:2px 0 10px;overflow-wrap:anywhere}"
      + ".ded{font-size:16px;line-height:1.7;color:#4a4034;margin:0 auto 14px;max-width:440px;white-space:pre-wrap;overflow-wrap:anywhere}"
      + ".what{font-size:24px;font-weight:800;color:#8a6420;margin:8px 0 14px}"
      + ".row{display:flex;justify-content:space-between;gap:12px;padding:9px 4px;border-top:1px solid #eadfc8;font-size:14px;text-align:right}"
      + ".row span{color:#7a6a58;flex-shrink:0}.row strong{text-align:left}"
      + ".code{margin:16px auto 6px;display:inline-block;border:2px dashed #b8955a;border-radius:10px;padding:10px 22px;font-size:24px;font-weight:800;letter-spacing:2px;direction:ltr;background:#fff}"
      + ".personal{font-size:14px;font-weight:700;color:#2a241c;margin-top:2px}"
      + ".how{font-size:13px;color:#6a5e50;line-height:1.8;margin-top:8px}.how a{color:#6a4e18;overflow-wrap:anywhere}"
      + ".foot{text-align:center;font-size:12px;color:#7a6a58;padding:4px 16px 18px;line-height:1.7}"
      + ".bar{max-width:620px;margin:0 auto 12px;display:flex;gap:8px;justify-content:center}"
      + ".bar button{font:700 15px Heebo,Arial,sans-serif;padding:11px 22px;border:0;border-radius:10px;background:#1a1a2e;color:#fff;cursor:pointer}"
      + "@media print{body{background:#fff;padding:0}.bar{display:none}.v{box-shadow:none}}"
      + "</style></head><body>"
      + "<div class='bar'><button onclick='window.print()'>🖨 הדפסה / שמירה כ-PDF</button></div>"
      + "<div class='v'><div class='head'><img src='" + esc(logo) + "' alt='לוגו צימר שירת הציפורים'>"
      + "<div class='brand'>צימר שירת הציפורים · מיצד</div><h1>שובר מתנה</h1></div>"
      + "<div class='body'>"
      + (v.recipientName ? "<div class='to'>לכבוד</div><div class='name'>" + esc(v.recipientName) + "</div>" : "")
      + (v.dedication ? "<p class='ded'>" + esc(v.dedication) + "</p>" : "")
      + (v.buyerName ? "<div class='to'>באהבה, " + esc(v.buyerName) + "</div>" : "")
      + "<div class='what'>" + esc(whatText(v)) + "</div>"
      + (v.type === "amount" ? "" : row("לילות", nightsText(v.nights)))
      + row("ימים", daysText(v))
      + row("חופשות וחגים", holidaysText(v))
      + row("תוקף", expiryText(v))
      + row("מתי מזמינים", advanceText(v))
      + "<div class='code'>" + esc(v.code) + "</div>"
      + "<div class='personal'>" + NO_TRANSFER + "</div>"
      + "<p class='how'>למימוש: בוחרים תאריכים ומזינים את הקוד<br><a href='" + BOOKING_URL + "'>" + BOOKING_URL + "</a><br>או מתקשרים <bdi dir='ltr'>050-4103353</bdi></p>"
      + "</div><p class='foot'>"
      + (v.type === "amount" ? "" : "השובר מכסה לינה לזוג. תוספת מיטה, יציאה ביום ראשון ותוספת בין הזמנים בתשלום נפרד.<br>")
      + "בכפוף לזמינות · נחל קדם 93, מיצד</p></div></body></html>";
  }
  function printVoucher(v) {
    var w = window.open("", "_blank");
    if (!w) { alert("הדפדפן חסם את החלון. אפשרו חלונות קופצים ונסו שוב."); return; }
    w.document.write(voucherHtml(v));
    w.document.close();
  }
  // ── השובר המעוצב כתמונה, לשליחה בוואטסאפ ──
  // אותו מבנה כמו voucherHtml, מצויר על canvas. הראש (נוף, לוגו, כותרת) הוא התמונה של המייל.
  var fontsReady;
  function loadFonts() {
    if (fontsReady) return fontsReady;
    fontsReady = new Promise(function (resolve) {
      var l = document.createElement("link");
      l.rel = "stylesheet";
      l.href = "https://fonts.googleapis.com/css2?family=Bona+Nova:wght@700&family=Heebo:wght@400;700;800&display=swap";
      l.onload = l.onerror = resolve;
      setTimeout(resolve, 4000);
      document.head.appendChild(l);
    }).then(function () {
      return Promise.all(["700 56px 'Bona Nova'", "400 30px Heebo", "700 30px Heebo", "800 48px Heebo"].map(function (f) {
        return document.fonts.load(f, "שובר SH123").catch(function () {});
      }));
    });
    return fontsReady;
  }
  function loadImage(src) {
    return new Promise(function (resolve, reject) {
      var i = new Image();
      i.onload = function () { resolve(i); };
      i.onerror = function () { reject(new Error("תמונת השובר לא נטענה")); };
      i.src = src;
    });
  }
  function voucherImage(v) {
    return Promise.all([loadImage("voucher-email-head.jpg"), loadFonts()]).then(function (r) {
      var head = r[0], W = 1240, MID = W / 2;
      var top = Math.round(head.height * W / head.width);
      var c = document.createElement("canvas");
      c.width = W; c.height = 4000;
      var x = c.getContext("2d");
      x.fillStyle = "#fbf7ef"; x.fillRect(0, 0, W, c.height);
      x.drawImage(head, 0, 0, W, top);
      x.textBaseline = "top"; x.direction = "rtl";
      var y = top + 72;
      var SERIF = "'Bona Nova',Heebo,serif", SANS = "Heebo,Arial,sans-serif";
      // טקסט ממורכז עם שבירת שורות
      function para(text, font, color, lineHeight, gap) {
        x.font = font; x.fillStyle = color; x.textAlign = "center";
        String(text).split("\n").forEach(function (part) {
          var line = "";
          part.split(" ").forEach(function (word) {
            var next = line ? line + " " + word : word;
            if (line && x.measureText(next).width > 1040) { x.fillText(line, MID, y); y += lineHeight; line = word; }
            else line = next;
          });
          x.fillText(line, MID, y); y += lineHeight;
        });
        y += gap || 0;
      }
      if (v.recipientName) {
        para("לכבוד", "400 30px " + SANS, "#7a6a58", 44);
        para(v.recipientName, "700 56px " + SERIF, "#2a241c", 68, 16);
      }
      if (v.dedication) para(v.dedication, "400 32px " + SANS, "#4a4034", 52, 20);
      if (v.buyerName) para("באהבה, " + v.buyerName, "400 30px " + SANS, "#7a6a58", 44);
      y += 12;
      para(whatText(v), "800 50px " + SANS, "#8a6420", 66, 24);
      var rows = (v.type === "amount" ? [] : [["לילות", nightsText(v.nights)]]).concat([
        ["ימים", daysText(v)], ["חופשות וחגים", holidaysText(v)], ["תוקף", expiryText(v)], ["מתי מזמינים", advanceText(v)]]);
      rows.forEach(function (row) {
        x.fillStyle = "#eadfc8"; x.fillRect(80, y, W - 160, 2);
        x.font = "400 30px " + SANS; x.fillStyle = "#7a6a58"; x.textAlign = "right"; x.fillText(row[0], W - 88, y + 22);
        x.font = "700 30px " + SANS; x.fillStyle = "#2a241c"; x.textAlign = "left"; x.fillText(row[1], 88, y + 22);
        y += 80;
      });
      y += 36;
      x.direction = "ltr"; x.textAlign = "center"; x.font = "800 50px " + SANS;
      var boxW = x.measureText(v.code).width + 100;
      x.fillStyle = "#fff"; x.fillRect(MID - boxW / 2, y, boxW, 104);
      x.strokeStyle = "#b8955a"; x.lineWidth = 4; x.setLineDash([14, 10]); x.strokeRect(MID - boxW / 2, y, boxW, 104); x.setLineDash([]);
      x.fillStyle = "#2a241c"; x.fillText(v.code, MID, y + 30);
      x.direction = "rtl";
      y += 136;
      para(NO_TRANSFER, "700 30px " + SANS, "#2a241c", 46, 10);
      para("למימוש: בוחרים תאריכים ומזינים את הקוד", "400 28px " + SANS, "#6a5e50", 46);
      para("או מתקשרים \u2066050-4103353\u2069", "400 28px " + SANS, "#6a5e50", 46, 28);
      x.strokeStyle = "#d4b483"; x.lineWidth = 3; x.strokeRect(28, top + 28, W - 56, y - top - 28);
      y += 30;
      if (v.type !== "amount") para("השובר מכסה לינה לזוג. תוספת מיטה, יציאה ביום ראשון ותוספת בין הזמנים בתשלום נפרד.", "400 24px " + SANS, "#7a6a58", 38);
      para("בכפוף לזמינות · נחל קדם 93, מיצד", "400 24px " + SANS, "#7a6a58", 38, 30);
      var out = document.createElement("canvas");
      out.width = W; out.height = y;
      out.getContext("2d").drawImage(c, 0, 0);
      return new Promise(function (resolve, reject) {
        out.toBlob(function (b) {
          if (b) resolve(new File([b], "shovar-" + v.code + ".png", { type: "image/png" }));
          else reject(new Error("יצירת התמונה נכשלה"));
        }, "image/png");
      });
    });
  }

  // פרטי השובר שמצורפים להודעת הוואטסאפ מתחת לברכה
  function detailsText(v) {
    return "🎁 שובר מתנה — צימר שירת הציפורים, מיצד\n" + whatText(v) + "\n" + daysText(v) + "\n" + holidaysText(v) + "\n" + expiryText(v) + "\n" + advanceText(v) + "\n" + NO_TRANSFER
      + "\n\nקוד השובר: " + v.code + "\nלהזמנה: " + BOOKING_URL;
  }

  // ── חלון שליחה: וואטסאפ או מייל, עם ברכה מוכנה או טקסט חופשי ──
  var GREETINGS = [
    ["gift", "מתנה", "קיבלתם מתנה! חופשה רגועה ומפנקת בצימר שירת הציפורים. תיהנו ותנוחו."],
    ["mazal", "מזל טוב", "מזל טוב! באהבה רבה, מתנה קטנה כדי שתוכלו לנוח, להתחדש ולהתפנק."],
    ["anniversary", "יום נישואין", "מזל טוב ליום הנישואין! שתזכו לעוד שנים רבות של אושר ושמחה יחד."],
    ["birth", "אחרי לידה", "מזל טוב להולדת התינוק! מגיעה לכם מנוחה אמיתית, להתאושש ולאגור כוחות."],
    ["thanks", "תודה", "תודה מכל הלב! רצינו להעניק לכם כמה רגעים של שקט ופינוק."],
    ["own", "טקסט משלי", ""]
  ];
  function greetingText(v, id) {
    if (id === "own") return "";
    var body = id === "dedication" ? v.dedication : GREETINGS.filter(function (g) { return g[0] === id; })[0][2];
    return (v.recipientName ? "שלום " + v.recipientName + ",\n" : "") + body + (v.buyerName ? "\nבאהבה, " + v.buyerName : "");
  }
  function waNumber(p) {
    var d = String(p || "").replace(/\D/g, "");
    if (!d) return "";
    if (d.indexOf("00") === 0) d = d.slice(2);
    if (d.indexOf("972") === 0) d = d.slice(3);
    return "972" + d.replace(/^0+/, "");
  }
  // POST ולא JSONP: ברכה בעברית ארוכה מדי לכתובת URL (כמו בשליחת קבצים למתעניינים)
  function post(payload) {
    return fetch(window.SCRIPT_URL, { method: "POST", body: JSON.stringify(Object.assign({ key: window.getAdminKey() }, payload)) })
      .then(function (r) { return r.json(); }, function () { throw new Error("אין תקשורת עם השרת"); })
      .then(function (d) { if (!d || !d.ok) throw new Error((d && d.error) || "השליחה נכשלה"); return d; });
  }

  function SendVoucher(props) {
    var v = props.voucher;
    var chS = useState("whatsapp"), channel = chS[0], setChannel = chS[1];
    var first = v.dedication ? "dedication" : "gift";
    var grS = useState(first), greeting = grS[0], setGreeting = grS[1];
    var msgS = useState(function () { return greetingText(v, first); }), message = msgS[0], setMessage = msgS[1];
    var phS = useState(""), phone = phS[0], setPhone = phS[1];
    var emS = useState(""), email = emS[0], setEmail = emS[1];
    var sjS = useState("קיבלתם שובר מתנה לצימר שירת הציפורים"), subject = sjS[0], setSubject = sjS[1];
    var stS = useState({ text: "", bad: false }), status = stS[0], setStatus = stS[1];
    var busyS = useState(false), busy = busyS[0], setBusy = busyS[1];

    // התמונה מוכנה מראש: שיתוף מותר רק מיד אחרי לחיצה, ואין זמן ליצור אותה אז
    var imgS = useState(null), image = imgS[0], setImage = imgS[1]; // null = בהכנה, false = נכשל
    useEffect(function () { voucherImage(v).then(setImage, function () { setImage(false); }); }, []);
    var touch = !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);

    function pick(id) { setGreeting(id); setMessage(greetingText(v, id)); }
    function openWa(text) {
      var n = waNumber(phone);
      window.open("https://api.whatsapp.com/send?" + (n ? "phone=" + n + "&" : "") + "text=" + encodeURIComponent(text), "_blank");
    }
    function greetingPrefix() { return message.trim() ? message.trim() + "\n\n" : ""; }
    function sendWa() { openWa(greetingPrefix() + detailsText(v)); }
    function download(caption) {
      var a = document.createElement("a");
      a.href = URL.createObjectURL(image); a.download = image.name;
      document.body.appendChild(a); a.click(); a.remove();
      openWa(caption);
      setStatus({ text: "התמונה של השובר ירדה למכשיר. צרפו אותה לשיחה בוואטסאפ.", bad: false });
    }
    // בטלפון: חלון השיתוף שולח תמונה + טקסט. במחשב: מעתיקים את התמונה ומדביקים בשיחה.
    function sendImage() {
      var caption = greetingPrefix() + "קוד השובר: " + v.code + "\nלהזמנה: " + BOOKING_URL;
      setStatus({ text: "", bad: false });
      if (touch && navigator.canShare && navigator.canShare({ files: [image] })) {
        navigator.share({ files: [image], text: caption })
          .catch(function (e) { if (e.name !== "AbortError") download(caption); });
      } else if (!touch && navigator.clipboard && window.ClipboardItem) {
        navigator.clipboard.write([new window.ClipboardItem({ "image/png": image })]).then(function () {
          openWa(caption);
          setStatus({ text: "✅ התמונה הועתקה. בשיחה בוואטסאפ לוחצים Ctrl+V ואז \"שלח\".", bad: false });
        }, function () { download(caption); });
      } else download(caption);
    }
    function sendEmail() {
      var to = email.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) { setStatus({ text: "כתבו כתובת מייל תקינה", bad: true }); return; }
      setBusy(true); setStatus({ text: "שולח…", bad: false });
      post({ action: "sendVoucherEmail", code: v.code, to: to, subject: subject, message: message })
        .then(function () { setStatus({ text: "✅ המייל נשלח אל " + to, bad: false }); })
        .catch(function (e) { setStatus({ text: "❌ לא נשלח: " + e.message, bad: true }); })
        .then(function () { setBusy(false); });
    }
    var options = (v.dedication ? [["dedication", "ההקדשה מהשובר"]] : []).concat(GREETINGS);
    return modal("שליחת שובר " + v.code, props.onClose, h("div", null,
      choice([["whatsapp", "💬 וואטסאפ"], ["email", "✉️ מייל"]], channel, function (c) { setChannel(c); setStatus({ text: "", bad: false }); }),
      channel === "whatsapp"
        ? field("טלפון לשליחה (אם ריק, בוחרים איש קשר בוואטסאפ)", h("input", { type: "tel", dir: "ltr", style: inputStyle, value: phone, onChange: function (e) { setPhone(e.target.value); } }))
        : h("div", null,
            field("כתובת מייל", h("input", { type: "email", dir: "ltr", style: inputStyle, value: email, onChange: function (e) { setEmail(e.target.value); } })),
            field("נושא המייל", h("input", { style: inputStyle, value: subject, maxLength: 150, onChange: function (e) { setSubject(e.target.value); } }))),
      h("div", { style: { fontSize: 12, color: "#7a6a58", marginBottom: 4, fontWeight: 600 } }, "ברכה מוכנה"),
      choice(options.map(function (g) { return [g[0], g[1]]; }), greeting, pick),
      field("הטקסט שיישלח (אפשר לערוך)", h("textarea", { style: Object.assign({}, inputStyle, { minHeight: 120 }), maxLength: 1500, value: message, onChange: function (e) { setMessage(e.target.value); } })),
      h("p", { style: { fontSize: 13, color: "#6a5e50", marginBottom: 12, lineHeight: 1.6 } },
        channel === "email" ? "מתחת לטקסט יופיע השובר המעוצב עם הקוד וכפתור להזמנה. המייל נשלח מהמייל של הצימר."
          : touch ? "השובר המעוצב נשלח כתמונה, עם הטקסט, הקוד וקישור להזמנה. בחלון שנפתח בוחרים וואטסאפ ואיש קשר."
            : "השובר המעוצב מועתק כתמונה ווואטסאפ נפתח. בשיחה לוחצים Ctrl+V כדי להדביק אותו."),
      status.text ? h("div", { role: "status", style: { fontWeight: 700, marginBottom: 10, color: status.bad ? "#c62828" : "#2e7d32" } }, status.text) : null,
      h("div", { style: { display: "flex", gap: 10, flexWrap: "wrap" } },
        channel === "whatsapp"
          ? [h("button", { key: "img", type: "button", disabled: !image, onClick: sendImage, style: btn("#2e7d32", "#fff", image ? {} : { opacity: .5 }) },
                image === null ? "מכין את התמונה…" : image === false ? "התמונה לא נוצרה" : "🖼 שליחת השובר המעוצב"),
             h("button", { key: "txt", type: "button", onClick: sendWa, style: btn("#e8f5e9", "#2e7d32") }, "טקסט בלבד")]
          : h("button", { type: "button", disabled: busy, onClick: sendEmail, style: btn("#1a1a2e", "#fff", busy ? { opacity: .5 } : {}) }, "שליחת המייל"),
        h("button", { type: "button", onClick: props.onClose, style: btn("#f0eee8", "#555") }, "סגירה"))));
  }

  // ── טופס יצירה / עריכה ──
  function isoLocal(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function monthsFromNow(n) { var d = new Date(); d.setMonth(d.getMonth() + n); return isoLocal(d); }

  function VoucherForm(props) {
    var v0 = props.voucher;
    var st = useState(function () {
      var base = { type: "nights", nights: 1, amount: "", title: "", dayType: "any", includeHolidays: false, expiryApplies: "stay",
        buyerName: "", buyerPhone: "", recipientName: "", dedication: "", pricePaid: "", notes: "", maxDaysBefore: 7 };
      var mode = function (d) { return [0, 7, 14, 30].indexOf(Number(d)) !== -1 ? String(Number(d)) : "other"; };
      if (!v0) return Object.assign(base, { expiryMode: "12", expiryDate: "", advanceMode: "7" });
      return Object.assign(base, v0, { expiryMode: v0.expiresOn ? "date" : "none", expiryDate: v0.expiresOn || "", advanceMode: mode(v0.maxDaysBefore) });
    });
    var f = st[0], setF = st[1];
    var busyS = useState(false), busy = busyS[0], setBusy = busyS[1];
    var errS = useState(""), err = errS[0], setErr = errS[1];
    function set(k, val) { setF(function (p) { var n = Object.assign({}, p); n[k] = val; return n; }); }
    function text(k, label, extra) {
      return field(label, h("input", Object.assign({ style: inputStyle, value: f[k], onChange: function (e) { set(k, e.target.value); } }, extra || {})));
    }
    var expiresOn = f.expiryMode === "none" ? "" : f.expiryMode === "date" ? f.expiryDate : monthsFromNow(Number(f.expiryMode));
    function submit() {
      if (f.expiryMode === "date" && !f.expiryDate) { setErr("בחרו תאריך תפוגה"); return; }
      if (f.advanceMode === "other" && !(Number(f.maxDaysBefore) >= 1)) { setErr("כתבו כמה ימים לפני הכניסה"); return; }
      setBusy(true); setErr("");
      var payload = Object.assign({}, f, { expiresOn: expiresOn, maxDaysBefore: f.advanceMode === "other" ? Number(f.maxDaysBefore) : Number(f.advanceMode) });
      delete payload.advanceMode; delete payload.expiryMode; delete payload.expiryDate; delete payload.status; delete payload.bookingId;
      call({ action: "saveVoucher", voucher: JSON.stringify(payload) })
        .then(function (r) {
          if (!r || !r.voucher) throw new Error("השרת עוד לא מכיר שוברים");
          props.onSaved(r.voucher, !v0);
        })
        .catch(function (e) { setErr(e.message); setBusy(false); });
    }
    return modal(v0 ? "עריכת שובר " + v0.code : "שובר מתנה חדש", props.onClose, [
      h("div", { key: "b" },
        choice([["nights", "לילות"], ["amount", "סכום כספי"], ["package", "חבילה מותאמת"]], f.type, function (x) { set("type", x); }),
        f.type === "package" ? text("title", "שם החבילה", { placeholder: "למשל: סוף שבוע יום נישואין" }) : null,
        f.type === "amount"
          ? text("amount", "סכום השובר (₪)", { type: "number", min: 1, inputMode: "numeric" })
          : h("div", null,
              h("div", { style: { fontSize: 12, color: "#7a6a58", marginBottom: 4, fontWeight: 600 } }, "כמות לילות"),
              choice([[1, "1"], [2, "2"], [3, "3"]], Number(f.nights), function (x) { set("nights", x); }),
              text("nights", "או מספר אחר", { type: "number", min: 1, max: 14, inputMode: "numeric" })),
        field("באילו ימים", h("select", { style: inputStyle, value: f.dayType, onChange: function (e) { set("dayType", e.target.value); } },
          h("option", { value: "any" }, "כל ימות השבוע"),
          h("option", { value: "weekday" }, "אמצע שבוע בלבד (ראשון–חמישי)"),
          h("option", { value: "weekend" }, "סוף שבוע בלבד (חמישי–מוצ\"ש)"))),
        h("div", { style: { fontSize: 12, color: "#7a6a58", marginBottom: 4, fontWeight: 600 } }, "חופשות וחגים"),
        choice([[false, "🚫 לא כולל חופשות וחגים"], [true, "✅ כולל חופשות וחגים"]], f.includeHolidays, function (x) { set("includeHolidays", x); }),
        field("תוקף השובר", h("select", { style: inputStyle, value: f.expiryMode, onChange: function (e) { set("expiryMode", e.target.value); } },
          h("option", { value: "6" }, "6 חודשים מהיום"),
          h("option", { value: "12" }, "שנה מהיום"),
          h("option", { value: "date" }, "עד תאריך מסוים"),
          h("option", { value: "none" }, "ללא תאריך תפוגה"))),
        f.expiryMode === "date" ? text("expiryDate", "תאריך תפוגה", { type: "date" }) : null,
        f.expiryMode !== "none" ? field("התוקף מתייחס ל", h("select", { style: inputStyle, value: f.expiryApplies, onChange: function (e) { set("expiryApplies", e.target.value); } },
          h("option", { value: "stay" }, "מועד האירוח — צריך להתארח עד התאריך"),
          h("option", { value: "booking" }, "מועד ההזמנה — צריך להזמין עד התאריך"),
          h("option", { value: "both" }, "שניהם — להזמין ולהתארח עד התאריך"))) : null,
        expiresOn ? h("div", { style: { fontSize: 13, color: "#8a6420", margin: "-4px 0 12px" } }, expiryText({ expiresOn: expiresOn, expiryApplies: f.expiryApplies })) : null,
        field("כמה זמן לפני הכניסה אפשר לממש (לכל היותר)", h("select", { style: inputStyle, value: f.advanceMode, onChange: function (e) {
            var m = e.target.value;
            setF(function (p) { return Object.assign({}, p, { advanceMode: m, maxDaysBefore: m === "other" ? p.maxDaysBefore || 10 : Number(m) }); });
          } },
          h("option", { value: "7" }, "שבוע לפני"),
          h("option", { value: "14" }, "שבועיים לפני"),
          h("option", { value: "30" }, "חודש לפני"),
          h("option", { value: "other" }, "מספר ימים אחר"),
          h("option", { value: "0" }, "בלי הגבלה"))),
        f.advanceMode === "other" ? text("maxDaysBefore", "כמה ימים לפני הכניסה", { type: "number", min: 1, max: 730, inputMode: "numeric" }) : null,
        text("recipientName", "שם מקבל השובר"),
        text("buyerName", "שם הרוכש"),
        text("buyerPhone", "טלפון הרוכש", { type: "tel", dir: "ltr" }),
        field("הקדשה אישית", h("textarea", { style: Object.assign({}, inputStyle, { minHeight: 70 }), maxLength: 300, value: f.dedication, onChange: function (e) { set("dedication", e.target.value); } })),
        text("pricePaid", "כמה שולם על השובר (₪)", { type: "number", min: 0, inputMode: "numeric" }),
        text("notes", "הערה פנימית (לא מופיעה בשובר)"),
        err ? h("div", { role: "alert", style: { color: "#c62828", fontWeight: 700, marginBottom: 10 } }, err) : null,
        h("div", { style: { display: "flex", gap: 10 } },
          h("button", { type: "button", disabled: busy, onClick: submit, style: btn("#1a1a2e", "#fff") }, busy ? "שומר…" : v0 ? "שמירה" : "יצירת שובר"),
          h("button", { type: "button", onClick: props.onClose, style: btn("#f0eee8", "#555") }, "ביטול")))
    ]);
  }

  // ── תקופות חסומות ידניות ──
  function Periods(props) {
    var listS = useState(props.periods), list = listS[0], setList = listS[1];
    var newS = useState({ from: "", to: "", name: "" }), p = newS[0], setP = newS[1];
    var msgS = useState(""), msg = msgS[0], setMsg = msgS[1];
    function save(next) {
      setMsg("שומר…");
      call({ action: "saveTemplate", key: "voucher_periods", value: JSON.stringify(next) })
        .then(function () { setList(next); props.onChange(next); setMsg("נשמר ✓"); })
        .catch(function (e) { setMsg("לא נשמר: " + e.message); });
    }
    function input(k, label, type) {
      return field(label, h("input", { type: type, style: inputStyle, value: p[k], onChange: function (e) { var n = Object.assign({}, p); n[k] = e.target.value; setP(n); } }));
    }
    return modal("תקופות חסומות לשוברים", props.onClose, h("div", null,
      h("p", { style: { fontSize: 13, color: "#6a5e50", lineHeight: 1.7, marginBottom: 12 } },
        "חגים, ערבי חג, חול המועד ובין הזמנים של הקיץ (ט׳ באב – ג׳ אלול) חסומים אוטומטית. כאן מוסיפים תקופות נוספות. החסימה חלה רק על שוברים שלא כוללים חופשות וחגים."),
      list.map(function (x, i) {
        return h("div", { key: i, style: { display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid #f0eee8", padding: "6px 0", gap: 8 } },
          h("span", null, (x.name || "תקופה") + " · " + date(x.from) + (x.to && x.to !== x.from ? " – " + date(x.to) : "")),
          h("button", { type: "button", onClick: function () { save(list.filter(function (_, j) { return j !== i; })); }, style: btn("#fce4ec", "#c62828") }, "הסרה"));
      }),
      h("div", { style: { marginTop: 14 } },
        input("name", "שם (למשל: חנוכה)", "text"), input("from", "מתאריך", "date"), input("to", "עד תאריך (כולל)", "date"),
        h("button", { type: "button", style: btn("#1a1a2e", "#fff"), onClick: function () {
          if (!p.from) { setMsg("בחרו תאריך התחלה"); return; }
          var to = p.to && p.to >= p.from ? p.to : p.from;
          save(list.concat([{ from: p.from, to: to, name: p.name.trim() }]));
          setP({ from: "", to: "", name: "" });
        } }, "הוספה"),
        h("span", { role: "status", style: { marginInlineStart: 10, fontSize: 13 } }, msg))));
  }

  // ── מסך השוברים ──
  function VouchersView(props) {
    var dataS = useState(null), data = dataS[0], setData = dataS[1];
    var errS = useState(""), err = errS[0], setErr = errS[1];
    var qS = useState(""), q = qS[0], setQ = qS[1];
    var flS = useState("all"), filter = flS[0], setFilter = flS[1];
    var formS = useState(null), form = formS[0], setForm = formS[1]; // null | {voucher}
    var perS = useState(false), showPeriods = perS[0], setShowPeriods = perS[1];
    var newS = useState(""), created = newS[0], setCreated = newS[1];
    var sendS = useState(null), sending = sendS[0], setSending = sendS[1];

    // מדי פעם בקשה אל Apps Script נתקעת ולא חוזרת, והבאה אחריה עונה תוך שניות — לכן מנסים עד 3 פעמים.
    // רק לקריאה; פעולות שכותבות לא חוזרות אוטומטית.
    function fetchList(retries) {
      call({ action: "getVouchers" }, 15000)
        .then(function (r) {
          if (!r || !Array.isArray(r.vouchers)) throw new Error("השרת עוד לא מכיר שוברים");
          setData(r);
        })
        .catch(function (e) {
          if (retries > 0 && /לא הגיב|אין תקשורת/.test(e.message)) fetchList(retries - 1);
          else setErr(e.message + ". לחצו על \"רענון\".");
        });
    }
    function load() { setErr(""); fetchList(2); }
    useEffect(load, []);
    // כפתור "חזרה" בנייד סוגר את החלון הפתוח (נקרא מ-onPop בלוח הניהול)
    useEffect(function () {
      window.__voucherBack = function () {
        if (sending) { setSending(null); return true; }
        if (form) { setForm(null); return true; }
        if (showPeriods) { setShowPeriods(false); return true; }
        return false;
      };
      return function () { window.__voucherBack = null; };
    }, [form, showPeriods, sending]);

    function bookingName(id) {
      var b = (props.bookings || []).filter(function (x) { return String(x.id) === String(id); })[0];
      return b ? b.name + " · " + date(String(b.checkin).slice(0, 10)) : "";
    }
    function toggleCancel(v) {
      var cancel = !v.cancelled;
      if (cancel && !window.confirm("לבטל את השובר " + v.code + "?\nלא יהיה אפשר להשתמש בו.")) return;
      call({ action: "setVoucherCancelled", code: v.code, cancelled: cancel }).then(load).catch(function (e) { alert(e.message); });
    }

    function remove(v) {
      if (!window.confirm("למחוק לצמיתות את השובר " + v.code + (v.recipientName ? " (" + v.recipientName + ")" : "") + "?\nאי אפשר לשחזר אחרי המחיקה.")) return;
      // מסירים מהרשימה מיד — השרת לוקח כמה שניות. אם המחיקה נכשלה, הטעינה מחדש מחזירה את השובר.
      setData(function (d) { return Object.assign({}, d, { vouchers: d.vouchers.filter(function (x) { return x.code !== v.code; }) }); });
      call({ action: "deleteVoucher", code: v.code })
        .then(function (r) { if (!r || !r.ok) throw new Error("השרת עוד לא תומך במחיקה — נסו שוב בעוד דקה"); load(); })
        .catch(function (e) { alert("לא התקבל אישור למחיקה: " + e.message); load(); });
    }

    var all = data ? data.vouchers.slice().reverse() : [];
    var needle = q.trim().toLowerCase();
    var shown = all.filter(function (v) {
      if (filter !== "all" && v.status !== filter) return false;
      if (!needle) return true;
      return [v.code, v.code.replace(/-/g, ""), v.recipientName, v.buyerName, v.buyerPhone, v.title, v.notes]
        .join(" ").toLowerCase().indexOf(needle) !== -1;
    });

    return h("div", { style: { fontFamily: font } },
      h("div", { style: { display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 } },
        h("button", { type: "button", onClick: function () { setForm({ voucher: null }); }, style: btn("#1a1a2e", "#fff") }, "🎁 שובר חדש"),
        h("button", { type: "button", disabled: !data, onClick: function () { setShowPeriods(true); }, style: btn("#fff", "#5a4e40") }, "📆 תקופות חסומות"),
        h("button", { type: "button", onClick: load, style: btn("#fff", "#5a4e40") }, "↻ רענון")),
      h("input", { type: "search", "aria-label": "חיפוש שובר", placeholder: "חיפוש לפי קוד, שם או טלפון", value: q, onChange: function (e) { setQ(e.target.value); }, style: Object.assign({}, inputStyle, { marginBottom: 10 }) }),
      choice([["all", "הכל (" + all.length + ")"]].concat(Object.keys(STATUS).map(function (k) {
        return [k, STATUS[k].label + " (" + all.filter(function (v) { return v.status === k; }).length + ")"];
      })), filter, setFilter),
      err ? h("div", { role: "alert", style: { background: "#fce4ec", color: "#c62828", borderRadius: 10, padding: 12, marginBottom: 10 } }, "לא ניתן לטעון את השוברים: " + err) : null,
      !data && !err ? h("div", { style: { padding: 20, textAlign: "center", color: "#8a7e6e" } }, "טוען שוברים…") : null,
      data && !shown.length ? h("div", { style: { padding: 20, textAlign: "center", color: "#8a7e6e" } }, all.length ? "אין שוברים שמתאימים לחיפוש" : "עדיין לא נוצרו שוברים") : null,
      shown.map(function (v) {
        return h("div", { key: v.code, "data-voucher": v.code, style: { background: "#fff", borderRadius: 14, padding: "12px 14px", marginBottom: 10, boxShadow: "0 2px 8px rgba(0,0,0,.07)", border: created === v.code ? "2px solid #c8a97e" : "2px solid transparent" } },
          h("div", { style: { display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", alignItems: "center" } },
            h("strong", { dir: "ltr", style: { fontSize: 16, color: "#1a1a2e", letterSpacing: 1 } }, v.code), badge(v.status)),
          h("div", { style: { fontWeight: 700, marginTop: 4, color: "#3d2c1e" } }, whatText(v) + (v.recipientName ? " — " + v.recipientName : "")),
          h("div", { style: { fontSize: 13, color: "#6a5e50", marginTop: 2, lineHeight: 1.7 } },
            daysText(v) + " · " + holidaysText(v) + " · " + expiryText(v) + " · " + advanceText(v),
            v.buyerName ? h("div", null, "רוכש: " + v.buyerName + (v.buyerPhone ? " · " + v.buyerPhone : "") + (v.pricePaid ? " · שולם " + money(v.pricePaid) : "")) : null,
            v.bookingId && bookingName(v.bookingId) ? h("div", null, "הזמנה: " + bookingName(v.bookingId)) : null,
            v.notes ? h("div", null, "הערה: " + v.notes) : null),
          h("div", { style: { display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 } },
            h("button", { type: "button", onClick: function () { printVoucher(v); }, style: btn("#f8f4ec", "#5a4030") }, "🖨 הצגה והדפסה"),
            v.status === "cancelled" ? null : h("button", { type: "button", onClick: function () { setSending(v); }, style: btn("#e8f5e9", "#2e7d32") }, "📤 שליחה"),
            h("button", { type: "button", onClick: function () { setForm({ voucher: v }); }, style: btn("#f0eee8", "#555") }, "✏️ עריכה"),
            v.status === "redeemed" ? null : h("button", { type: "button", onClick: function () { toggleCancel(v); }, style: btn("#fce4ec", "#c62828") }, v.cancelled ? "שחזור" : "ביטול שובר"),
            v.status === "cancelled" || v.status === "expired" ? h("button", { type: "button", onClick: function () { remove(v); }, style: btn("#c62828", "#fff") }, "🗑 מחיקה לצמיתות") : null));
      }),
      form ? h(VoucherForm, { voucher: form.voucher, onClose: function () { setForm(null); }, onSaved: function (v, isNew) {
        setForm(null); if (isNew) { setCreated(v.code); setFilter("all"); setQ(""); setSending(v); } load();
      } }) : null,
      sending ? h(SendVoucher, { key: sending.code, voucher: sending, onClose: function () { setSending(null); } }) : null,
      showPeriods ? h(Periods, { periods: data.periods || [], onClose: function () { setShowPeriods(false); }, onChange: function (p) { setData(Object.assign({}, data, { periods: p })); } }) : null);
  }

  // ── שדה השובר בטופס ההזמנה ──
  // props: form (ההזמנה בעריכה), original (ההזמנה כפי שנשמרה, או null), total (מחיר לפני השובר),
  //        onChange({voucherCode,voucherValue,voucherOverride}), onBlock(הודעה שמונעת שמירה או "")
  function VoucherField(props) {
    var f = props.form, o = props.original;
    var codeS = useState(f.voucherCode || ""), code = codeS[0], setCode = codeS[1];
    var resS = useState(null), result = resS[0], setResult = resS[1]; // {key, res} | {key, error}
    var reasonS = useState(f.voucherOverride || ""), reason = reasonS[0], setReason = reasonS[1];
    var tryS = useState(0), attempt = tryS[0], setAttempt = tryS[1];
    var norm = normCode(code);
    var key = [norm, f.checkin, f.checkout, props.total, attempt].join("|");
    // הזמנה שמורה שלא השתנו בה השובר והתאריכים — לא בודקים שוב (אחרת תוקף שעבר היה חוסם עדכון תשלום)
    var unchanged = !!(o && o.voucherCode && norm === normCode(o.voucherCode) && f.checkin === o.checkin && f.checkout === o.checkout
      && String(f.extraGuests || 0) === String(o.extraGuests || 0) && String(f.discount || 0) === String(o.discount || 0));

    var cleared = { voucherCode: "", voucherValue: 0, voucherOverride: "" };
    useEffect(function () {
      if (unchanged) {
        props.onChange({ voucherCode: o.voucherCode, voucherValue: Number(o.voucherValue) || 0, voucherOverride: o.voucherOverride || "" });
        return;
      }
      props.onChange(cleared);
      if (!norm) { setResult(null); return; }
      var live = true;
      var t = setTimeout(function () {
        call({ action: "checkVoucher", data: JSON.stringify({ code: norm, checkin: f.checkin, checkout: f.checkout, total: props.total, bookingId: f.id || "" }) })
          .then(function (r) {
            if (!live) return;
            if (!r || !Array.isArray(r.errors)) throw new Error("השרת עוד לא מכיר שוברים");
            setResult({ key: key, res: r });
            if (r.ok) props.onChange({ voucherCode: r.voucher.code, voucherValue: r.value, voucherOverride: "" });
          })
          .catch(function (e) { if (live) setResult({ key: key, error: e.message }); });
      }, 500);
      return function () { live = false; clearTimeout(t); };
    }, [key, unchanged]);

    var current = result && result.key === key ? result : null;
    var res = current && current.res;
    var overridden = !!(res && !res.ok && f.voucherCode === norm && f.voucherOverride);
    var block = "";
    if (code.trim() && !unchanged) {
      if (!norm) block = "קוד השובר לא שלם";
      else if (!current) block = "בדיקת השובר עוד לא הסתיימה";
      else if (current.error) block = "בדיקת השובר נכשלה";
      else if (!res.ok && !overridden) block = "השובר לא מתאים להזמנה";
    }
    useEffect(function () { props.onBlock(block); }, [block]);

    function remove() { setCode(""); setResult(null); setReason(""); props.onChange(cleared); }
    var box = function (bg, border, children) {
      return h("div", { role: "status", style: { background: bg, border: "1.5px solid " + border, borderRadius: 12, padding: "10px 12px", marginTop: 8, fontSize: 13, lineHeight: 1.7 } }, children);
    };
    var summary = res && res.voucher ? h("div", { style: { color: "#3d2c1e" } },
      h("div", { style: { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" } }, badge(res.voucher.status), h("strong", null, whatText(res.voucher)), res.voucher.recipientName ? h("span", null, "— " + res.voucher.recipientName) : null),
      h("div", null, "ימים: " + daysText(res.voucher)),
      h("div", null, holidaysText(res.voucher)),
      h("div", null, expiryText(res.voucher)),
      h("div", null, advanceText(res.voucher))) : null;

    return h("div", { style: { marginBottom: 18, fontFamily: font } },
      h("div", { style: { fontSize: 11, fontWeight: 700, color: "#a0896e", letterSpacing: 1, marginBottom: 8 } }, "שובר מתנה"),
      h("div", { style: { display: "flex", gap: 8 } },
        h("input", { "aria-label": "קוד שובר מתנה", dir: "ltr", placeholder: "SH-XXXX-XXXX", autoCapitalize: "characters", autoComplete: "off", style: Object.assign({}, inputStyle, { flex: 1, minWidth: 0 }), value: code,
          onChange: function (e) { setCode(e.target.value.toUpperCase()); setReason(""); } }),
        code ? h("button", { type: "button", onClick: remove, style: btn("#fce4ec", "#c62828") }, "הסרה")
             : null,
        norm && !unchanged ? h("button", { type: "button", onClick: function () { setAttempt(attempt + 1); }, style: btn("#f0eee8", "#555") }, "בדיקה") : null),
      unchanged ? box("#ede7f6", "#b39ddb", "🎁 השובר משויך להזמנה — כוסו " + money(f.voucherValue) + (f.voucherOverride ? " · אושר בחריגה: " + f.voucherOverride : "")) : null,
      !unchanged && norm && !current ? box("#f8f4ec", "#e2d5bc", "⏳ בודק את השובר…") : null,
      !unchanged && current && current.error ? box("#fce4ec", "#ef9a9a", "❌ הבדיקה נכשלה: " + current.error + " — לחצו \"בדיקה\" לניסיון נוסף.") : null,
      !unchanged && res && res.ok ? box("#e8f5e9", "#a5d6a7", [h("strong", { key: "t", style: { color: "#2e7d32" } }, "✅ השובר מתאים — מכסה " + money(res.value)), h("div", { key: "s" }, summary)]) : null,
      !unchanged && res && !res.ok ? box(overridden ? "#fff8e1" : "#fce4ec", overridden ? "#ffe082" : "#ef9a9a", [
        h("strong", { key: "t", style: { color: overridden ? "#e65100" : "#c62828" } }, overridden ? "⚠️ אושר בחריגה — מכסה " + money(f.voucherValue) : "❌ השובר לא מתאים להזמנה"),
        h("ul", { key: "e", style: { paddingInlineStart: 18, color: "#b71c1c" } }, res.errors.map(function (e) { return h("li", { key: e.code }, e.msg); })),
        h("div", { key: "s" }, summary),
        !res.hard && !overridden && f.checkin && f.checkout ? h("div", { key: "o", style: { display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" } },
          h("input", { "aria-label": "סיבת החריגה", placeholder: "סיבת החריגה (חובה)", style: Object.assign({}, inputStyle, { flex: "1 1 180px" }), value: reason, maxLength: 200, onChange: function (e) { setReason(e.target.value); } }),
          h("button", { type: "button", disabled: !reason.trim(), style: btn("#e65100", "#fff", reason.trim() ? {} : { opacity: .5 }),
            onClick: function () { props.onChange({ voucherCode: norm, voucherValue: res.value, voucherOverride: reason.trim() }); } }, "אשר בכל זאת")) : null
      ]) : null);
  }

  window.VouchersView = VouchersView;
  window.VoucherField = VoucherField;
})();
