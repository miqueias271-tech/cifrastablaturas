# 01 — Segurança (Cifras e Tablaturas, Cloudflare)

Site público pessoal, sem conta e sem banco. Código: `index.html` + `app.js`
(cliente), `_worker.js` (API no ar) e `functions/` (cópia Pages Functions —
manter os dois iguais a cada correção).

## Correto hoje (conferido no código, 2026-12-27)
- Nenhum segredo no cliente nem no servidor: sem chave de API, token ou senha.
  Busca de vídeo/cifra usa páginas públicas e oEmbed, sem baixar áudio.
- CSP sem `'unsafe-inline'` em `script-src` (JS em `app.js` da própria origem; `'wasm-unsafe-eval'` + `blob:` só para o runtime ONNX do motor neural opcional CREMA, baixado da própria origem com aceite do usuário e guardado no aparelho;
  só o script oficial do YouTube), `object-src 'none'`, `base-uri 'self'`,
  `form-action 'self'`, `frame-ancestors 'none'` + `X-Frame-Options: DENY`,
  HSTS, `nosniff`, Permissions-Policy mínima (microfone/guia só `self`).
- Acorde colado/salvo não vira HTML: qualidade validada por allowlist em
  `parseChord` e escape (`esc()`) nos diagramas; títulos via `textContent`.
- Leitura de referência: allowlist de 4 hosts (apex + www), HTTPS, sem porta
  nem credenciais na URL, redirect seguido à mão validando cada salto,
  timeout de 8 s e teto de leitura em stream em toda chamada externa.
- API só GET, rota desconhecida 404 JSON, cabeçalhos de segurança também nas
  respostas JSON, sucesso com cache de borda curto (5 min), erro `no-store`.

## Falta / atenção
- [!] Sem rate-limit por IP nas APIs (proxy público de busca). Mitigação
  atual: cache de borda + `Sec-Fetch-Site` contra disparo cross-site.
  Recomendado: regra de rate-limit no painel Cloudflare para `/api/*`.
- [!] `style-src 'unsafe-inline'` permanece (há `style=` no HTML); risco baixo.
- [!] Script do YouTube roda na página (sem SRI, arquivo dinâmico) — inerente
  ao player oficial; player em `youtube-nocookie.com`.

## Se algo vazar
Não há segredo para vazar. Se o domínio for abusado como proxy: ativar
rate-limit/Under Attack no Cloudflare e, em último caso, pausar o projeto.
