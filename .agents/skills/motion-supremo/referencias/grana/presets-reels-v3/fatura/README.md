# Fatura e parcelas: reedição v3 (estilo novo, 25/10/2026)

Pedido do autor: reeditar só este Reels num estilo totalmente novo, sem moldura realista de celular e sem gravação de tela; cards do app em HTML; mais 3D, texto cinético, transições fluidas, nada parado mais de 2 s, gancho forte nos primeiros 5 s, proposta de assistente de finanças pessoais clara. Roteiro e voz mantidos.

- Referências: 9 vídeos em E:/Grana/marketing/Referencias Motion, vistos quadro a quadro (4 q/s) e com transientes/andamento medidos por sinal. Não houve escuta humana.
- Cards e telas: HTML com dados reais da conta de teste (telas Crédito e Início de 23/10): R$ 722,85, compras 1/3, Livre R$ 719,81/dia, vence 02 nov 2026.
- Celular estilizado 3D desenhado em CSS (o autor pediu abandonar a moldura realista; a regra 23 reprovava CSS 3D: fica para o autor decidir).
- Voz: v2-narracao-final.wav original inteiro em t=0, sem retime. Trilha: v2-trilha.wav do Beacon (electro 124 BPM, local), cortada 0,441 s para a batida cair em t=0. SFX: Editonny e Beacon.
- Render: captura determinística a 120 q/s misturada em pares para 60 q/s (motion blur). 19,75 s, 1080x1920, H.264 yuv420p, AAC 48 kHz estéreo, -14,05 LUFS, TP -1,5 dBTP.
- QA: folha-final.png vista; 0 quadro escuro; maior trecho sem movimento 0,6 s; larguras de legenda medidas no navegador (nenhuma acima de 1000 px). OCR e escuta não feitos.
- Projeto completo e scripts: E:/Grana/temporarios/reels-fatura-v3 (galeria.html serve a produção no portal do canvas).

## Refino de 25/10/2026 (pedido do autor após assistir)
- Card Livre para gastar: valores passavam da borda direita (linhas com 986 px num card de 1010); agora 916 px.
- Cards de compra: a etiqueta 1/3 crescia sobre o valor; valor desceu para a segunda linha e a etiqueta cresce no máximo 1,15x a partir da esquerda.
- Card "Vence em": texto encostado na borda; card mais largo, mais para dentro e menos à frente na profundidade.
- Selo 1/3: "Notebook de trabalho" cortado e card perto da borda do quadro; celular reduz e recua no trecho para não cortar "Crédito".
- Varreduras automáticas novas: checar.py (texto fora do card e sobreposições dentro do card) e bordas.py (card perto da borda do quadro), 0,1 em 0,1 s. Restam só quadros de entrada/saída e a passagem pela câmera, que são intencionais.
