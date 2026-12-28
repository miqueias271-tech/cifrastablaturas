# 02 — Autenticação

Não há login, conta, senha nem sessão: é um site público de uso pessoal.
Nenhuma rota mostra dado de outro usuário porque não existe dado no servidor.

- Biblioteca e playlist ficam no `localStorage` do aparelho de quem usa.
- Microfone e captura de guia pedem permissão do navegador a cada uso;
  o áudio é analisado no aparelho e nunca enviado.
- APIs (`/api/video|buscar|referencia|youtube`) são públicas e somente
  leitura (GET), com validação de entrada e allowlist de hosts.
- Quem publica é o Seik, pela conta Cloudflare dele (direct upload).
