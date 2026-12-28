# 03 — Proteção de dados (LGPD)

| Dado | Onde fica | Para quê | Quem acessa | Retenção/exclusão |
|---|---|---|---|---|
| Biblioteca/playlist (títulos, acordes, ajustes) | `localStorage` do aparelho | tocar de novo, playlist | só quem usa o aparelho | até apagar item a item ou "Apagar biblioteca e playlist" |
| Tema claro/escuro | `localStorage` | preferência | aparelho | idem |
| Áudio enviado/microfone/guia | memória do aparelho | detectar harmonia | ninguém (não sai do aparelho) | descartado ao fechar/trocar |
| Nome da música buscada | Cloudflare → YouTube/DuckDuckGo/sites de cifra | achar vídeo e cifra de referência | esses terceiros | logs deles; resposta com cache de borda de 5 min |
| IP/logs de acesso | Cloudflare | entrega e segurança do site | conta do Seik | política da Cloudflare |

Sem cookie próprio, sem conta, sem coleta desnecessária. O player do YouTube
usa o domínio `youtube-nocookie.com`; a miniatura vem de `i.ytimg.com`.
Letra de música nunca é lida nem devolvida: a referência extrai só símbolos
de acordes, tom e capotraste.
