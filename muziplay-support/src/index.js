// MuziPlay Telegram support bot - acknowledgement engine (Cloudflare Worker)
// One natural acknowledgement per conversation burst, after a short delay,
// in the customer's own language. No menus, no answers, no promises.

const ACK = {
  ar: "شكراً لرسالتك 🙏\nرسالتك وصلت لفريق دعم MuziPlay وهنرد عليك في أقرب وقت.",
  en: "Thanks for your message 🙏\nIt's with the MuziPlay support team and they'll reply as soon as they can.",
  es: "Gracias por tu mensaje 🙏\nYa está con el equipo de soporte de MuziPlay y te responderán lo antes posible.",
  fr: "Merci pour votre message 🙏\nIl est bien arrivé à l'équipe support de MuziPlay, qui vous répondra dès que possible.",
  de: "Danke für deine Nachricht 🙏\nSie ist beim MuziPlay-Support-Team und sie melden sich so bald wie möglich bei dir.",
  pt: "Obrigado pela sua mensagem 🙏\nEla chegou à equipe de suporte do MuziPlay e vão responder o mais breve possível.",
  ru: "Спасибо за ваше сообщение 🙏\nОно уже у команды поддержки MuziPlay, вам ответят как можно скорее.",
  hi: "आपके संदेश के लिए धन्यवाद 🙏\nयह MuziPlay सपोर्ट टीम तक पहुँच गया है और वे जल्द से जल्द जवाब देंगे।",
  ur: "آپ کے پیغام کا شکریہ 🙏\nیہ MuziPlay سپورٹ ٹیم تک پہنچ گیا ہے اور وہ جلد از جلد جواب دیں گے۔",
  tr: "Mesajın için teşekkürler 🙏\nMuziPlay destek ekibine ulaştı, en kısa sürede sana dönecekler.",
  id: "Terima kasih atas pesan Anda 🙏\nPesan sudah diterima tim dukungan MuziPlay dan mereka akan membalas secepatnya.",
  it: "Grazie per il tuo messaggio 🙏\nÈ arrivato al team di supporto di MuziPlay e ti risponderanno il prima possibile."
};

const WELCOME = {
  ar: "أهلاً بيك في دعم MuziPlay 👋\nاكتب مشكلتك وهنرد عليك في أقرب وقت.",
  en: "Hi, welcome to MuziPlay support 👋\nTell us what's wrong and we'll reply as soon as we can."
};

const LATIN = {
  es: ["hola","gracias","el","la","los","las","de","que","por","para","no","funciona","problema","dinero","pago","compra","suscripción","suscripcion","necesito","ayuda","mi","es","está","esta","pero","cómo","como","tengo","aplicación","aplicacion","reembolso","cobro","favor"],
  fr: ["bonjour","merci","le","les","des","de","que","qui","pour","pas","problème","probleme","aide","mon","ma","je","ne","est","une","avec","application","remboursement","paiement","abonnement","marche","fonctionne","s'il"],
  de: ["hallo","danke","der","die","das","und","nicht","ich","mein","meine","hilfe","problem","funktioniert","ist","ein","eine","mit","aber","zahlung","abo","abonnement","erstattung","app","geht","sie"],
  pt: ["olá","ola","obrigado","obrigada","não","nao","funciona","problema","ajuda","meu","minha","dinheiro","assinatura","está","esta","você","voce","pagamento","reembolso","aplicativo","por","favor"],
  it: ["ciao","grazie","non","funziona","problema","aiuto","mio","mia","il","lo","che","per","sono","pagamento","abbonamento","rimborso","applicazione","ma","anche","questo"],
  id: ["halo","terima","kasih","tidak","masalah","bantuan","saya","akun","pembayaran","berfungsi","aplikasi","tapi","dan","yang","untuk","mohon","bisa","uang"],
  tr: ["merhaba","teşekkür","tesekkur","çalışmıyor","calismiyor","sorun","yardım","yardim","para","abonelik","benim","bir","var","ama","uygulama","ödeme","odeme","iade","neden","nasıl","nasil"],
  en: ["the","is","are","not","my","help","problem","money","subscription","works","working","hello","hi","thanks","thank","i","it","you","this","app","refund","payment","charged","please","issue","and"]
};

function detectLanguage(text) {
  const t = (text || "").trim();
  if (!t) return "en";
  if (/[\u0400-\u04FF]/.test(t)) return "ru";
  if (/[\u0900-\u097F]/.test(t)) return "hi";
  if (/[\u0600-\u06FF]/.test(t)) {
    if (/[ےٹڈڑںھۂ]/.test(t) || /\b(ہے|ہیں|نہیں|آپ|کیا|مجھے|کر|رہا|رہی|کیوں|کیسے)\b/.test(t)) return "ur";
    return "ar";
  }
  const lower = t.toLowerCase();
  const words = lower.split(/[^a-zà-öø-ÿçğışöüä]+/).filter(Boolean);
  const scores = {};
  for (const lang of Object.keys(LATIN)) {
    let score = 0;
    for (const w of words) if (LATIN[lang].includes(w)) score += 1;
    scores[lang] = score;
  }
  if (/[ğışİŞĞ]/.test(t)) scores.tr += 2;
  if (/[ãõ]/.test(lower)) scores.pt += 2;
  if (/[ñ¿¡]/.test(t)) scores.es += 2;
  if (/[äöüß]/.test(lower)) scores.de += 2;
  if (/[àâèêëîïôùûœ]/.test(lower)) scores.fr += 2;
  let best = "en", bestScore = 0;
  for (const lang of Object.keys(scores)) {
    if (scores[lang] > bestScore) { best = lang; bestScore = scores[lang]; }
  }
  return bestScore > 0 ? best : "en";
}

const DEFAULTS = { delaySeconds: 60, jitterSeconds: 45, burstWindowMinutes: 30 };
const PREFIX = "p:";
const LOG_KEY = "log";
const CFG_KEY = "cfg";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function json(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), { status, headers: { "content-type": "application/json; charset=utf-8" } });
}

async function loadCfg(env) {
  const raw = await env.KV.get(CFG_KEY);
  let stored = {};
  if (raw) { try { stored = JSON.parse(raw); } catch (_) {} }
  return { ...DEFAULTS, ...stored };
}

async function tg(env, method, payload) {
  const res = await fetch("https://api.telegram.org/bot" + env.BOT_TOKEN + "/" + method, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload || {})
  });
  let body = null;
  try { body = await res.json(); } catch (_) {}
  return { ok: res.ok && body && body.ok === true, status: res.status, body };
}

async function pushLog(env, entry) {
  const raw = await env.KV.get(LOG_KEY);
  let log = [];
  if (raw) { try { log = JSON.parse(raw); } catch (_) {} }
  log.unshift(entry);
  await env.KV.put(LOG_KEY, JSON.stringify(log.slice(0, 40)), { expirationTtl: 604800 });
}

async function handleUpdate(env, update) {
  const msg = update.message || update.edited_message || update.channel_post;
  if (!msg || !msg.chat) return { ignored: "no message" };
  const chatId = msg.chat.id;

  if (update.update_id) {
    if (await env.KV.get("u:" + update.update_id)) return { ignored: "duplicate update" };
    await env.KV.put("u:" + update.update_id, "1", { expirationTtl: 86400 });
  }

  const text = typeof msg.text === "string" ? msg.text : (msg.caption || "");
  const lang = detectLanguage(text);
  const startLang = WELCOME[tgLang] ? tgLang : (lang === "en" && !text.trim() ? "ar" : lang);
  const isStart = /^\/start\b/i.test(text.trim());
  const tgLang = (msg.from && msg.from.language_code) ? String(msg.from.language_code).slice(0,2).toLowerCase() : "";

  const cfg = await loadCfg(env);
  const lastAck = Number((await env.KV.get("s:" + chatId)) || 0);
  if (lastAck && Date.now() - lastAck < cfg.burstWindowMinutes * 60000) {
    return { ignored: "already acknowledged in this burst" };
  }
  if (await env.KV.get(PREFIX + chatId)) return { ignored: "reply already pending for this chat" };

  const delay = (cfg.delaySeconds + Math.floor(Math.random() * cfg.jitterSeconds)) * 1000;
  await env.KV.put(PREFIX + chatId, JSON.stringify({
    due: Date.now() + delay, chatId, lang,
    text: isStart ? (WELCOME[startLang] || WELCOME.en) : (ACK[lang] || ACK.en), receivedAt: Date.now()
  }), { expirationTtl: 86400 });
  return { queued: { chatId, lang, delaySeconds: Math.round(delay / 1000) } };
}

async function flush(env) {
  const list = await env.KV.list({ prefix: PREFIX, limit: 100 });
  const now = Date.now();
  const sent = [];
  for (const key of list.keys) {
    const raw = await env.KV.get(key.name);
    if (!raw) continue;
    let job;
    try { job = JSON.parse(raw); } catch (_) { await env.KV.delete(key.name); continue; }
    if (job.due > now) continue;
    await tg(env, "sendChatAction", { chat_id: job.chatId, action: "typing" });
    await sleep(2000);
    const r = await tg(env, "sendMessage", { chat_id: job.chatId, text: job.text, disable_web_page_preview: true });
    sent.push({ chatId: job.chatId, lang: job.lang, ok: r.ok, messageId: r.body && r.body.result ? r.body.result.message_id : null, error: r.body ? r.body.description : null });
    await pushLog(env, {
      ts: new Date().toISOString(), chatId: job.chatId, lang: job.lang, text: job.text,
      ok: r.ok, error: (r.body && r.body.description) || null,
      messageId: r.body && r.body.result ? r.body.result.message_id : null
    });
    await env.KV.put("s:" + job.chatId, String(Date.now()), { expirationTtl: 86400 });
    await env.KV.delete(key.name);
  }
  return { flushed: sent.length, sent };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === "/tg/" + env.WEBHOOK_SECRET) {
      if (request.method !== "POST") return new Response("ok", { status: 200 });
      let update = null;
      try { update = await request.json(); } catch (_) { return new Response("bad json", { status: 400 }); }
      try {
        return json({ ok: true, result: await handleUpdate(env, update) });
      } catch (err) {
        await pushLog(env, { ts: new Date().toISOString(), stage: "handleUpdate", error: String((err && err.message) || err) });
        return json({ ok: false, error: String(err) }, 500);
      }
    }

    if (path === "/admin") {
      if (url.searchParams.get("key") !== env.ADMIN_KEY) return new Response("forbidden", { status: 403 });
      const op = url.searchParams.get("op") || "status";
      if (op === "status") {
        const info = await tg(env, "getWebhookInfo", {});
        const me = await tg(env, "getMe", {});
        const pending = await env.KV.list({ prefix: PREFIX });
        const rawLog = await env.KV.get(LOG_KEY);
        const cfg = await loadCfg(env);
        const b = me.body && me.body.result;
        return json({
          bot: b ? { id: b.id, username: b.username, name: b.first_name } : me.body,
          webhook: info.body ? info.body.result : info,
          pending: pending.keys.length,
          config: cfg,
          log: rawLog ? JSON.parse(rawLog) : []
        });
      }
      if (op === "detect") return json({ lang: detectLanguage(url.searchParams.get("text") || ""), reply: ACK[detectLanguage(url.searchParams.get("text") || "")] });
      if (op === "setwebhook") {
        const target = url.origin + "/tg/" + env.WEBHOOK_SECRET;
        const r = await tg(env, "setWebhook", { url: target, allowed_updates: ["message", "edited_message"], drop_pending_updates: true, max_connections: 10 });
        return json({ target, ok: r.ok, status: r.status, body: r.body });
      }
      if (op === "deletewebhook") return json(await tg(env, "deleteWebhook", {}));
      if (op === "flush") return json(await flush(env));
      if (op === "setcfg" && request.method === "POST") {
        const body = await request.json();
        const cfg = { ...(await loadCfg(env)), ...body };
        await env.KV.put(CFG_KEY, JSON.stringify(cfg));
        return json({ config: cfg });
      }
      if (op === "clearqueue") {
        const pending = await env.KV.list({ prefix: PREFIX });
        for (const k of pending.keys) await env.KV.delete(k.name);
        return json({ cleared: pending.keys.length });
      }
      return json({ error: "unknown op" }, 400);
    }

    if (path === "/") return new Response("MuziPlay support bot is running.", { status: 200 });
    return new Response("not found", { status: 404 });
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(flush(env));
  }
};
