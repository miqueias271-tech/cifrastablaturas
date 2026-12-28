# 04 — Mapa de ameaças

Arquitetura: página estática + `app.js` no navegador; `_worker.js` com 4
rotas GET que consultam YouTube (oEmbed/busca), DuckDuckGo e 4 sites de
cifra permitidos. Sem banco, sem login, sem pagamento.

| Ameaça | Chance | Estrago | Mitigação atual |
|---|---|---|---|
| XSS por cifra colada/biblioteca adulterada | média | script na origem, biblioteca exposta | allowlist de qualidade + escape + CSP sem inline |
| SSRF por redirect de site permitido | baixa | GET para terceiro em nome do Worker | redirect manual validado salto a salto, sem porta/credenciais |
| Proxy aberto/abuso das APIs | média | bloqueio do IP de saída, quota | cache 5 min, só GET, Sec-Fetch-Site; falta rate-limit no painel |
| Upstream lento/gigante | média | requisição presa, memória | timeout 8 s + teto de leitura em stream |
| Arquivo de áudio malicioso/gigante | baixa | travar a própria aba | teto 100 MB/15 min, decode local |
| Captura de guia gravando vídeo | baixa | privacidade/memória | só faixa de áudio, auto-stop 15 min, chunks limpos |
| Letra reproduzida da referência | baixa | direito autoral | extração só de acordes/tom/capo, linha ≥55% acordes |
| Aparelho compartilhado lê biblioteca | média | títulos visíveis | botão apagar tudo; sem dado sensível |
