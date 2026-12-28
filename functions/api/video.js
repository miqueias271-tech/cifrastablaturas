import { json, fetchLimited } from "../_shared.js";

// Título/artista do vídeo pelo oEmbed público do YouTube (sem baixar áudio).
export async function onRequestGet({ request }) {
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
