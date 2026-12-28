# Cifras e Tablaturas — versão online (Cloudflare Pages)

Site público do Seik para tocar junto: busque a música ou cole um link do YouTube (busca a cifra
de referência sozinho), envie um arquivo de áudio, ouça pelo microfone
(celular) ou capture a guia (PC). A cifra da harmonia principal rola numa
grade de tempos, com transposição, simplificação, capotraste, diagramas,
tablaturas geradas, biblioteca e playlist de curtidas salvas no aparelho.

## Estrutura

- `index.html` + `app.js` — o site (palco, detecção de harmonia no navegador,
  biblioteca/playlist em `localStorage`, temas, responsivo, tela cheia).
  JS fora do HTML para a CSP não precisar de `'unsafe-inline'`.
- `_worker.js` — é quem responde no ar (API + assets). `functions/` é a
  cópia em formato Pages Functions: **toda correção de API vai nos dois**.
- `docs/` — os 5 documentos de segurança do projeto.
- `functions/api/video.js` — título/artista do vídeo pelo oEmbed público.
- `functions/api/youtube.js` — busca vídeos no YouTube por nome (só metadados
  públicos: título, canal, duração; sem chave de API e sem baixar áudio).
- `functions/api/buscar.js` — busca a cifra nos sites favoritos
  (Cifra Club, Bananas Cifras e afins).
- `functions/api/referencia.js` — lê a página de referência e devolve
  **só acordes, tom e capotraste** (nunca a letra).
- `manifest.webmanifest`, `sw.js`, ícones — PWA instalável.
- `_headers` — cabeçalhos de segurança (CSP liberando só YouTube e o próprio site).

Não baixamos áudio do YouTube nem contornamos bloqueio: o YouTube não entrega
o som do vídeo para outro site ouvir, por isso o link usa a cifra de
referência. A detecção de áudio roda no aparelho de quem usa.

## Publicação

Repositório `miqueias271-tech/cifrastablaturas`, ligado ao projeto
Cloudflare Pages `cifrastablaturas` (cifrastablaturas.pages.dev):
cada push na branch `main` publica sozinho (deploy automático).

- Build: `node build.mjs`, saída em `dist/`.
- Os binários (modelo `crema/crema.onnx` e ícones PNG) ficam no
  repositório em base64 (`*.b64`), porque o envio pelo conector do
  GitHub só aceita texto UTF-8; o `build.mjs` decodifica para `dist/`
  e confere o MD5 do modelo antes de publicar.
- `_worker.js` (Advanced Mode) vai na raiz de `dist/` e é quem
  responde no ar (API + assets); `functions/` é a cópia equivalente.
- A pasta `crema-build/` (conversão do modelo, ~1,8 GB de
  intermediários) fica só na máquina do Seik, fora do repositório.

## Diferenças para a versão do Muse

- Biblioteca e playlist ficam salvas **neste aparelho** (localStorage), não
  num servidor — trocar de aparelho não leva as músicas junto.
- A busca de referência roda nas Pages Functions deste site.

## Reconhecimento de acordes — pesquisa e decisão (2026-12-27)

Comparados BTC, ChordMini/ChordNet, CREMA, Chordino/NNLS, madmom, Beat This!,
Basic Pitch e Demucs (precisão, licença dos pesos, tamanho, navegador):

- **BTC** (Park et al., ISMIR 2019): o aberto mais forte (~77–82% de
  fundamental no campo todo), código MIT, mas os pesos foram treinados em
  anotações CC BY-NC-SA (Isophonics etc.) — conversões honestas marcam os
  pesos como não comerciais. Não embutir sem aviso/aceite.
- **ChordMini/ChordNet 2E1D**: ONNX de ~17 MB declarado MIT e já rodando no
  navegador (ONNX Runtime Web), mas a proveniência dos dados de treino não é
  documentada e o front-end CQT precisa casar com o do librosa (host WebGPU
  teve defeitos em Adreno). Candidato, com ressalva.
- **CREMA** (McFee & Bello, ISMIR 2017): CRNN pequeno, ISC/BSD.
  **Implementado em 2026-12-27** como motor neural opcional (Ajustes →
  Motor de reconhecimento, desligado por padrão): pesos oficiais
  (bmcfee/crema, BSD 2-Clause) convertidos por nós para ONNX
  (`crema-build/convert_crema.py`; GRU refeito via Scan na fórmula exata
  do Keras, porque o operador GRU do ONNX diverge), HCQT calculado no
  navegador igual ao pumpp (44100 Hz, hop 4096, 216 bins, harmônicos
  1 e 2, dB ref=máximo). Download único de ~13 MB (modelo 2,1 MB +
  ONNX Runtime Web 1.20.1 MIT, WASM sem threads/WebGPU), guardado no
  aparelho (Cache Storage `crema-v1`); análise roda no aparelho.
  Validado em bandas simuladas: Sempre Assim, Kiss Me e C–Am–F–G com
  todas as fundamentais certas por compasso. Detector clássico e
  referência continuam como reserva/comparação.
- **Chordino/NNLS**: GPL-2.0; seguimos a ideia (desconto de harmônicos) com
  código próprio, sem copiar o plugin.
- **madmom**: modelos CC BY-NC-SA — fora.
- **Beat This!** (CPJKU, ISMIR 2024): código e pesos MIT; `small0` ~8–10 MB
  em ONNX. Candidato para tempo/compasso depois do CREMA.
- **Basic Pitch** (Spotify): Apache-2.0, modelo de 230 kB, roda no
  navegador; serve para notas/tablatura, não substitui o reconhecedor de
  acordes em banda cheia.
- **Demucs/htdemucs**: separar voz/baixo antes de cifrar ajudaria, mas são
  ~90–172 MB e a licença dos pesos é disputada (MIT declarado por uns,
  "research only" por outros) — pesado demais para o celular agora.

Hoje o motor padrão é: detector próprio reforçado (baixo na fundamental, desconto
de harmônicos, compressão do cromagrama, decisão por tempo, tom por trecho)
+ híbrido com cifra de referência alinhada aos tempos detectados. A
arquitetura (`CHORD_ENGINE`) aceita plugar o CREMA sem mudar o resto.

Fontes: github.com/jayg996/BTC-ISMIR19 · huggingface.co/cstr/btc-chords-GGUF ·
github.com/ptnghia-j/ChordMini · huggingface.co/musetric/chordmini-onnx ·
github.com/bmcfee/crema · huggingface.co/thebluescreen/crema-chords-onnx ·
github.com/CPJKU/beat_this · github.com/CPJKU/madmom ·
github.com/spotify/basic-pitch · selektaudio.com/chord-recognition

## v10 (2026-12-28) — menu lateral, motor visível, busca de volta

- Menu lateral esquerdo recolhível no PC, gaveta no celular; seletor
  Clássico × Neural CREMA visível no menu e no Palco (trocar reaplica).
- **Causa da busca quebrada:** o deploy do CREMA subiu `_worker.js` como
  asset comum, sem o campo `_worker.js` do deployment — as APIs caíam no
  fallback HTML. Publicar sempre com `crema-build/publish_v10.py`
  (assets + `_worker.js`/`_headers`/`_routes.json` como campos próprios;
  em Advanced Mode o worker reproduz os cabeçalhos do `_headers`).
- CREMA agora colapsa para tríade ("Só a base") e funde com o clássico por
  tempo (voto ponderado + baixo + tom do trecho, troca preferindo tempo 1);
  offset estima a fase do compasso, não só do tempo. Sintético: 14/14
  fundamentais (G–C–Am, A–D–Bm, C–Am–F–G) antes e depois do colapso;
  melodia F#m7/Em7 forte empurra a qualidade para maj7, não a raiz.
