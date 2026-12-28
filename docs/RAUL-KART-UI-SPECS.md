# Raul Kart — Especificações iniciais de interface

**Status:** referências conceituais estáticas para o desenvolvedor, não telas implementadas. Os nomes dos mundos e pilotos seguem a proposta atual do projeto. As regras abaixo são propostas para o MVP, ajustáveis após testar com crianças.

## Direção visual

Interface em landscape 16:9 (com layout responsivo para aparelhos com recorte e outras proporções). Estética arcade 3D original, alegre, arredondada, materiais macios, cores saturadas e sombra suave. Usar componentes com fundo marfim e texto azul-marinho, canvas azul-turquesa, seleção/amarelo e CTA vermelho; valores exatos podem ser ajustados no design system: #FFF4DB, #152B57, #08BFD9, #FFC928, #EF363B. Tipografia arredondada, extremamente legível, poucas palavras e ícones intuitivos. Não reproduzir a propriedade visual de outros jogos.

## Fluxo

1. **Seleção de piloto**: 8 cartões com foto e nome: Raul, Luna, Bento, Mei, Nico, Maya, Tom e Nunu. Seleção inicial Raul. Toque em um cartão destaca o contorno + checkmark, atualiza o nome, a prévia 3D do piloto e seu kart correspondente. Continuar leva à pista escolhida anteriormente ou à primeira disponível. Voltar retorna ao menu inicial.
2. **Seleção de pista**: 8 cartões no total. Vila dos Brinquedos, Praia dos Coqueiros, Bosque Encantado, Parque das Cachoeiras, Reino das Bolinhas, Aquário Azul, Neve no Chile, Colinas da Toscana. Cada cartão contém thumbnail original e nome em até duas linhas. Seleção por toque com destaque de cor e checkmark; o botão Correr inicia a corrida. Voltar retorna à seleção de piloto sem perder a escolha. Em telas estreitas use uma grade responsiva (2×4 ou 4×2), mantendo alvos grandes e sem sobreposição. Nenhum bloqueio obrigatório no MVP.
3. **Corrida**: depois de uma contagem regressiva 3-2-1-JÁ!, câmera em terceira pessoa atrás do kart. HUD periférico; o campo principal continua livre. Pausar congela o jogo e mostra Retomar, Reiniciar e Sair. Sair ou reiniciar pedem confirmação, Retomar não pede confirmação.
4. **Conclusão** (proposta, não desenhada): posição final, estrelas coletadas e botões Jogar de novo / Trocar pista. Comemoração para todas as posições, sem mensagem punitiva.

## HUD e estados

| Elemento | Posição | Estado/comportamento |
|---|---|---|
| Classificação | Superior esquerda | Posição atual de 1 a 8: “2º / 8”. Não atualizar antes do início da prova. |
| Volta | Abaixo da posição | “VOLTA 1/3”; três voltas por padrão no exemplo, ajustar conforme pista. |
| Coleta | Superior esquerda, ao lado da classificação | Ícone de estrela + contador acumulado. O valor 05/12 das imagens é ilustrativo. |
| Minimapa | Superior direita | Planta real da pista, marcador do jogador e os demais sete pilotos, todos diferenciados; não copiar o minimapa esquemático das imagens. |
| Pausa | Superior direita | Botão isolado do minimapa. |
| Direção | Inferior esquerda | Duas teclas de seta grandes. Pressionar mantém a direção; soltar retorna suavemente. |
| Item | Inferior direita | Slot de item único. Vazio: botão esmaecido + ícone neutro. Coletado: botão disponível, ícone do item como mola (impulso) ou bolha (proteção). Acionar uma vez consome. |
| Nitro | Inferior direita, separado do item | Medidor anelar sempre visível: 0–99% carregando; 100% pronto com brilho/ícone + “PRONTO!”; toque quando pronto inicia boost e mostra “ATIVO!” com medidor decrescente. Volta ao vazio ao terminar. |

**Controle principal sugerido**: aceleração assistida como padrão, para que uma criança conduza só com as setas. Aplicar assistência de direção e retorno à pista sem punição. Não depender de gestos complexos, derrapagem ou simultaneidade; modo avançado poderá habilitar aceleração manual/controle adicional. No desktop permitir setas/A-D e teclas para item, nitro e pausa. Incluir remapeamento.

**Nitro e itens**: no MVP, carga acumulada ao coletar estrelas e por progresso (a decidir em teste); boost breve e controlável, sem aumento agressivo de velocidade. Itens beneficentes e brincalhões, sem violência. Ícone de foguete representa aceleração, não disparo; efeitos devem ser amigáveis, sem fumaça ou flashes. Usar forma, texto e ícone para estados além da cor.

## Responsividade, acessibilidade e produção

- Separar HUD e cena 3D: camada UI independente, sem zoom de interface com a câmera. A posição do minimapa deriva da mesma geometria real usada pela pista.
- Manter margem de segurança das bordas, recortes e barras de sistema. Alvos de toque de 56×56 pt ou maiores; limitar controles a um par no lado esquerdo e um par no direito, com amplo espaçamento. Ajustar dimensões ao aparelho para não impedir visão da pista.
- Todos os botões com estado padrão, pressionado, foco, indisponível e selecionado; seleção nunca só por cor. Texto e ícones com contraste consistente sobre fundos variáveis. Sons/vibração opcionais com controles; preferência por movimento reduzido, sem tremidas e partículas intensas.
- Proporção real, roupa, cabelo, componentes, rodas e carenagens dos personagens e karts vêm dos model sheets já feitos. Os renders de UI são conceitos; efeitos, ângulo de câmera, formas de miniaturas, detalhe traseiro do kart nas telas de corrida e proporção dos controles podem diferir. Reutilizar a malha, o emblema e as cores corretas dos model sheets e os layouts técnicos reais de pista na produção. Não reconstruir a UI a partir de pixels de imagem: componentes, texto, ícones e controles devem ser nativos.
- Arquivos de referência: ui-01-selecao-pilotos.png, ui-02-selecao-pistas.png, ui-03-corrida-hud.png e ui-04-nitro-ativo.png.
