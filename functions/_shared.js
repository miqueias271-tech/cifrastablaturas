// Utilidades das Pages Functions: busca e leitura de cifra de referência.
// Extrai SOMENTE símbolos de acordes, tom e capotraste. Nunca devolve letra.
export const ALLOWED = [
  { host: "cifraclub.com.br", site: "Cifra Club" },
  { host: "bananascifras.com.br", site: "Bananas Cifras" },
  { host: "cifras.com.br", site: "Cifras.com.br" },
  { host: "vagalume.com.br", site: "Vagalume" },
  { host: "cifranet.com.br", site: "CifraNET" },
  { host: "cifratrack.com.br", site: "CifraTrack" },
];
export function json(data, status = 200) {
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
export async function fetchLimited(url, { timeoutMs = 8000, maxBytes = 900000, headers = {}, redirect = "follow" } = {}) {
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
export function siteFor(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" || u.port || u.username || u.password) return null;
    return ALLOWED.find((a) => u.hostname === a.host || u.hostname === "www." + a.host) || null;
  } catch { return null; }
}
export async function fetchPage(url) {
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
export function extractChords(html) {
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
export function slugify(s) {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
