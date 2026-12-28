// Utilidades das Pages Functions: busca e leitura de cifra de referência.
// Extrai SOMENTE símbolos de acordes, tom e capotraste. Nunca devolve letra.
const ALLOWED = [
  { host: "cifraclub.com.br", site: "Cifra Club" },
  { host: "bananascifras.com.br", site: "Bananas Cifras" },
  { host: "cifras.com.br", site: "Cifras.com.br" },
  { host: "vagalume.com.br", site: "Vagalume" },
  { host: "cifranet.com.br", site: "CifraNET" },
  { host: "cifratrack.com.br", site: "CifraTrack" },
];
function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      // Sucesso fica 1 dia na borda (cifra muda pouco; alivia os sites);
      // erro nunca é cacheado.
      "Cache-Control": status === 200 ? "public, s-maxage=86400, stale-while-revalidate=604800" : "no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Referrer-Policy": "no-referrer",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}
async function fetchLimited(url, { timeoutMs = 8000, maxBytes = 900000, headers = {}, redirect = "follow" } = {}) {
  const r = await fetch(url, { headers, redirect, signal: AbortSignal.timeout(timeoutMs) });
  if (!r.body) return { response: r, text: "" };
  const reader = r.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) { await reader.cancel(); break; }
    chunks.push(value);
  }
  const buf = new Uint8Array(Math.min(total, maxBytes));
  let off = 0;
  for (const c of chunks) { const part = c.subarray(0, buf.length - off); buf.set(part, off); off += part.length; if (off >= buf.length) break; }
  return { response: r, text: new TextDecoder().decode(buf) };
}
function siteFor(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" || u.port || u.username || u.password) return null;
    return ALLOWED.find((a) => u.hostname === a.host || u.hostname === "www." + a.host) || null;
  } catch { return null; }
}
async function fetchPage(url) {
  // Sem disfarce e sem contornar bloqueio: se o site recusar, devolvemos o erro.
  // Redirect é seguido à mão, validando cada salto ANTES de buscar (sem SSRF).
  let current = url;
  for (let hop = 0; hop <= 3; hop++) {
    if (!siteFor(current)) throw new Error("fora dos sites permitidos");
    const { response: r, text } = await fetchLimited(current, {
      headers: { "User-Agent": "CifrasETablaturas/1.0 (uso pessoal; leitura de acordes)", "Accept": "text/html" },
      redirect: "manual",
    });
    if (r.status >= 300 && r.status < 400) {
      const loc = r.headers.get("location");
      if (!loc) throw new Error("redirecionamento sem destino");
      current = new URL(loc, current).href;
      continue;
    }
    if (!r.ok) throw new Error("site respondeu " + r.status);
    return text;
  }
  throw new Error("redirecionamentos demais");
}
const CHORD_RE = /\b([A-G](?:#|b)?(?:maj7|7M|m7b5|m7|m9|m6|7|9|11|13|sus4|sus2|add9|dim|aug|m)?(?:\/[A-G](?:#|b)?)?)\b/g;
function extractChords(html) {
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, "\n")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
  const capoM = text.match(/capo(?:traste)?[^0-9]{0,16}(\d)\s*(?:ª|a)?\s*casa/i)
    || text.match(/capo(?:traste)?\s*(?:na|:)?\s*(\d)/i);
  const keyM = text.match(/\btom\s*:?\s*([A-G](?:#|b)?m?)\b/i);
  const chords = [];
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.length > 220) continue;
    const tokens = trimmed.split(/\s+/).filter(Boolean);
    const chordTokens = tokens.filter((t) => /^[A-G](?:#|b)?(?:maj7|7M|m7b5|m7|m9|m6|7|9|11|13|sus4|sus2|add9|dim|aug|m)?(?:\/[A-G](?:#|b)?)?$/.test(t));
    // Linha de cifra: maioria dos tokens são acordes (letra fica de fora).
    if (chordTokens.length && chordTokens.length / tokens.length >= 0.55) {
      chords.push(...chordTokens);
    }
  }
  return {
    chords: chords.slice(0, 600),
    capo: capoM ? Number(capoM[1]) : null,
    key: keyM ? keyM[1] : null,
  };
}
function slugify(s) {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}


// Título/artista do vídeo pelo oEmbed público do YouTube (sem baixar áudio).
async function videoHandler({ request }) {
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!/^[A-Za-z0-9_-]{6,20}$/.test(id)) return json({ error: "id inválido" }, 400);
  try {
    const { response: r, text } = await fetchLimited(
      "https://www.youtube.com/oembed?url=" + encodeURIComponent("https://www.youtube.com/watch?v=" + id) + "&format=json",
      { headers: { "User-Agent": "CifrasETablaturas/1.0 (uso pessoal)" }, maxBytes: 65536 }
    );
    if (!r.ok) return json({ error: "vídeo não confirmado" }, 404);
    const d = JSON.parse(text);
    return json({ title: String(d.title || "").slice(0, 300), author: String(d.author_name || "").slice(0, 200) });
  } catch {
    return json({ error: "oEmbed indisponível" }, 502);
  }
}


// Busca a cifra nos sites favoritos. Primeiro tenta o buscador público
// (DuckDuckGo HTML); se falhar, monta endereços prováveis a partir do nome
// (marcados como não confirmados). Não contorna bloqueio de nenhum site.
async function buscarHandler({ request }) {
  const q = (new URL(request.url).searchParams.get("q") || "").trim().slice(0, 140);
  if (!q) return json({ error: "consulta vazia" }, 400);
  const results = [];
  const seen = new Set();
  const push = (site, url, title, confirmed) => {
    if (seen.has(url)) return;
    seen.add(url);
    results.push({ site, url, title: title || q, confirmed: !!confirmed });
  };
  try {
    const { response: ddg, text: ddgText } = await fetchLimited(
      "https://html.duckduckgo.com/html/?q=" + encodeURIComponent(q + " cifra"),
      { headers: { "User-Agent": "Mozilla/5.0 (compatible; CifrasETablaturas/1.0; uso pessoal)" }, maxBytes: 600000 }
    );
    if (ddg.ok) {
      const html = ddgText;
      const linkRe = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
      let m;
      while ((m = linkRe.exec(html)) && results.length < 8) {
        let href = m[1].replace(/&amp;/g, "&");
        const uddg = href.match(/[?&]uddg=([^&]+)/);
        if (uddg) { try { href = decodeURIComponent(uddg[1]); } catch { continue; } }
        const title = m[2].replace(/<[^>]+>/g, "").trim().slice(0, 300);
        const site = siteFor(href);
        if (site) push(site.site, new URL(href).href, title, true);
      }
    }
  } catch {}
  if (!results.length) {
    // Endereço provável: "Artista - Música" ou "Música - Artista".
    const parts = q.split(/\s+-\s+/).map((s) => s.trim()).filter(Boolean);
    const words = q.split(/\s+/).filter(Boolean);
    const combos = parts.length >= 2
      ? [[parts[0], parts.slice(1).join(" ")], [parts.slice(1).join(" "), parts[0]]]
      : words.length >= 3
        ? [[words.slice(-2).join(" "), words.slice(0, -2).join(" ")], [words[0], words.slice(1).join(" ")]]
        : [[q, ""]];
    combos.forEach(([artist, song], idx) => {
      if (!song) return;
      const a = slugify(artist), m = slugify(song);
      push("Cifra Club", `https://www.cifraclub.com.br/${a}/${m}/`, q, false);
      push("Bananas Cifras", `https://www.bananascifras.com.br/${a}/${m}`, q, false);
      if (idx === 0) {
        // Fontes alternativas no formato mais provável: se uma bloquear,
        // a próxima é tentada, uma leitura por site.
        push("Cifras.com.br", `https://www.cifras.com.br/cifra/${a}/${m}`, q, false);
        push("Vagalume", `https://www.vagalume.com.br/${a}/${m}cifrada.html`, q, false);
        push("CifraTrack", `https://cifratrack.com.br/cifras/${a}/${m}`, q, false);
      }
    });
  }
  // Favoritos primeiro: Cifra Club, depois Bananas.
  const order = { "Cifra Club": 0, "Bananas Cifras": 1, "Cifras.com.br": 2, "Vagalume": 3, "CifraTrack": 4, "CifraNET": 5 };
  results.sort((a, b) => (order[a.site] ?? 2) - (order[b.site] ?? 2));
  return json({ query: q, results: results.slice(0, 8) });
}


// Lê uma página de cifra permitida e devolve só acordes/tom/capo.
async function referenciaHandler({ request }) {
  const url = (new URL(request.url).searchParams.get("url") || "").slice(0, 2048);
  const site = siteFor(url);
  if (!site) return json({ error: "site fora da lista permitida" }, 400);
  try {
    const html = await fetchPage(url);
    const data = extractChords(html);
    if (!data.chords.length) return json({ error: "nenhum acorde encontrado na página" }, 422);
    return json({ site: site.site, url, ...data });
  } catch (e) {
    return json({ error: String(e && e.message || e) }, 502);
  }
}



// Busca vídeos no YouTube sem chave de API e sem baixar áudio: lê só os
// metadados públicos da página de resultados (título, canal, duração).
// Se o YouTube bloquear, tenta o buscador público; se tudo falhar, devolve
// erro claro e o site oferece colar o link. Nada de contornar bloqueio.

function balancedObject(text, start) {
  // start aponta para o "{" inicial; devolve o objeto JSON completo.
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === "{") depth++;
    else if (c === "}") { depth--; if (depth === 0) return text.slice(start, i + 1); }
  }
  return null;
}

function parseYouTubeResults(html) {
  const results = [];
  const seen = new Set();
  const marker = '"videoRenderer":{';
  let idx = 0;
  while (results.length < 8) {
    const at = html.indexOf(marker, idx);
    if (at < 0) break;
    idx = at + marker.length;
    const raw = balancedObject(html, at + marker.length - 1);
    if (!raw) continue;
    let v;
    try { v = JSON.parse(raw); } catch { continue; }
    const id = v.videoId;
    if (!id || !/^[A-Za-z0-9_-]{6,20}$/.test(id) || seen.has(id)) continue;
    const title = (v.title && ((v.title.runs || []).map((r) => r.text).join("") || v.title.simpleText)) || "";
    if (!title) continue;
    const channel = ((v.ownerText && v.ownerText.runs) || (v.longBylineText && v.longBylineText.runs) || [])
      .map((r) => r.text).join("");
    const duration = (v.lengthText && v.lengthText.simpleText) || "";
    const thumbs = (v.thumbnail && v.thumbnail.thumbnails) || [];
    seen.add(id);
    results.push({
      id,
      title: title.slice(0, 300),
      channel: channel.slice(0, 200),
      duration,
      thumb: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      url: "https://www.youtube.com/watch?v=" + id,
    });
  }
  return results;
}

async function searchYouTube(q) {
  const { response: r, text: html } = await fetchLimited(
    "https://www.youtube.com/results?search_query=" + encodeURIComponent(q) + "&hl=pt-BR",
    {
      headers: {
        "User-Agent": "CifrasETablaturas/1.0 (uso pessoal; busca de vídeos)",
        "Accept-Language": "pt-BR,pt;q=0.9",
        "Accept": "text/html",
      },
      maxBytes: 1500000,
    }
  );
  if (!r.ok) throw new Error("YouTube respondeu " + r.status);
  return parseYouTubeResults(html);
}

async function searchFallback(q) {
  // Fonte pública alternativa: buscador devolvendo páginas do YouTube.
  const { response: r, text: html } = await fetchLimited(
    "https://html.duckduckgo.com/html/?q=" + encodeURIComponent(q + " site:youtube.com/watch"),
    { headers: { "User-Agent": "Mozilla/5.0 (compatible; CifrasETablaturas/1.0; uso pessoal)" }, maxBytes: 600000 }
  );
  if (!r.ok) throw new Error("buscador respondeu " + r.status);
  const results = [];
  const seen = new Set();
  const linkRe = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = linkRe.exec(html)) && results.length < 8) {
    let href = m[1].replace(/&amp;/g, "&");
    const uddg = href.match(/[?&]uddg=([^&]+)/);
    if (uddg) { try { href = decodeURIComponent(uddg[1]); } catch { continue; } }
    const idM = href.match(/youtube\.com\/watch\?[^#]*v=([A-Za-z0-9_-]{6,20})/);
    if (!idM || seen.has(idM[1])) continue;
    seen.add(idM[1]);
    results.push({
      id: idM[1],
      title: m[2].replace(/<[^>]+>/g, "").replace(/\s*-\s*YouTube\s*$/i, "").trim(),
      channel: "",
      duration: "",
      thumb: `https://i.ytimg.com/vi/${idM[1]}/hqdefault.jpg`,
      url: "https://www.youtube.com/watch?v=" + idM[1],
    });
  }
  return results;
}

async function youtubeHandler({ request }) {
  const q = (new URL(request.url).searchParams.get("q") || "").trim().slice(0, 120);
  if (!q) return json({ error: "consulta vazia" }, 400);
  try {
    const results = await searchYouTube(q);
    if (results.length) return json({ query: q, source: "YouTube", results });
    throw new Error("sem resultados");
  } catch (e1) {
    try {
      const results = await searchFallback(q);
      if (results.length) return json({ query: q, source: "buscador", results });
    } catch {}
    return json({
      error: "A busca no YouTube não respondeu agora. Cole o link do vídeo no campo acima que funciona igual.",
    }, 502);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      if (request.method !== "GET") {
        const r = json({ error: "método não permitido" }, 405);
        r.headers.set("Allow", "GET");
        return r;
      }
      // Atrito contra disparo por site alheio (não é autenticação).
      const sfs = request.headers.get("sec-fetch-site");
      if (sfs && sfs !== "same-origin" && sfs !== "none") return json({ error: "origem não permitida" }, 403);
      if (url.pathname === "/api/video") return videoHandler({ request });
      if (url.pathname === "/api/buscar") return buscarHandler({ request });
      if (url.pathname === "/api/referencia") return referenciaHandler({ request });
      if (url.pathname === "/api/youtube") return youtubeHandler({ request });
      return json({ error: "rota não encontrada" }, 404);
    }
    const assetRes = await env.ASSETS.fetch(request);
    // Advanced Mode ignora o _headers: reproduz aqui as regras dele.
    const h = new Headers(assetRes.headers);
    h.set("X-Content-Type-Options", "nosniff");
    h.set("X-Frame-Options", "DENY");
    h.set("Referrer-Policy", "strict-origin-when-cross-origin");
    h.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    h.set("Permissions-Policy", "camera=(), geolocation=(), microphone=(self), display-capture=(self), fullscreen=(self)");
    h.set("Content-Security-Policy", "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' blob: https://www.youtube.com https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline'; img-src 'self' https://i.ytimg.com; media-src 'self' blob:; connect-src 'self' https://cdn.jsdelivr.net; frame-src https://www.youtube-nocookie.com; worker-src 'self'; manifest-src 'self'; base-uri 'self'; form-action 'self'; object-src 'none'; frame-ancestors 'none'");
    if (url.pathname === "/sw.js" || url.pathname === "/index.html" || url.pathname === "/" || url.pathname === "/app.js")
      h.set("Cache-Control", "no-cache");
    if (url.pathname.startsWith("/crema/"))
      h.set("Cache-Control", "public, max-age=31536000, immutable");
    if (url.pathname === "/manifest.webmanifest")
      h.set("Content-Type", "application/manifest+json; charset=utf-8");
    return new Response(assetRes.body, { status: assetRes.status, headers: h });
  }
};
