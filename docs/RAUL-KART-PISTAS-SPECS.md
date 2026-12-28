# Raul Kart — Especificação de layouts de pista

> Versão conceitual 1. A geometria proposta é a fonte dos 8 PNGs técnicos. As ilustrações de mundos descrevem direção de arte, não geometria de colisão. Não há ainda malha 3D, física validada ou jogo implementado.

## Catálogo

| ID | Fase | Extensão | Faixa livre | Raio mínimo de curva |
|---|---|---:|---:|---:|
| 01 | Vila dos Brinquedos | 469.5 m | 12 m | 24.7 m |
| 02 | Praia dos Coqueiros | 440.4 m | 12 m | 29.3 m |
| 03 | Bosque Encantado | 490.8 m | 12 m | 16.1 m |
| 04 | Parque das Cachoeiras | 445.7 m | 12 m | 22.5 m |
| 05 | Reino das Bolinhas | 510.9 m | 12 m | 15.9 m |
| 06 | Aquário Azul | 454.6 m | 12 m | 25.4 m |
| 07 | Neve no Chile | 464.4 m | 12 m | 16.8 m |
| 08 | Colinas da Toscana | 461.7 m | 12 m | 18.3 m |

## Como ler os mapas

- X positivo à direita e Z positivo para baixo da planta; eixo Y vertical no mundo 3D. Todos usam a mesma escala de desenho e pistas fechadas, com sentido dos ponteiros do relógio na planta.
- Largada/chegada no quadriculado; checkpoints 1, 2, 3 em ordem (25%, 50%, 75% do percurso). Setas indicam sentido, estrelas são grupos de coletáveis, faixas turquesa são zonas propostas de nitro.
- Três marcos temáticos A–C indicam posições de referência para cenografia; não representam os limites finais dos modelos. Túnel da fase 06 é uma cobertura visual da própria pista, sem mudança de nível ou caminho alternativo. Não bloquear a faixa livre.
- Todos os percursos têm faixa livre constante de 12 m, acostamento e bordas contrastantes possíveis. Sem cruzamentos, becos sem saída, saltos obrigatórios ou curvas fechadas. As alturas do terreno e elevações ficam para a futura modelagem.

## Dados para o desenvolvedor

Arquivo `raul-kart-track-layouts.json`: unidades em metros; `tracks[]` contém `spline.controlPoints` da spline cúbica periódica e `centerline` com amostras de x/z a cada 0,75 m de distância percorrida. O primeiro ponto tem s = 0 e o trecho final fecha no primeiro. A última amostra não duplica a inicial. Usar comprimento total (`length`) para módulo de s.

1. Gerar a malha do asfalto acompanhando `centerline`, interpolando suavemente pontos vizinhos e fechando o circuito. Descolar arestas em ±6 m da linha central, seguindo a normal horizontal `(-tz, tx)` do vetor tangente unitário `(tx,tz)`; altura Y inicialmente 0. Calcular normais e UVs a partir de distância acumulada, para textura contínua.
2. Usar os três checkpoints e a linha de chegada como gatilhos que cobrem a largura da pista. Pontuar volta apenas depois de atravessar os três checkpoints em ordem e na direção certa. Resetar um kart que saiu da pista ao último trecho seguro (sem perder várias voltas).
3. Para os itens de estrela, usar posição de `s` e deslocamentos transversais -3,1 m, 0 e +3,1 m. Reaparecimento entre voltas pode ser decidido no protótipo. Faixas de nitro têm 7 m de comprimento ao longo da pista e 10 m de largura; modelar como superfície visual no chão, sem obstáculo.
4. Propor partida em 2 colunas de 4 karts (2 karts por fila, espaçamento longitudinal a validar), antes da linha, usando s negativo com módulo de comprimento. Usar mesma física e colisão base nos 8 karts. Não variar a largura ou criar obstáculos dentro da estrada para compensar diferenças visuais.
5. Começar Vila dos Brinquedos como pista de tutorial, com volante assistido opcional, velocidade adequada à criança, recuperação simples e sinalização clara. Ajustar câmera, frenagem e velocidade nas curvas antes de expandir os mundos. Limites de velocidade, quantidade de voltas e regras de nitro não são decisões finais.

## Verificação geométrica efetuada

- Oito curvas fechadas com 588 a 682 amostras; verificação de segmentos não adjacentes sem interseções próprias. Espaçamento máximo entre amostras inferior a 0,77 m; linha de chegada, três checkpoints e dois boosts por fase presentes.
- Raios mínimos de centro de pista de 15,9 a 29,3 m. A menor distância entre amostras separadas por pelo menos 40 m ao longo do percurso ficou acima de 35 m, superior à largura de 12 m; as zonas de boost têm raio local de centro de pista maior que 30 m.
- As posições de cenografia propostas preservam o corredor da estrada no mapa. Validar os volumes e colliders reais no editor 3D; essa verificação não substitui playtest com crianças nem prova estabilidade da física.

## Próximo passo

Implementar um único `TrackBase` a partir dos dados desta primeira fase. Somente depois de validar condução, colisões, voltas, pickups e nitro, trocar cenário e traçado pelos outros 7 dados. Manter o mesmo pipeline de pista e temas independentes.
