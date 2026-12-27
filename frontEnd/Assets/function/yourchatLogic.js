import { supabase } from "./config.js";

const API_BASE_URL = "https://yourlife-backend-a8x4wgsq6-fixhunter321s-projects.vercel.app/";
const REQUEST_TIMEOUT_MS = 20000;

const T = {
  tag: "Asisten percakapan pribadimu",
  newChat: "new Chat",
  hist: "History",
  noHist: "no History.",
  emptyT: "lets discuss",
  emptyP: "write your massage to start chat",
  ph: "write chat",
  send: "Send",
  gen: "YourChat sedang berpikir...",
  you: "Kamu",
  bot: "YourChat",
  retry: "Coba lagi",
  e_gen: "Jawaban tidak dapat diambil. Silakan coba lagi.",
  e_rate: "Terlalu banyak permintaan. Tunggu sebentar.",
  e_off: "Tidak ada koneksi internet.",
  e_auth: "Sesi login tidak valid. Silakan login ulang.",
  e_na: "Layanan YourChat tidak tersedia.",
  note: "Data transaksi YourCost tidak dikirim ke Gemini.",
  menu: "Menu",
  done: "Jawaban diterima.",
  untitled: "Percakapan baru"
};

const $ = selector => document.querySelector(selector);

const store = {
  get(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value ? JSON.parse(value) : fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {}
  }
};

let convs = store.get("yc-convs", []);
if (!Array.isArray(convs)) convs = [];

let cur = null;
let busy = false;

convs.forEach(c => {
  if (!Array.isArray(c.messages)) c.messages = [];
  c.messages.forEach(m => {
    if (m.status === "pending") {
      m.status = "failed";
      m.err = m.err || "e_gen";
    }
  });
});

const t = key => T[key] || T.e_gen;

const uid = () =>
  crypto.randomUUID
    ? crypto.randomUUID()
    : String(Date.now()) + Math.random().toString(16).slice(2);

const save = () => store.set("yc-convs", convs.slice(0, 50));

function inline(parent, text) {
  String(text || "")
    .split(/(`[^`]+`|\*\*[^*]+\*\*)/)
    .forEach(part => {
      if (!part) return;

      let element;

      if (part[0] === "`" && part.length > 2) {
        element = document.createElement("code");
        element.textContent = part.slice(1, -1);
      } else if (part.startsWith("**") && part.length > 4) {
        element = document.createElement("strong");
        element.textContent = part.slice(2, -2);
      } else {
        element = document.createTextNode(part);
      }

      parent.append(element);
    });
}

function rich(box, text) {
  String(text || "")
    .split(/```[^\n]*\n?/)
    .forEach((part, index) => {
      if (index % 2) {
        const pre = document.createElement("pre");
        const code = document.createElement("code");
        code.textContent = part.replace(/\n$/, "");
        pre.append(code);
        box.append(pre);
        return;
      }

      let list = null;

      part.split("\n").forEach(line => {
        const match = line.match(/^\s*([-*]|\d+\.)\s+(.*)/);

        if (match) {
          const tag = /\d/.test(match[1]) ? "ol" : "ul";

          if (!list || list.tagName.toLowerCase() !== tag) {
            list = document.createElement(tag);
            box.append(list);
          }

          const li = document.createElement("li");
          inline(li, match[2]);
          list.append(li);
        } else if (line.trim()) {
          list = null;

          const p = document.createElement("p");
          const heading = line.match(/^#+\s*(.*)/);

          if (heading) {
            const strong = document.createElement("strong");
            inline(strong, heading[1]);
            p.append(strong);
          } else {
            inline(p, line);
          }

          box.append(p);
        } else {
          list = null;
        }
      });
    });
}

function msgEl(message) {
  const article = document.createElement("article");
  article.className = "msg " + (message.role === "user" ? "user" : "bot");

  const who = document.createElement("div");
  who.className = "who";
  who.textContent = message.role === "user" ? t("you") : t("bot");

  const body = document.createElement("div");
  body.className = "body";
  rich(body, message.content);

  article.append(who, body);
  return article;
}

function render() {
  const box = $("#msgs");
  box.replaceChildren();

  const conversation = convs.find(c => c.id === cur);

  if (!conversation || !conversation.messages.length) {
    const empty = document.createElement("div");
    empty.className = "empty";

    const heading = document.createElement("h2");
    const paragraph = document.createElement("p");

    heading.textContent = t("emptyT");
    paragraph.textContent = t("emptyP");

    empty.append(heading, paragraph);
    box.append(empty);
  } else {
    conversation.messages.forEach(message => {
      box.append(msgEl(message));

      if (message.status === "failed" && !busy) {
        const error = document.createElement("div");
        error.className = "err";
        error.setAttribute("role", "alert");

        const label = document.createElement("span");
        const retrySec = Number(message.retryAfter);
        const baseErr = t(message.err || "e_gen");
        label.textContent =
          message.err === "e_rate" && retrySec > 0
            ? `${baseErr} (${retrySec}d)`
            : baseErr;

        const retry = document.createElement("button");
        retry.className = "btn";
        retry.type = "button";
        retry.textContent = t("retry");
        retry.onclick = () => generate(conversation, message);

        error.append(label, retry);
        box.append(error);
      }

      if (message.status === "pending") {
        const loading = document.createElement("div");
        loading.className = "msg bot";
        loading.setAttribute("aria-busy", "true");
        loading.innerHTML =
          '<span class="dots" aria-hidden="true"><i></i><i></i><i></i></span>';

        const label = document.createElement("span");
        label.textContent = t("gen");

        loading.append(label);
        box.append(loading);
      }
    });
  }

  const log = $("#log");
  if (log) log.scrollTop = log.scrollHeight;
  renderList();
  $("#send").disabled = busy;
}

function renderList() {
  const list = $("#list");
  list.replaceChildren();

  if (!convs.length) {
    const p = document.createElement("p");
    p.className = "hint";
    p.textContent = t("noHist");
    list.append(p);
    return;
  }

  [...convs]
    .sort((a, b) => b.updated - a.updated)
    .forEach(conversation => {
      const row = document.createElement("div");
      row.className = "history-row";
      row.setAttribute("role", "listitem");

      const button = document.createElement("button");
      button.className = "item";
      button.type = "button";
      button.textContent = conversation.title || t("untitled");
      button.setAttribute("aria-current", String(conversation.id === cur));

      button.onclick = () => {
        if (busy) return;
        cur = conversation.id;
        closeSide();
        render();
      };

      const del = document.createElement("button");
      del.className = "delete-chat";
      del.type = "button";
      del.textContent = "×";
      del.title = "Hapus percakapan";
      del.setAttribute(
        "aria-label",
        "Hapus percakapan: " + (conversation.title || t("untitled"))
      );

      del.onclick = () => {
        if (busy) return;

        if (
          !confirm(
            `Hapus percakapan "${conversation.title || t("untitled")}" beserta seluruh pesannya?`
          )
        ) {
          return;
        }

        convs = convs.filter(item => item.id !== conversation.id);

        if (cur === conversation.id) {
          const remaining = [...convs].sort((a, b) => b.updated - a.updated);
          cur = remaining.length ? remaining[0].id : null;
        }

        save();
        render();
        $("#status").textContent = "Percakapan berhasil dihapus.";
      };

      row.append(button, del);
      list.append(row);
    });
}

async function getReply(history) {
  if (!navigator.onLine) {
    throw { code: "offline" };
  }

  const { data, error } = await supabase.auth.getSession();

  if (error || !data?.session?.access_token) {
    throw { code: "auth" };
  }

  const payloadMessage = history
    .filter(m => m.role === "user" || m.role === "assistant" || m.role === "bot")
    .slice(-8)
    .map(m =>
      `${m.role === "user" ? "Pengguna" : "YourChat"}: ${m.content}`
    )
    .join("\n\n")
    .slice(-3800);

  if (!payloadMessage.trim()) {
    throw { code: "empty" };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let response;
  try {
    response = await fetch(`${API_BASE_URL}/chat/message`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${data.session.access_token}`
      },
      body: JSON.stringify({ message: payloadMessage }),
      signal: controller.signal
    });
  } catch (err) {
    if (err?.name === "AbortError") {
      throw { code: "unavailable" };
    }
    throw { code: "offline" };
  } finally {
    clearTimeout(timeoutId);
  }

  let result = {};
  try {
    result = await response.json();
  } catch {}

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw { code: "auth" };
    }
    if (response.status === 429) {
      const retryHeader = Number(response.headers.get("Retry-After"));
      throw {
        code: "rate_limited",
        retryAfter: Number.isFinite(retryHeader) && retryHeader > 0 ? retryHeader : 0
      };
    }
    if (response.status === 502 || response.status === 503 || response.status === 504) {
      throw { code: "unavailable" };
    }

    console.error("YourChat API:", result);
    throw { code: "server" };
  }

  if (!result.reply || typeof result.reply !== "string") {
    throw { code: "empty" };
  }

  return result.reply.trim();
}

async function generate(conversation, userMessage) {
  if (busy) return;

  busy = true;
  userMessage.status = "pending";
  delete userMessage.err;
  delete userMessage.retryAfter;

  render();
  $("#status").textContent = t("gen");

  try {
    const idx = conversation.messages.indexOf(userMessage);
    const history =
      idx >= 0 ? conversation.messages.slice(0, idx + 1) : [userMessage];

    const reply = await getReply(history);

    conversation.messages.push({
      id: uid(),
      role: "assistant",
      content: reply,
      status: "completed"
    });

    userMessage.status = "completed";
    $("#status").textContent = t("done");
  } catch (error) {
    userMessage.status = "failed";
    userMessage.retryAfter = error?.retryAfter || 0;

    userMessage.err =
      error?.code === "offline"
        ? "e_off"
        : error?.code === "auth"
          ? "e_auth"
          : error?.code === "rate_limited"
            ? "e_rate"
            : error?.code === "unavailable"
              ? "e_na"
              : "e_gen";

    console.error("YourChat error:", error);
    $("#status").textContent = t(userMessage.err);
  } finally {
    busy = false;
    conversation.updated = Date.now();
    save();
    render();
  }
}

function send() {
  const input = $("#box");
  const text = input.value.trim();

  if (!text || busy) return;

  let conversation = convs.find(c => c.id === cur);

  if (!conversation) {
    conversation = {
      id: uid(),
      title: text.length > 40 ? text.slice(0, 40) + "…" : text,
      updated: Date.now(),
      messages: []
    };

    convs.push(conversation);
    cur = conversation.id;
  }

  const message = {
    id: uid(),
    cid: uid(),
    role: "user",
    content: text,
    status: "pending"
  };

  conversation.messages.push(message);

  input.value = "";
  fit();

  generate(conversation, message);
}

function fit() {
  const box = $("#box");
  box.style.height = "auto";
  box.style.height = Math.min(box.scrollHeight, 120) + "px";
}

function closeSide() {
  $("#side").classList.remove("open");
  $("#scrim").classList.remove("on");
}

function applyText() {
  $("#new").textContent = t("newChat");
  $("#side").setAttribute("aria-label", t("hist"));
  $("#menu").textContent = t("menu");
  $("#menu").setAttribute("aria-label", t("menu"));
  document.querySelector("h1 small").textContent = t("tag");
  $("#box").placeholder = t("ph");
  $("#box").setAttribute("aria-label", t("ph"));
  $("#sendlbl").textContent = t("send");
  $("#send").setAttribute("aria-label", t("send"));
  $("#note").textContent = t("note");
}

$("#new").onclick = () => {
  if (busy) return;
  cur = null;
  closeSide();
  render();
  $("#box").focus();
};

$("#menu").onclick = () => {
  $("#side").classList.add("open");
  $("#scrim").classList.add("on");
};

$("#scrim").onclick = closeSide;
$("#send").onclick = send;
$("#box").addEventListener("input", fit);

$("#box").addEventListener("keydown", event => {
  if (
    event.key === "Enter" &&
    !event.shiftKey &&
    !event.isComposing &&
    matchMedia("(pointer:fine)").matches
  ) {
    event.preventDefault();
    send();
  }
});

document.addEventListener("keydown", event => {
  if (event.key === "Escape") closeSide();
});

window.addEventListener("resize", () => {
  if (window.innerWidth > 720) closeSide();
});

cur = convs.length
  ? [...convs].sort((a, b) => b.updated - a.updated)[0].id
  : null;

applyText();
render();
