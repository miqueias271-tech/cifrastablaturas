import { json, ALLOWED, slugify, siteFor, fetchLimited } from "../_shared.js";

// Busca a cifra nos sites favoritos. Primeiro tenta o buscador público
// (DuckDuckGo HTML); se falhar, monta endereços prováveis a partir do nome
// (marcados como não confirmados). Não contorna bloqueio de nenhum site.
export async function onRequestGet({ request }) {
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
