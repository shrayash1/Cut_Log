/* Standalone runtime for Cut Log: replaces the claude.ai artifact runtime (db, user, sample)
   with localStorage storage and a pick-your-own-AI client (Claude, ChatGPT, Gemini, OpenAI-compatible). */
(function () {
  "use strict";
  var DB_KEY = "cutlog.db.v1", AI_KEY = "cutlog.ai.v1";
  var PROVIDERS = {
    gemini: { label: "Gemini (Google)", model: "gemini-2.5-flash", base: "" },
    openai: { label: "ChatGPT (OpenAI)", model: "gpt-4o", base: "https://api.openai.com/v1" },
    anthropic: { label: "Claude (Anthropic)", model: "claude-opus-5-5", base: "" },
    custom: { label: "Other (OpenAI-compatible)", model: "", base: "https://openrouter.ai/api/v1" }
  };

  function load(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  // ---------- db (Firestore-like subset the page uses) ----------
  var store = load(DB_KEY, {}), listeners = [];
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function notify() { listeners.slice().forEach(function (f) { try { f(); } catch (e) {} }); }
  function docSnap(path) {
    var has = Object.prototype.hasOwnProperty.call(store, path);
    return { exists: has, id: path.split("/").pop(), data: function () { return has ? clone(store[path]) : undefined; } };
  }
  var db = {
    doc: function (path) {
      return {
        get: function () { return Promise.resolve(docSnap(path)); },
        set: function (data) { store[path] = clone(data); save(DB_KEY, store); setTimeout(notify, 0); return Promise.resolve(); },
        onSnapshot: function (cb) {
          var f = function () { cb(docSnap(path)); };
          listeners.push(f); setTimeout(f, 0);
          return function () { listeners = listeners.filter(function (x) { return x !== f; }); };
        }
      };
    },
    collection: function (name) {
      return {
        onSnapshot: function (cb) {
          var f = function () {
            var docs = Object.keys(store).filter(function (k) { return k.indexOf(name + "/") === 0; })
              .map(function (k) { return docSnap(k); });
            cb({ docs: docs });
          };
          listeners.push(f); setTimeout(f, 0);
          return function () { listeners = listeners.filter(function (x) { return x !== f; }); };
        }
      };
    }
  };

  function importBackup(text) {
    var j = JSON.parse(text), n = 0;
    var days = j.days || {};
    if (Array.isArray(days)) { var o = {}; days.forEach(function (d) { if (d && d.date) o[d.date] = d; }); days = o; }
    Object.keys(days).forEach(function (k) { var d = clone(days[k]); d.date = d.date || k; store["days/" + k] = d; n++; });
    if (j.config) store["config/main"] = clone(j.config);
    save(DB_KEY, store); notify();
    return n;
  }
  // Android's web view ignores file downloads, so the app writes the backup and opens the share sheet;
  // the clipboard is the fallback.
  async function shareBackup(say) {
    var text = exportBackup(), P = (window.Capacitor && window.Capacitor.Plugins) || {};
    var native = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
    var name = "cutlog-backup-" + new Date().toISOString().slice(0, 10) + ".json";
    if (!native) {
      var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      a.download = name; a.click(); say("Backup downloaded."); return;
    }
    if (P.Filesystem && P.Share) {
      var uri = "";
      try { uri = (await P.Filesystem.writeFile({ path: name, data: text, directory: "CACHE", encoding: "utf8" })).uri; } catch (e) {}
      if (uri) {
        try { await P.Share.share({ title: "Cut Log backup", files: [uri], dialogTitle: "Save your backup" }); say("Pick Drive, Files or email to keep the backup."); return; }
        catch (e) { if (/cancel/i.test(String(e && e.message))) { say("Backup not saved."); return; } }
      }
    }
    try { await navigator.clipboard.writeText(text); say("Backup copied. Paste it into a note or email to keep it."); }
    catch (e) { say("Couldn't make a backup on this phone."); }
  }
  function exportBackup() {
    var days = {}, cfg = store["config/main"];
    Object.keys(store).forEach(function (k) { if (k.indexOf("days/") === 0) days[k.slice(5)] = store[k]; });
    return JSON.stringify({ days: days, config: cfg }, null, 1);
  }

  // ---------- AI ----------
  function settings() {
    var s = load(AI_KEY, {});
    s.provider = PROVIDERS[s.provider] ? s.provider : "gemini";
    s.keys = s.keys || {}; s.models = s.models || {}; s.bases = s.bases || {};
    return s;
  }
  function err(code, text) { var e = new Error(text || code); e.code = code; return e; }

  function toB64(blob) {
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () { res(String(r.result).split(",")[1] || ""); };
      r.onerror = function () { rej(err("bad_request")); };
      r.readAsDataURL(blob);
    });
  }

  async function complete(system, msgs, signal) {
    // msgs: [{role, text, img(base64 jpeg)|null}]
    var s = settings(), p = s.provider, key = (s.keys[p] || "").trim();
    var model = (s.models[p] || "").trim();
    // guard against a wrong paste (e.g. a project ID) in the model box
    if ((p === "gemini" && !/^(models\/)?(gemini|gemma)/i.test(model)) || (p === "anthropic" && !/^claude/i.test(model))) model = "";
    if (!model && p === "gemini" && key) model = await autoGemini(key);
    model = model || PROVIDERS[p].model;
    if (!key && p !== "custom") throw err("not_granted");
    if (!model) throw err("bad_request", "Set a model name in AI settings.");
    var url, headers = { "Content-Type": "application/json" }, body, parse;
    if (p === "anthropic") {
      url = "https://api.anthropic.com/v1/messages";
      headers["x-api-key"] = key; headers["anthropic-version"] = "2026-10-21";
      headers["anthropic-dangerous-direct-browser-access"] = "true";
      body = { model: model, max_tokens: 8000, messages: msgs.map(function (m) {
        var c = [];
        if (m.img) c.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: m.img } });
        c.push({ type: "text", text: m.text });
        return { role: m.role, content: c };
      }) };
      if (system) body.system = system;
      parse = function (j) {
        if (j.stop_reason === "refusal") throw err("refused");
        return (j.content || []).filter(function (b) { return b.type === "text"; }).map(function (b) { return b.text; }).join("");
      };
    } else if (p === "gemini") {
      url = "https://generativelanguage.googleapis.com/v1beta/models/" + model.replace(/^models\//, "") + ":generateContent";
      headers["x-goog-api-key"] = key;
      body = { contents: msgs.map(function (m) {
        var parts = [];
        if (m.img) parts.push({ inlineData: { mimeType: "image/jpeg", data: m.img } });
        parts.push({ text: m.text });
        return { role: m.role === "user" ? "user" : "model", parts: parts };
      }) };
      if (system) body.systemInstruction = { parts: [{ text: system }] };
      parse = function (j) {
        if (j.promptFeedback && j.promptFeedback.blockReason) throw err("refused");
        var c = (j.candidates || [])[0], parts = (c && c.content && c.content.parts) || [];
        return parts.map(function (x) { return x.text || ""; }).join("");
      };
    } else {
      var base = ((s.bases[p] || "").trim() || PROVIDERS[p].base).replace(/\/+$/, "");
      url = base + "/chat/completions";
      if (key) headers["Authorization"] = "Bearer " + key;
      var arr = [];
      if (system) arr.push({ role: "system", content: system });
      msgs.forEach(function (m) {
        if (m.img) arr.push({ role: m.role, content: [{ type: "text", text: m.text },
          { type: "image_url", image_url: { url: "data:image/jpeg;base64," + m.img } }] });
        else arr.push({ role: m.role, content: m.text });
      });
      body = { model: model, messages: arr };
      parse = function (j) {
        var m = j.choices && j.choices[0] && j.choices[0].message, c = m && m.content;
        if (Array.isArray(c)) c = c.map(function (x) { return x.text || ""; }).join("");
        return c || "";
      };
    }
    var hasImg = msgs.some(function (m) { return m.img; }), payload = JSON.stringify(body);
    var primary = (hasImg && window.CapacitorWebFetch) ? window.CapacitorWebFetch : fetch;
    function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
    async function once(u) {
      var init = { method: "POST", headers: headers, body: payload, signal: signal }, r;
      try { r = await primary(u, init); }
      catch (e) {
        if (e && e.name === "AbortError") throw err("cancelled");
        if (primary !== fetch) {
          try { r = await fetch(u, init); }
          catch (e2) { if (e2 && e2.name === "AbortError") throw err("cancelled"); throw err("network", String(e2 && e2.message || e2)); }
        } else throw err("network", String(e && e.message || e));
      }
      return r;
    }
    // Busy servers (503/500/429): retry with a pause, and for Gemini fall back to lighter models.
    var tries = [url];
    if (p === "gemini") geminiAlts().forEach(function (fm) { if (fm !== model.replace(/^models\//, "")) tries.push(url.replace(model.replace(/^models\//, ""), fm)); });
    else tries.push(url, url);
    var res, raw, j = null, first = null;
    for (var ti = 0; ti < tries.length; ti++) {
      res = await once(tries[ti]); raw = await res.text(); j = null;
      try { j = JSON.parse(raw); } catch (e) {}
      if (ti && res.status === 404 && first) { res = first.res; raw = first.raw; j = first.j; continue; }
      if (!ti && res.status === 404 && p === "gemini") { try { localStorage.removeItem("cutlog.automodel.gemini"); } catch (e) {} }
      if (!res.ok && !first) first = { res: res, raw: raw, j: j };
      if (res.ok || [429, 500, 502, 503, 504].indexOf(res.status) < 0 || ti === tries.length - 1) break;
      await sleep(1200 * (ti + 1));
    }
    if (!res.ok) {
      var em = (j && j.error && (j.error.message || (typeof j.error === "string" ? j.error : ""))) || raw;
      throw err(res.status === 429 ? "rate_limited" : (res.status === 401 || res.status === 403) ? "session_expired" : "http_" + res.status, String(em).slice(0, 300));
    }
    var text = parse(j || {});
    if (!text) throw err("empty", "The AI sent an empty reply.");
    return text;
  }

  function geminiAlts() {
    var c = null; try { c = JSON.parse(localStorage.getItem("cutlog.automodel.gemini") || "null"); } catch (e) {}
    return (c && c.alts && c.alts.length ? c.alts.filter(function (a) { return a !== c.m; }) : ["gemini-2.5-flash-lite", "gemini-2.0-flash"]).slice(0, 2);
  }
  // Auto model: newest plain "flash" Gemini the key can see (cached for a day), else the default
  async function autoGemini(key) {
    var ck = "cutlog.automodel.gemini", now = Date.now();
    try { var c = JSON.parse(localStorage.getItem(ck) || "null"); if (c && c.m && now - c.t < 864e5) return c.m; } catch (e) {}
    try {
      var r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": key } });
      if (!r.ok) return "";
      var j = await r.json(), best = "", bv = 0, alts = [];
      (j.models || []).forEach(function (m) {
        var id = String(m.name || "").replace(/^models\//, ""), x = /^gemini-(\d+(?:\.\d+)?)-flash$/.exec(id);
        var y = /^gemini-(\d+(?:\.\d+)?)-flash(-lite)?$/.exec(id);
        if (y) alts.push({ id: id, v: parseFloat(y[1]) - (y[2] ? 0.01 : 0) });
        if (!x || (m.supportedGenerationMethods && m.supportedGenerationMethods.indexOf("generateContent") < 0)) return;
        if (parseFloat(x[1]) > bv) { bv = parseFloat(x[1]); best = id; }
      });
      if (best) { try { localStorage.setItem(ck, JSON.stringify({ m: best, t: now, alts: alts.sort(function (a, b) { return b.v - a.v; }).map(function (a) { return a.id; }) })); } catch (e) {} }
      return best;
    } catch (e) { return ""; }
  }

  async function listModels() {
    var st = settings(), p = st.provider, key = (st.keys[p] || "").trim(), url, h = {};
    if (p === "anthropic") { url = "https://api.anthropic.com/v1/models?limit=100"; h["x-api-key"] = key; h["anthropic-version"] = "2026-10-21"; h["anthropic-dangerous-direct-browser-access"] = "true"; }
    else if (p === "gemini") { url = "https://generativelanguage.googleapis.com/v1beta/models?pageSize=200"; h["x-goog-api-key"] = key; }
    else { url = ((st.bases[p] || "").trim() || PROVIDERS[p].base).replace(/\/+$/, "") + "/models"; if (key) h["Authorization"] = "Bearer " + key; }
    var r = await fetch(url, { headers: h });
    if (!r.ok) throw err("http_" + r.status, (await r.text()).slice(0, 200));
    var j = await r.json(), arr = j.data || j.models || [];
    return arr.map(function (m) { return String(m.id || m.name || "").replace(/^models\//, ""); }).filter(Boolean).sort();
  }

  function sample(messages, opts) {
    opts = opts || {};
    var msgs = messages.map(function (m) { return { role: m.role, text: m.content, img: null }; });
    return complete(null, msgs, opts.signal).then(function (t) {
      if (opts.onText) opts.onText({ text: t });
      return { text: t, truncated: false };
    });
  }
  sample.json = async function (prompt, opts) {
    opts = opts || {};
    var img = null;
    if (opts.images && opts.images[0]) img = await toB64(opts.images[0]);
    var t = await complete(null, [{ role: "user", text: prompt, img: img }], opts.signal);
    var a = t.indexOf("{"), b = t.lastIndexOf("}");
    if (a < 0 || b <= a) throw err("bad_answer");
    try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { throw err("bad_answer"); }
  };
  sample.limits = function () { return Promise.resolve({ images: true }); };

  window.claude = {
    use: function (name) {
      if (name === "db") return Promise.resolve(db);
      if (name === "user") return Promise.resolve({ can: function () { return Promise.resolve(true); } });
      if (name === "sample") return Promise.resolve(sample);
      return Promise.resolve(null);
    }
  };


  // ---------- "Open in my AI app": no key, uses the user's own login in their AI app ----------
  function addOpenInApp() {
    var panel = document.getElementById("chatPanel");
    if (!panel || document.getElementById("openInApp")) return;
    var box = document.createElement("div"); box.id = "openInApp";
    box.style.cssText = "display:flex;flex-direction:column;gap:8px;border-top:1px solid var(--line);padding-top:12px";
    var t = document.createElement("div"); t.className = "small";
    t.textContent = "No API key? Copy your question and log to your own AI app instead (answers stay in that app):";
    var row = document.createElement("div"); row.className = "chips";
    var st = document.createElement("div"); st.className = "small"; st.setAttribute("role", "status");
    function go(name, base, prefill) {
      var b = document.createElement("button"); b.type = "button"; b.className = "chip"; b.textContent = name;
      b.onclick = async function () {
        var q = ((document.getElementById("chatIn") || {}).value || "").trim() || "How am I doing today, and what should I eat next?";
        var ctx = ""; try { ctx = chatContext(); } catch (e) {}
        var text = ctx + "\n\nQuestion: " + q;
        try { await navigator.clipboard.writeText(text); st.textContent = "Copied. Paste it in " + name + " if it opens empty."; }
        catch (e) { st.textContent = "Couldn't copy automatically; opening " + name + "."; }
        var url = base;
        if (prefill && encodeURIComponent(text).length < 6000) url = base + "?q=" + encodeURIComponent(text);
        window.open(url, "_blank");
      };
      row.appendChild(b);
    }
    go("Gemini", "https://gemini.google.com/app", false);
    go("ChatGPT", "https://chatgpt.com/", true);
    go("Claude", "https://claude.ai/new", true);
    box.appendChild(t); box.appendChild(row); box.appendChild(st); panel.appendChild(box);
  }

  // Apple Health / Shortcuts buttons do nothing on Android
  if (/Android/i.test(navigator.userAgent)) {
    var css = document.createElement("style");
    css.textContent = ".actions,#stepsPaste,#toHealthNote,#toHealthTxt,#syncHealth,#syncHealth + .small{display:none!important}";
    (document.head || document.documentElement).appendChild(css);
  }


  // ---------- Android: import steps from Health Connect ----------
  function addHealthConnect() {
    var panel = document.getElementById("stepsPanel");
    var cap = window.Capacitor, H = cap && cap.Plugins && cap.Plugins.Health;
    if (!panel || !H || !/Android/i.test(navigator.userAgent) || document.getElementById("hcBtn")) return;
    var b = document.createElement("button"); b.id = "hcBtn"; b.type = "button"; b.className = "actbtn health";
    b.style.width = "100%"; b.textContent = "\u2193 Import steps from Health Connect";
    var st = document.createElement("div"); st.className = "small"; st.setAttribute("role", "status");
    st.textContent = "Reads the last 14 days of steps from Health Connect (Samsung Health, Google Fit, watches).";
    b.onclick = async function () {
      st.textContent = "Connecting\u2026";
      try {
        var av = await H.isHealthAvailable();
        if (av && av.available === false) { st.textContent = "Health Connect isn't available. Install or update it from Google Play."; return; }
        await H.requestHealthPermissions({ permissions: ["READ_STEPS"] });
        var end = new Date(), start = new Date(); start.setDate(start.getDate() - 13); start.setHours(0, 0, 0, 0);
        var r = await H.queryAggregated({ startDate: start.toISOString(), endDate: end.toISOString(), dataType: "steps", bucket: "day" });
        var rows = (r && r.aggregatedData) || [], n = 0;
        rows.forEach(function (x) {
          var v = Math.round(Number(x.value) || 0), s = ds(new Date(x.startDate));
          if (v <= 0) return;
          var d = day(s); d.steps = v; days[s] = d; saveDay(s); n++;
        });
        st.textContent = n ? "Imported steps for " + n + " day(s)." : "No steps found. Make sure your step source writes to Health Connect and that you allowed Cut Log access.";
      } catch (e) { st.textContent = "Couldn't read Health Connect: " + (e && e.message ? e.message : e); }
    };
    var anchor = document.getElementById("syncHealth");
    panel.insertBefore(st, anchor); panel.insertBefore(b, st);
  }

  // ---------- settings dialog ----------
  function build() {
    var btn = document.createElement("button");
    btn.textContent = "\u2699 AI";
    btn.setAttribute("aria-label", "AI and data settings");
    btn.style.cssText = "padding:7px 12px;border-radius:999px;border:0;background:var(--surface,#1c1c1e);color:var(--ink,#f2f2f7);font:600 14px var(--body,system-ui);cursor:pointer;align-self:center";
    var dlg = document.createElement("dialog");
    dlg.style.cssText = "width:min(92vw,420px);border:1px solid #dcdfda;border-radius:12px;padding:16px;font:15px system-ui;color:#1c2128;background:#fff";
    var h1 = document.querySelector("header.top h1");
    if (h1 && h1.parentNode) h1.parentNode.insertBefore(btn, h1.nextSibling); else document.body.insertBefore(btn, document.body.firstChild);
    document.body.appendChild(dlg);
    function field(label, el) {
      var w = document.createElement("label"); w.style.cssText = "display:block;margin:10px 0 0;font-weight:600;font-size:13px";
      w.textContent = label; el.style.cssText = "display:block;width:100%;box-sizing:border-box;margin-top:4px;padding:9px;font:15px system-ui;border:1px solid #dcdfda;border-radius:8px";
      w.appendChild(el); return w;
    }
    function render() {
      var s = settings(); dlg.innerHTML = "";
      var h = document.createElement("h3"); h.textContent = "AI & data"; h.style.margin = "0 0 4px"; dlg.appendChild(h);
      var quick = document.createElement("input"); quick.type = "text"; quick.placeholder = "Paste any API key here";
      quick.autocomplete = "off"; quick.autocapitalize = "off"; quick.spellcheck = false;
      dlg.appendChild(field("Quick connect: just paste your key", quick));
      var links = document.createElement("p"); links.style.cssText = "font-size:13px;margin:8px 0 0";
      links.innerHTML = 'Get a key: <a target="_blank" rel="noopener" href="https://aistudio.google.com/apikey">Gemini (free tier)</a> \u00b7 <a target="_blank" rel="noopener" href="https://platform.openai.com/api-keys">ChatGPT</a> \u00b7 <a target="_blank" rel="noopener" href="https://console.anthropic.com/settings/keys">Claude</a>';
      dlg.appendChild(links);
      quick.oninput = function () {
        var k = quick.value.trim(), p = /^sk-ant-/.test(k) ? "anthropic" : /^AIza/.test(k) ? "gemini" : /^sk-/.test(k) ? "openai" : null;
        if (!p || k.length < 20) return;
        var n = settings(); n.provider = p; n.keys[p] = k; save(AI_KEY, n); render();
        var m = dlg.querySelector("p[data-msg]"); if (m) m.textContent = "Connected to " + PROVIDERS[p].label + ". Tap Test to check.";
      };
      var sel = document.createElement("select");
      Object.keys(PROVIDERS).forEach(function (k) { var o = document.createElement("option"); o.value = k; o.textContent = PROVIDERS[k].label; if (k === s.provider) o.selected = true; sel.appendChild(o); });
      dlg.appendChild(field("AI for chat, photos and lookup", sel));
      var key = document.createElement("input"); key.type = "password"; key.autocomplete = "off"; key.value = s.keys[s.provider] || "";
      dlg.appendChild(field("API key (stored only on this phone)", key));
      var model = document.createElement("input"); model.placeholder = s.provider === "gemini" ? "Auto (newest Gemini Flash)" : (PROVIDERS[s.provider].model || "model name"); model.value = s.models[s.provider] || "";
      var dl = document.createElement("datalist"); dl.id = "cl-models"; model.setAttribute("list", "cl-models");
      (s.provider === "anthropic" ? ["claude-fable-5-2", "claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"] : []).forEach(function (m) { var o = document.createElement("option"); o.value = m; dl.appendChild(o); });
      dlg.appendChild(field("Model: leave empty for Auto, or pick one with List models", model)); dlg.appendChild(dl);
      var base = null;
      if (s.provider === "openai" || s.provider === "custom") {
        base = document.createElement("input"); base.placeholder = PROVIDERS[s.provider].base; base.value = s.bases[s.provider] || "";
        dlg.appendChild(field("Base URL", base));
      }
      var msg = document.createElement("p"); msg.setAttribute("data-msg", "1"); msg.style.cssText = "font-size:13px;color:#5f6670;margin:10px 0 0"; dlg.appendChild(msg);
      function commit() {
        var n = settings(); n.provider = sel.value;
        n.keys[s.provider] = key.value.trim(); n.models[s.provider] = model.value.trim();
        if (base) n.bases[s.provider] = base.value.trim();
        save(AI_KEY, n); return n;
      }
      sel.onchange = function () { var n = commit(); n.provider = sel.value; save(AI_KEY, n); render(); };
      function row(text, fn) {
        var b = document.createElement("button"); b.textContent = text; b.type = "button";
        b.style.cssText = "margin:10px 8px 0 0;padding:9px 12px;border-radius:8px;border:1px solid #dcdfda;background:#f3f4f1;font:600 14px system-ui;color:#1c2128";
        b.onclick = fn; dlg.appendChild(b); return b;
      }
      row("Save", function () { commit(); msg.textContent = "Saved."; });
      row("Test", async function () {
        commit(); msg.textContent = "Testing\u2026";
        try { var r = await complete(null, [{ role: "user", text: "Reply with the single word: ok" }]); msg.textContent = "Connected: " + r.slice(0, 40); }
        catch (e) { msg.textContent = "Failed (" + e.code + "). " + (e.message && e.message !== e.code ? e.message.slice(0, 160) : ""); }
      });
      row("Setup wizard", function () { dlg.close(); runWizard(true); });
      row("List models", async function () {
        commit(); msg.textContent = "Loading models\u2026";
        try {
          var ms = await listModels(); dl.innerHTML = "";
          ms.forEach(function (m) { var o = document.createElement("option"); o.value = m; dl.appendChild(o); });
          msg.textContent = ms.length + " models loaded. Tap the Model box to pick the newest.";
        } catch (e) { msg.textContent = "Couldn't list models (" + e.code + "). Type the name instead."; }
      });
      row("Close", function () { dlg.close(); });
      var hr = document.createElement("hr"); hr.style.cssText = "margin:14px 0 4px;border:0;border-top:1px solid #dcdfda"; dlg.appendChild(hr);
      var f = document.createElement("input"); f.type = "file"; f.accept = ".json,application/json"; f.style.display = "none";
      f.onchange = async function () {
        if (!f.files[0]) return;
        try { var n = importBackup(await f.files[0].text()); msg.textContent = "Imported " + n + " day(s)."; }
        catch (e) { msg.textContent = "That isn't a Cut Log export."; }
      };
      dlg.appendChild(f);
      row("Import data (JSON)", function () { f.click(); });
      row("Export data", function () {
        shareBackup(function (t) { msg.textContent = t; });
      });
    }
    openAI = function () { render(); dlg.showModal(); };
    btn.onclick = openAI;
    var st0 = settings(); if (!(st0.keys[st0.provider] || "").trim() && st0.provider !== "custom" && !needsWizard()) setTimeout(openAI, 600);
  }

  // ---------- First-run setup: goals, weight, food, then connect an AI ----------
  var openAI = function () {};
  var SETUP_KEY = "cutlog.setup.v1", FOOD_KEY = "cutlog.food.v1";
  // Real reason a call failed, so non-Claude providers aren't hidden behind a generic message
  window.AIERR = function (e, photo) {
    if (!e) return "";
    var m = (e.message && e.message !== e.code) ? String(e.message).replace(/\s+/g, " ").slice(0, 160) : "";
    var out = " [" + (e.code || "error") + (m ? ": " + m : "") + "]";
    if (photo && (e.code === "bad_answer" || /^http_4/.test(e.code || "") || /image|vision|multimodal/i.test(m))) out += " Photo logging needs a model that can see images (e.g. gpt-4o, gemini-2.5-flash, claude). Pick one in Settings → AI connection.";
    return out;
  };
  window.FOODCTX = function () {
    var f = ""; try { f = (localStorage.getItem(FOOD_KEY) || "").trim(); } catch (e) {}
    return f || "a normal mix of home-cooked and restaurant food";
  };
  function needsWizard() {
    try { if (localStorage.getItem(SETUP_KEY)) return false; } catch (e) {}
    return !Object.keys(store).some(function (k) { return k.indexOf("days/") === 0; });
  }
  function runWizard(force) {
    if (!force && !needsWizard()) return false;
    var D = (typeof DEFAULTS !== "undefined" && DEFAULTS) || { targets: { protein: 140, kcal: 1900, fat: 60, fiber: 30, steps: 7000 }, presets: [] };
    var cur = store["config/main"] || {};
    var dlg = document.createElement("dialog"); dlg.id = "setupDlg";
    dlg.style.cssText = "width:min(92vw,420px);border:1px solid #dcdfda;border-radius:12px;padding:16px;font:15px system-ui;color:#1c2128;background:#fff;max-height:92vh;overflow:auto";
    function field(label, type, ph, val, hint) {
      var w = document.createElement("label"); w.style.cssText = "display:flex;flex-direction:column;gap:4px;margin:10px 0";
      var l = document.createElement("span"); l.textContent = label; l.style.cssText = "font-weight:600;font-size:13px";
      var i = document.createElement("input"); i.type = type; i.placeholder = ph || ""; i.value = val == null ? "" : val;
      if (type === "number") { i.inputMode = "decimal"; i.step = "any"; }
      i.style.cssText = "font:15px system-ui;padding:10px;border-radius:8px;border:1px solid #dcdfda;background:#fff;color:#1c2128;width:100%;box-sizing:border-box";
      w.appendChild(l); w.appendChild(i);
      if (hint) { var h = document.createElement("span"); h.style.cssText = "font-size:12px;color:#5f6670;font-weight:400"; h.textContent = hint; w.appendChild(h); }
      dlg.appendChild(w); return i;
    }
    var h = document.createElement("h2"); h.textContent = "Welcome to Cut Log"; h.style.margin = "0 0 4px"; dlg.appendChild(h);
    var p = document.createElement("div"); p.style.cssText = "font-size:13px;color:#5f6670"; p.textContent = "Set your own targets (you can change them later). Then connect an AI for photo logging and coaching."; dlg.appendChild(p);
    var tg = cur.targets || {};
    var wIn = field("Current weight (kg)", "number", "e.g. 80", cur.startWeight && force ? cur.startWeight : "");
    var gIn = field("Goal weight (kg)", "number", "e.g. 70", cur.goalWeight && force ? cur.goalWeight : "");
    var kIn = field("Daily calories (kcal)", "number", "e.g. 2000", force && tg.kcal ? tg.kcal : "");
    var pIn = field("Daily protein (g)", "number", "auto: ~1.8 g per kg", force && tg.protein ? tg.protein : "");
    var fIn = field("What do you usually eat? (optional)", "text", "e.g. rice, dal, chicken, eggs", (function () { try { return force ? (localStorage.getItem(FOOD_KEY) || "") : ""; } catch (e) { return ""; } })(), "Helps the AI guess portions and macros for your food.");
    var msg = document.createElement("div"); msg.style.cssText = "font-size:13px;color:#b3261e"; msg.setAttribute("role", "status"); dlg.appendChild(msg);
    var bar = document.createElement("div"); bar.style.cssText = "display:flex;gap:8px;margin-top:12px;flex-wrap:wrap";
    function btn(t, primary, fn) {
      var b = document.createElement("button"); b.type = "button"; b.textContent = t;
      b.style.cssText = "font:600 15px system-ui;padding:10px 14px;border-radius:10px;border:1px solid #dcdfda;flex:1;background:" + (primary ? "#1c2128" : "#f3f4f1") + ";color:" + (primary ? "#fff" : "#1c2128");
      b.onclick = fn; bar.appendChild(b);
    }
    function done() { try { localStorage.setItem(SETUP_KEY, "1"); } catch (e) {} dlg.close(); dlg.remove(); setTimeout(function () { var s = settings(); if (!(s.keys[s.provider] || "").trim()) openAI(); }, 200); }
    btn("Save and continue", true, function () {
      var w = parseFloat(wIn.value), g = parseFloat(gIn.value), k = parseFloat(kIn.value), pr = parseFloat(pIn.value);
      if (!(k > 500 && k < 8000)) { msg.textContent = "Enter your daily calories (e.g. 2000)."; return; }
      if (w && !(w > 25 && w < 400)) { msg.textContent = "Check your weight (kg)."; return; }
      if (!pr && w) pr = Math.round(1.8 * w); if (!pr) pr = Math.round(k * 0.3 / 4);
      var t = {}; Object.keys(D.targets).forEach(function (x) { t[x] = D.targets[x]; });
      t.kcal = Math.round(k); t.protein = Math.round(pr); t.fat = Math.round(k * 0.3 / 9);
      var c = {}; Object.keys(cur).forEach(function (x) { c[x] = cur[x]; });
      c.targets = t; if (w) c.startWeight = w; if (g) c.goalWeight = g; if (!force) { c.usual = []; c.presets = D.presets || []; }
      store["config/main"] = c;
      var today = ds(new Date()), d = store["days/" + today] || { date: today, meals: [] };
      if (w && !d.weight) d.weight = w; if (!d.date) d.date = today; store["days/" + today] = d;
      try { localStorage.setItem(FOOD_KEY, fIn.value.trim()); } catch (e) {}
      save(DB_KEY, store); notify(); done();
    });
    btn("Skip", false, done);
    dlg.appendChild(bar); document.body.appendChild(dlg); dlg.showModal();
    return true;
  }

  // ---------- Settings tab extras (APK): usual food, AI and data buttons ----------
  function addSettingsExtras() {
    var box = document.querySelector("#settings > div"); if (!box || document.getElementById("foodPref")) return;
    var w = document.createElement("div"); w.style.cssText = "display:flex;flex-direction:column;gap:8px";
    var l = document.createElement("label"); l.textContent = "What I usually eat (helps the AI judge photos)";
    var i = document.createElement("input"); i.id = "foodPref"; i.type = "text"; i.placeholder = "e.g. rice, dal, chicken, eggs";
    try { i.value = localStorage.getItem(FOOD_KEY) || ""; } catch (e) {}
    i.addEventListener("change", function () { try { localStorage.setItem(FOOD_KEY, i.value.trim()); } catch (e) {} });
    l.appendChild(i); w.appendChild(l);
    var r = document.createElement("div"); r.style.cssText = "display:flex;gap:8px;flex-wrap:wrap";
    function b(t, f) { var x = document.createElement("button"); x.type = "button"; x.className = "ghost"; x.textContent = t; x.onclick = f; r.appendChild(x); }
    b("Run setup wizard", function () { runWizard(true); });
    var bst = document.createElement("div"); bst.className = "small"; bst.setAttribute("role", "status");
    bst.textContent = "Your log is only on this phone. Back it up before you uninstall.";
    b("Back up my data", function () { shareBackup(function (t) { bst.textContent = t; }); });
    var rf = document.createElement("input"); rf.type = "file"; rf.hidden = true; rf.id = "restoreFile";
    rf.onchange = async function () {
      if (!rf.files[0]) return;
      try { bst.textContent = "Restored " + importBackup(await rf.files[0].text()) + " day(s)."; } catch (e) { bst.textContent = "That isn't a Cut Log backup."; }
      rf.value = "";
    };
    b("Restore a backup", function () { rf.click(); }); r.appendChild(rf);
    w.appendChild(r); w.appendChild(bst); box.insertBefore(w, box.firstChild);
    // AI connection: one tap per provider, lives here instead of the header
    var hb = document.querySelector('button[aria-label="AI and data settings"]'); if (hb) hb.style.display = "none";
    var ai = document.createElement("div"); ai.id = "aiConn"; ai.style.cssText = "display:flex;flex-direction:column;gap:8px;padding-bottom:14px;border-bottom:1px solid var(--line)";
    var t = document.createElement("div"); t.style.fontWeight = "700"; t.textContent = "AI connection";
    var sub = document.createElement("div"); sub.className = "small"; sub.textContent = "Pick the AI you have a key for. Photos, lookups and coach chat all use it.";
    var grid = document.createElement("div"); grid.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:8px";
    ai.appendChild(t); ai.appendChild(sub); ai.appendChild(grid);
    function paint() {
      var st = settings(); grid.innerHTML = "";
      [["gemini", "Gemini"], ["openai", "ChatGPT"], ["anthropic", "Claude"], ["custom", "Other"]].forEach(function (pv) {
        var on = !!(st.keys[pv[0]] || "").trim(), cur = st.provider === pv[0] && (on || pv[0] === "custom");
        var c = document.createElement("button"); c.type = "button"; c.className = "ghost";
        c.style.cssText = "text-align:left;padding:10px;border-style:solid;" + (cur ? "border-color:var(--cal);color:var(--ink)" : "");
        c.innerHTML = "<b>" + pv[1] + "</b><br><span class='small'>" + (cur ? "\u2713 In use" : on ? "Key saved \u00b7 tap to use" : "Tap to connect") + "</span>";
        c.onclick = function () { var n = settings(); n.provider = pv[0]; save(AI_KEY, n); openAI(); };
        grid.appendChild(c);
      });
    }
    paint(); setInterval(paint, 1500); box.insertBefore(ai, box.firstChild);
  }

  // Name the connected AI (Gemini, ChatGPT, Claude...) in the page's hint text
  var AI_NAMES = { anthropic: "AI", openai: "AI", gemini: "AI", custom: "AI" };
  function nameAI() {
    var n = "AI";
    ["snapStatus", "lkStatus", "chatStatus", "snapChatIn", "chatIn"].forEach(function (id) {
      var el = document.getElementById(id); if (!el) return;
      var f = function (t) { return t.replace(/Your AI/g, "The AI").replace(/your AI/g, "the AI").replace(/Claude/g, "AI"); };
      if (el.placeholder) el.placeholder = f(el.placeholder);
      if (el.textContent && /[Yy]our AI|Claude/.test(el.textContent)) el.textContent = f(el.textContent);
    });
    var sm = document.querySelectorAll(".snapchat .small"); sm.forEach(function (e) { if (/[Yy]our AI|Claude/.test(e.textContent)) e.textContent = e.textContent.replace(/Your AI/g, "The AI").replace(/your AI/g, "the AI").replace(/Claude/g, "AI"); });
  }
  setInterval(nameAI, 700);
  function init() { build(); addOpenInApp(); addHealthConnect(); addSettingsExtras(); runWizard(false); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
