@AGENTS.md

<!-- claude-reflect: learned rules (saved from the band; edit freely) -->
## Regras aprendidas

Estas regras complementam o `AGENTS.md`. Se houver conflito, vale o `AGENTS.md`.

**Registro e fluxo**
- Depois de qualquer mudança no projeto, atualize o `context.md`, o fichário e a nota de sessão do vault na hora, e não só no fim da sessão. Assim um limite de uso não faz perder nada (autor, 23/10/2026).
- Nenhum post vai para aprovação sem legenda pronta. A legenda contextualiza o criativo e não repete o texto dele. Use só informação real e verificada, nunca dado de exemplo ou placeholder.
- Pedidos de ajuste de criativo do Grana vão para `ajustes.md` como itens do que não fazer, e saem da lista de pedidos. Se o arquivo não existir, crie-o.
- Mudança que quebra comportamento que já funciona não entra. Toda mudança precisa evitar regressão e manter o que passa em verde.

**Criativos e telas**
- Ao classificar peças do Grana, trate imagem 9:16 como possível capa de Reels, além de Story.
- Mockup e recorte de tela seguem a regra 23 do `AGENTS.md`. Não use CSS 3D e mantenha a proporção real do aparelho (celular nunca maior que o notebook).
- Para capas de Reels, combine o estilo e o brilho do vídeo da série. Varie alguns aspectos de cada vídeo, mas mantenha o estilo geral.
- Conteúdo essencial fica dentro da área segura de 1080×1440 px. Em Reels, fica dentro do quadro de 1080×1920 px.
- Sempre coloque o símbolo R$ junto ao número do preço, na interface e na copy.
- Siga o design system em toda mudança de interface. Crie elemento visual novo só quando o design system não tiver o necessário.
- Nunca crie bloco novo nas telas do Grana para aviso, confirmação ou pergunta. Use janela flutuante, como a de confirmação de aviso bancário (autor, 07/11/2026).
- Visões da carteira: "Principal" conta só os lançamentos da carteira Principal e a sobra confirmada. "Total" soma todas as carteiras e conta a sobra uma vez. Com uma carteira só, as duas mostram os mesmos números (autor, 08/11/2026).
- Débito e crédito ficam separados: categorias de débito só na aba débito, e de crédito só na aba crédito.

**Carrossel e rotas**
- A rota de agendamento de carrossel (painel → RPC → executor v4 → Graph; carrossel v9, de 19/10) é a referência comprovada. Melhorias são permitidas, mas precisam manter esse caminho funcionando, com teste de regressão e rollback pronto para a v4.

**Redirecionamento e landing**
- Nunca redirecione o usuário nem abra janela para outro destino além do checkout da Cakto.
- Exceções na landing (autor, 22/10/2026): botão "Entrar" do cabeçalho; links do rodapé (Criar conta, Baixar o app, Entrar, Termos de Uso, Privacidade, Excluir dados); link do Instagram, em nova aba.

**Painel admin (fora do escopo atual)**
- Quando o painel voltar ao escopo: aprovar um item o move sozinho para a lista de aprovados, sem passo manual.

**Planos (não conferido no `PRODUCT.md`; confirmar com o autor)**
- Todo plano do Grana tem 7 dias grátis; a cobrança começa só depois do fim do teste.
- O plano semestral tem no máximo 3 carteiras, contando a principal, que não pode ser apagada.
- Nunca limite o histórico de transações por plano. O plano mensal tem só 2 cartões. Todos os widgets ficam no plano semestral.
- Usuários testers migram para o app da Play Store como legados, com acesso anual vitalício. Usuários que chegam depois dos testers pagam os planos.

**Financeiro e Granabô**
- Salário com data futura: vale a regra 20 do `AGENTS.md` ("Saldo atual" e "Livre para gastar" têm regras diferentes).
- O Granabô nunca recomenda investimentos, empréstimos ou estratégias financeiras, porque isso é proibido por lei e regulamentos.
- Lançamento por áudio: registre sem confirmação quando a leitura for perfeita; se não for, mande para o sino de notificações. Confirmar com o autor, porque a regra 13 do `AGENTS.md` trata do mesmo tema.

**Branches, builds, Supabase e segredos**
- Duas branches: `main` é a que os usuários atuais usam; `play-store` é o próximo lançamento. Não misture as duas, e testes ficam só na `play-store` (regra 10 do `AGENTS.md`).
- Build só com pedido explícito do autor. O limite semanal está na regra 22 do `AGENTS.md`.
- Instale o APK só depois que as builds de produção e de APK estiverem verdes. Antes disso, reporte o APK como conferido e aguardando o aparelho.
- Trabalho da Play Store não pode afetar os usuários atuais: mudanças incrementais, ajustando a cada passo.
- Supabase: somente leitura para os agentes (gate; regra 11 do `AGENTS.md`).
- Nunca commite o `.env` e nunca imprima credenciais no código.
<!-- end claude-reflect -->
