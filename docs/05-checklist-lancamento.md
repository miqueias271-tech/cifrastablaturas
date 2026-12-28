# 05 — Checklist de lançamento

Conferido em 2026-12-27 contra o código publicado:

- [x] Sem segredo no cliente/servidor (`app.js`, `_worker.js`, `functions/`)
- [x] CSP sem `'unsafe-inline'` em script; HSTS, nosniff, frame-ancestors
- [x] XSS: allowlist de acorde + escape + `textContent` (`app.js`)
- [x] SSRF: allowlist de hosts, redirect manual validado (`_worker.js`)
- [x] Timeout e teto de leitura em toda chamada externa (`fetchLimited`)
- [x] API só GET, 404 JSON, cabeçalhos nas respostas JSON
- [x] Letra nunca devolvida (só acordes/tom/capo)
- [x] Áudio/microfone/guia só no aparelho; captura só áudio, auto-stop
- [x] Sintaxe JS conferida antes de publicar (app/worker/functions/sw)
- [x] Service worker versionado, não cacheia API nem resposta de erro
- [!] Rate-limit por IP em `/api/*` — criar regra no painel Cloudflare
- [!] `_worker.js` e `functions/` duplicados — corrigir sempre nos dois
- [ ] Ligar GitHub (auto-deploy) quando o Seik criar o repositório
- [ ] Domínio próprio (decisão do Seik; hoje pages.dev)
