# Raul Kart

Jogo de corrida de kart em 3D com o Raul e seus amigos. Roda no navegador do computador e, no celular,
também como app instalado (PWA), do mesmo jeito que o [Raul's World](https://github.com/neybarao/raul-s-world).

Jogar: https://neybarao.github.io/raul-kart/

## O que já funciona
- As **8 pistas** completas, com o traçado exato do layout e 3 voltas: **Vila dos Brinquedos** (469 m), **Praia dos Coqueiros** (440 m), **Bosque Encantado** (491 m), **Parque das Cachoeiras** (446 m), **Reino das Bolinhas** (511 m), **Aquário Azul** (455 m), **Neve no Chile** (464 m) e **Colinas da Toscana** (462 m).
- Os **8 pilotos e 8 karts** em 3D. Dá para escolher qualquer um; os outros sete são os rivais.
- Direção assistida: o kart acelera sozinho e a criança só usa as setas. Soltando tudo, ele termina a corrida.
- Estrelas e distância enchem o **nitro**. As caixas-surpresa dão **mola** (pulo com impulso) ou **bolha** (proteção).
- Contagem, voltas, classificação, minimapa, pausa, ajustes e tela de chegada sem mensagem punitiva.
- Som e música originais, sintetizados na hora (`src/audio.ts`).

Os traçados estão em `src/data/tracks/` e os testes simulam uma corrida em cada um.

## Controles
- **Computador:** ← → ou A/D dirigem, Espaço ou Shift nitro, X ou E item, ↓ ou S freia, P ou Esc pausa, M liga/desliga o som.
- **Celular:** setas embaixo à esquerda, item e nitro à direita. Funciona deitado e em pé.

## App (PWA)
- **Android (Chrome):** menu ⋮ → "Instalar app" ou "Adicionar à tela inicial".
- **iPhone (Safari):** compartilhar → "Adicionar à Tela de Início".
- **Atualizações:** cada publicação gera `version.json` e `sw.js` novos e o jogo se atualiza sozinho, mas nunca no meio de uma corrida.
- **Offline:** depois da primeira visita dá para jogar sem internet.

## Desenvolvimento
```bash
npm install
npm run dev      # http://localhost:5173 (e na rede local, para testar no celular)
npm test         # geometria das pistas, voltas, nitro e corridas simuladas
npm run build    # confere os tipos e gera dist/
```
Cada push na `main` testa e publica no GitHub Pages (`.github/workflows/deploy.yml`).

## Estrutura
- `src/game/`: regras e física (sem desenho). Os números de jogabilidade ficam em `config.ts`.
- `src/render/`: Three.js. `toy.ts` (material e formas macias), `kartModel.ts` (KartBase), `driverModel.ts`,
  `trackMesh.ts` (asfalto, zebras e cercas), `scenery.ts` (o que os mundos têm em comum), `vila.ts` e `props.ts`,
  `praia.ts`, `beachProps.ts` e `water.ts`, `bosque.ts`, `forestProps.ts`, `forestLight.ts` e `stream.ts`,
  `cachoeiras.ts`, `parkProps.ts` e `cascade.ts`, `reino.ts`, `foamProps.ts` e `balls.ts`,
  `aquario.ts`, `aquarioProps.ts`, `aquarioWater.ts` e `aquarioFauna.ts`, `neve.ts`, `snowProps.ts` e `snowPeaks.ts`,
  `toscana.ts`, `tuscanProps.ts` e `tuscanSky.ts` (cenários), `stage.ts` (câmera, luz, efeitos).
  Mundo novo: uma função que devolve `World`, registrada em `WORLDS` (`stage.ts`), e `data` em `src/data/tracks.ts`.
  Céu e sol próprios (como o pôr do sol da Toscana) vão em `World.sky`; sem isso vale o céu azul de sempre.
- `src/ui/`: telas e HUD em HTML. `src/data/`: pilotos e pistas.
- `docs/`: especificações originais. `tools/import_material.py` converte o material de referência em dados e miniaturas.

## Modelos 3D
Karts e cenário são modelados por código a partir das folhas de referência.

Os oito pilotos são feitos da própria folha de personagem: `tools/pilot_mesh.py` tira o volume das silhuetas de frente e
de perfil e projeta a arte original em volta (frente, lado e costas). O que se solta da cabeça vira peça própria: cachos do
Raul, coques da Luna, óculos do Bento, presilha da Mei, tranças da Maya, aba do boné do Tom, orelhas e focinho do Nunu.
Se a pasta tiver `<nome>-frente.png`, `<nome>-perfil.png` e `<nome>-costas.png`, a textura vem dessas imagens grandes,
encaixadas sobre a folha; as medidas continuam as da folha. As outras quatro expressões
saem de `<nome>-risada.png`, `-susto`, `-determinacao` e `-tristeza`, no mesmo enquadramento da frente; sem elas, da parte de baixo da folha.
A íris é retirada da arte e desenhada no shader (`pilotModel.ts`), para o olho se mexer, piscar e brilhar.
`mood.ts` decide a expressão: riso no turbo e na chegada, susto no esbarrão, concentração na curva, tristeza curta ao ser passado.
Cada ponto da malha sabe se é pele, cabelo, tecido ou plástico: o shader dá relevo e brilho próprios a cada um.
Há duas texturas por piloto: `<nome>-hd.webp`, só para quem está em destaque (vitrine ou jogador), e `<nome>.webp`, para os rivais.
O resultado fica em `public/pilots`. Para refazer um deles:

```
pip install numpy scipy scikit-image pillow fast-simplification
python3 tools/pilot_mesh.py luna <pasta com as folhas>
```

As medidas de cada um ficam em `PILOTS`, no mesmo arquivo. Se o download de um piloto falhar, `driverModel.ts` monta
uma versão simples por código no lugar.

## Efeitos visuais
| Efeito | Como está |
|---|---|
| Procedural noise | asfalto, grama, folhagem e desgaste leve de plástico e madeira |
| Normal, roughness e AO | brita, marcas de pneu e rugosidade no asfalto; folhinhas com relevo na grama e nas copas; oclusão simulada nas cores dos vértices |
| HDRI sky | luz e reflexos gerados a partir do próprio céu do jogo; Aquário Azul, Neve no Chile e Colinas da Toscana têm céu próprio |
| Soft shadows | sombra em tempo real em volta do jogador; dali em diante vale um mapa feito uma vez, ao montar a pista (`shadows.ts`) |
| Ambient occlusion | sombra de contato onde os objetos encostam, em meia resolução (`post.ts`); desliga sozinha se o aparelho não acompanhar |
| Subsurface scattering | versão leve: luz nas bordas de pele, folhas e plástico |
| Caustics | reflexo ondulado da água no piso do Aquário Azul: duas teias de luz que se cruzam no shader |
| Particles | estrelas, nitro, grama, confete, luzinhas no ar da floresta e flocos de neve |
| Motion blur | rastro calculado pelo movimento da câmera e pela distância de cada ponto (`post.ts`), mais forte no nitro; pilotos e karts ficam nítidos. "Menos movimento" nos ajustes desliga |
| Color grade | dentro do tone mapping, sem custo extra |
| Planar reflection | no mar da Praia dos Coqueiros; desliga sozinho se o aparelho não acompanhar |
| Volumetric light | raios de sol entre as copas do Bosque Encantado: faixas alinhadas com o sol que encaram a câmera; metade some sozinha se o aparelho não acompanhar |

## Bolinhas
As piscinas do Reino das Bolinhas têm milhares de bolinhas. Cada uma é um quadrado de 2 triângulos virado para a câmera,
e o shader desenha a esfera (`balls.ts`). O desenho do teto de vidro no chão também é pintado no shader, porque a sombra em
tempo real só alcança cerca de 30 m.

## Diferenças em relação às especificações
- As caixas-surpresa não estavam no layout; foram postas entre os grupos de estrelas (`ITEM_BOXES` em `config.ts`).
- Os peixes e a raia do Aquário Azul são desenhos próprios: os da ilustração lembravam personagens de um filme conhecido.
- Os rivais não tiram estrelas nem caixas da pista, para a criança sempre encontrar as dela.
- Remapear teclas ainda não existe.
