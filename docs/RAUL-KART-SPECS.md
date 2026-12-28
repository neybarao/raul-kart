# Raul Kart — memória e especificações iniciais

**Status:** conceito visual; ainda não há modelos 3D, rig, código ou pistas implementados.

## Direção acordada
- Novo jogo de corrida de kart infantil protagonizado pelo Raul, inspirado no gênero de corridas arcade, com universo e personagens originais.
- Mundo caricato, cartoon 3D, pistas fáceis e acessíveis para crianças pequenas. Não reproduzir personagens, pistas, logotipos ou recursos de outros jogos.
- Oito pilotos no total (incluindo Raul), cada um com um kart próprio. O maltês se chama **Nunu**.
- Cada piloto e cada kart possui referência visual PNG individual.
- Os veículos têm estrutura semelhante para simplificar a implementação, sem serem idênticos.

## Elenco
| ID | Piloto | Identidade visual | Kart |
|---|---|---|---|
| 01 | Raul | Cachos cobre, camiseta vermelha, bermuda cáqui | Vermelho, creme e estrela |
| 02 | Luna | Dois coques cacheados, camiseta amarela | Amarelo e azul, sol |
| 03 | Bento | Loiro, óculos redondos, camiseta turquesa | Turquesa e marinho, motivo de óculos |
| 04 | Mei | Cabelo preto curto e presilha, camiseta lavanda | Lavanda e creme, flor |
| 05 | Nico | Cabelo castanho ondulado, camiseta verde | Verde e creme, folha |
| 06 | Maya | Tranças, camiseta coral | Coral e ameixa, coração |
| 07 | Tom | Topete, boné azul, camiseta azul | Azul, raio |
| 08 | Nunu | Mascote maltês branco, camiseta laranja | Laranja e creme, patinha |

Nomes, exceto Raul e Nunu, são propostas de trabalho. Manter o visual 3D de animação, formas arredondadas, olhos expressivos e proporções infantis. Folhas contém frente, 3/4, perfil e costas, mais cinco expressões; não são malhas 3D.

## Arquitetura visual sugerida para implementação
### Pilotos
Um esqueleto humanoide reutilizável para todos, com as mesmas articulações principais, escala de referência e posição sentada. Variar a cabeça, cabelo/acessórios, tom de pele ou pelagem e roupa. Nunu pode compartilhar o rig corporal com adaptações de cabeça/orelha/cauda. Criar animações de volante, curvas, comemoração, surpresa e recuperação; expressões independentes da locomoção.

### Karts
Criar o KartBase com pontos fixos para quatro rodas, eixos, direção, posição do banco, componentes de colisão e motor decorativo. Deixar carenagem frontal, laterais, para-lamas, frente/traseira, emblemas e pintura como peças ou parâmetros substituíveis. Preservar distância entre eixos, bitola, raio de roda, volume da colisão e ligação do piloto. A primeira série de referências varia cor, grafismo, emblema e contorno sutil de painéis. Próxima revisão pode distinguir bicos esportivos, arredondados e retrô e detalhes laterais mantendo a base; essa revisão ainda não está aprovada.

Não derivar medidas precisas dos pixels das folhas geradas: definir no modelo-base coordenadas e dimensões únicas, validar as outras variações contra esse modelo. Exportar peças compartilhadas com pivôs de rodas e volante coerentes e materiais parametrizados. Usar a mesma física inicialmente para todos.

## Escopo inicial sugerido (a validar)
- Seleção de piloto e kart; uma pista curta, larga, curvas suaves, barreiras amigáveis e áreas de recuperação.
- Câmera em terceira pessoa; aceleração assistida opcional e controles grandes, simples.
- Corrida arcade com feedback visual alegre e sem punições frustrantes.
- Priorizar desempenho, legibilidade, toque e navegação em telas pequenas.
- Validar primeiro Raul + kart-base + pista de teste; depois instanciar os outros sete pares.

## Arquivos
Oito folhas de pilotos e oito folhas de karts individuais. O Raul original está em `Raul-character-sheet-3D-v1.png`; os demais usam `piloto-XX-nome.png` e os veículos `kart-XX-nome.png`. As folhas são referências conceituais, não arquivos GLB/GLTF ou modelos prontos.

## Decisões pendentes
Nome definitivo do jogo, plataforma, tecnologia de renderização, controles, pistas, regras e grau de diferenciação das carenagens.
