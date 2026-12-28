import { json, fetchLimited } from "../_shared.js";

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

export async function onRequestGet({ request }) {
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
