/**
 * Conteúdo de Termos de Uso, Política de Privacidade e Exclusão de Dados.
 *
 * Esta é a ÚNICA fonte de verdade destes documentos. Até 23/08/2026 o texto
 * vivia em três Edge Functions (supabase/functions/{privacy-policy,
 * terms-of-service,data-deletion}), publicadas em *.supabase.co — mas sem
 * link nenhum DENTRO do app, e sem controle de estilo (HTML solto). A Meta
 * (Configurações do app → Privacy Policy URL / Terms of Service URL /
 * Exclusão de dados do usuário) já foi atualizada para apontar pras rotas
 * novas (granaponto.com.br/privacidade, /termos, /exclusao-de-dados) e as
 * três Edge Functions antigas foram removidas — as URLs *.supabase.co não
 * respondem mais.
 *
 * Renderizado por app/termos.tsx, app/privacidade.tsx e
 * app/exclusao-de-dados.tsx, via components/LegalDocScreen.tsx. Um link
 * cruzado em texto usa a sintaxe `[rótulo](destino)`, lida por
 * TextoComLinks; `destino` começando com "/" navega dentro do app, e-mail e
 * URL externa abrem por Linking.
 */

import { ehCanalPlay } from './canal';

export type BlocoLegal =
  | { tipo: 'paragrafo'; texto: string }
  | { tipo: 'subtitulo'; texto: string }
  | { tipo: 'lista'; itens: string[] }
  | { tipo: 'passos'; itens: string[] };

export type DocumentoLegal = {
  titulo: string;
  atualizadoEm: string;
  blocos: BlocoLegal[];
};

const EMAIL_CONTATO = '[contato@granaponto.com.br](mailto:contato@granaponto.com.br)';

export const POLITICA_PRIVACIDADE: DocumentoLegal = {
  titulo: 'Política de Privacidade',
  atualizadoEm: '27 de dezembro de 2026',
  blocos: [
    {
      tipo: 'paragrafo',
      texto:
        'Grana. é um aplicativo de controle financeiro pessoal. Esta política explica quais dados o aplicativo coleta, para que servem, com quem podem ser compartilhados e como você pode acessá-los, corrigi-los ou excluí-los. A referência legal é a Lei Geral de Proteção de Dados (LGPD, Lei nº 13.709/2018).',
    },
    { tipo: 'subtitulo', texto: '1. Contato sobre seus dados' },
    {
      tipo: 'paragrafo',
      texto: `O Grana. é desenvolvido e operado de forma independente. Para dúvidas e solicitações sobre seus dados pessoais, utilize ${EMAIL_CONTATO}.`,
    },
    { tipo: 'subtitulo', texto: '2. Quais dados coletamos' },
    {
      tipo: 'lista',
      itens: [
        'Conta: e-mail e senha (a senha nunca é armazenada em texto puro; a autenticação é feita pelo Supabase Auth).',
        'Perfil: nome de exibição e, opcionalmente, uma foto de perfil.',
        'Dados financeiros que você registra: lançamentos (descrição, valor, categoria, data), contas a pagar, orçamentos por categoria e categorias personalizadas. Esses dados existem só para o app funcionar, o Grana. não tem finalidade de análise de crédito, publicidade ou repasse a terceiros para fins comerciais.',
        'Voz no app e no widget (opcional): o áudio é enviado apenas para a transcrição do comando; guardamos o recibo técnico do lançamento e não mantemos o arquivo de áudio após o processamento.',
        'Foto da nota (opcional): a câmera só é usada quando você toca em "Fotografar nota". A foto é lida no próprio aparelho e não é enviada ao Grana. nem a outro serviço. A leitura sugere o valor total, o nome do estabelecimento, a data da compra e a forma de pagamento; tudo aparece na tela para você conferir e editar, e só o que você confirma vira um lançamento. O arquivo temporário da foto é apagado assim que a leitura termina. Se o app for fechado no meio da leitura, o arquivo que sobrou é apagado na próxima vez que você abrir a câmera da nota. A leitura usa o ML Kit, biblioteca do Google que envia métricas técnicas de uso sem a foto e sem o texto lido (detalhes na seção 4).',
        'Assistente Granabô (opcional): guardamos as perguntas, respostas e memórias que você escolhe ou permite formar para manter o contexto do assistente. Esses dados podem conter informações financeiras que você escreveu na conversa.',
        'Notificações (opcional): guardamos o token técnico de push, o fuso horário, preferências de janela e o estado de entrega para enviar os lembretes que você ativou. O token pode ser removido pelo app ao sair da conta ou deixar de usar o aparelho.',
        'Avisos dos bancos, se você usa o app da Google Play (opcional): nenhum banco vem selecionado. Você escolhe os bancos do catálogo e, com seu aceite, lemos título e texto apenas dos avisos deles, inclusive com o app fechado. O acesso que o Android concede é amplo: avisos de outros apps são descartados pela origem, sem leitura do título ou do texto. Guardamos no diário deste aparelho só o trecho que parece movimentação, e ele não é enviado ao servidor. Conversas, códigos e ofertas são descartados por uma separação automática, que pode errar. Textos guardados há 7 dias ou mais são apagados ao retomar, ler ou gravar o diário. Com o app e o serviço parados, a limpeza espera a próxima execução. Uma falha de exclusão gera aviso no app para tentar novamente. Você pode apagar o diário e desligar a leitura em Perfil ou revogar o acesso no Android. Desligar não apaga lançamentos já confirmados; os dados financeiros que você confirma são sincronizados com sua conta.',
        'Atendimento por e-mail: quando você escreve para contato@granaponto.com.br ou suporte@granaponto.com.br, recebemos o seu endereço de e-mail, o nome que aparece no remetente, o assunto, o texto e os anexos da mensagem, e guardamos as respostas que trocamos com você.',
        'Aviso do app de iPhone (opcional, no site): quando você pede para ser avisado do lançamento do Grana. no iPhone, guardamos o seu nome, o seu e-mail e, se você quiser informar, o seu celular com DDD. Guardamos também o tipo de aparelho em que você preencheu (iPhone, Android ou computador), a data do pedido, a versão do texto que você aceitou e, só se você permitiu a medição no site, os parâmetros de campanha (utm) do link que trouxe você até a página. Se você marcar a caixa de novidades e ofertas, guardamos essa escolha com a data e a versão do texto. Para limitar envios repetidos e automáticos, o endereço de rede da sua conexão é transformado num código protegido por uma chave secreta, e esse código é apagado em até 3 dias. O endereço em si não fica no nosso cadastro. O Supabase, que hospeda o serviço, registra esse endereço por um tempo limitado, por segurança.',
        'Dados técnicos mínimos: identificador interno da conta, horários de criação/atualização dos seus registros e recibos técnicos de operações, para o funcionamento normal do banco de dados.',
        'Dados de acesso à conta: a data de cadastro, se o e-mail foi confirmado, a data e a hora do último login com e-mail e senha e a última vez que o app renovou a sua sessão.',
      ],
    },
    {
      tipo: 'paragrafo',
      texto:
        'O bloqueio do app por biometria/senha do aparelho (quando ativado) é verificado inteiramente pelo sistema operacional do seu celular; o Grana. não recebe nem armazena nenhum dado biométrico.',
    },
    { tipo: 'subtitulo', texto: '3. Para que usamos esses dados' },
    {
      tipo: 'lista',
      itens: [
        'Exibir seus lançamentos, contas, orçamentos e o diagnóstico financeiro dentro do próprio app.',
        'Enviar lembretes de vencimento de contas (notificações geradas e agendadas no próprio aparelho).',
        'Enviar notificações remotas de hábito e vencimento quando você ativa essa opção.',
        'Permitir o registro de lançamentos por voz no app/widget ou por texto colado, quando você opta por usar esses recursos.',
        'Sugerir, a partir da foto da nota, os campos do lançamento que você confere antes de salvar.',
        'Responder perguntas financeiras pelo Granabô, consultando somente os dados da sua própria conta e guardando o histórico para manter a conversa.',
        'Manter sua sessão conectada com segurança entre usos do app.',
        'Enviar os e-mails da sua conta (confirmação de cadastro e troca de senha) e responder às mensagens que você manda para o nosso atendimento.',
        `Consultar os dados de acesso da sua conta numa ferramenta interna da equipe, para atender você no suporte e conferir o estado da sua assinatura, e acompanhar o uso do app, conta a conta e em números totais. A base legal é a execução do contrato (LGPD, art. 7º, V) e, para o acompanhamento de uso, o legítimo interesse (LGPD, art. 7º, IX, e art. 10). Você pode se opor a esse acompanhamento escrevendo para ${EMAIL_CONTATO}.`,
        'Avisar por e-mail quando o Grana. chegar ao iPhone, para quem pediu esse aviso no site. Só quem marcou a caixa de novidades e ofertas recebe também outros e-mails sobre o Grana., e todos eles trazem um link para sair. A base legal é o seu consentimento (LGPD, art. 7º, I). O celular, se informado, fica guardado só para esse mesmo aviso e não recebe mensagens enquanto não houver um canal ligado para isso. Esse cadastro não cria uma conta no Grana. e não fica ligado a uma conta que você tenha ou venha a ter.',
      ],
    },
    {
      tipo: 'paragrafo',
      texto:
        'Não usamos seus dados financeiros para publicidade, não vendemos seus dados e não fazemos perfilamento para terceiros.',
    },
    {
      tipo: 'paragrafo',
      texto:
        'Há uma exceção, e ela fica declarada aqui: quando você chega ao nosso site por um anúncio, o endereço traz identificadores de clique (gclid, do Google, e fbclid, da Meta) e parâmetros de campanha (utm). Se você seguir dali para a compra, esses identificadores acompanham o link e informam ao Google e à Meta que aquele anúncio resultou numa venda. O que isso mede é a campanha. Nada do que você registra dentro do Grana. entra nessa medição, e quem chega ao site sem passar por um anúncio não carrega identificador de clique. Se você desligou a medição em Preferências de privacidade, esses identificadores e parâmetros não acompanham o link da compra.',
    },
    {
      tipo: 'paragrafo',
      texto:
        'No site (granaponto.com.br) usamos também o Pixel da Meta, ligado por padrão. Ele registra a sua visita à página inicial, a visualização dos preços e o início da compra, e grava no seu navegador os cookies _fbp e _fbc, que a Meta usa para ligar essas visitas aos anúncios. A Meta também recebe dados técnicos do navegador e da conexão, como o endereço IP. A base legal é o legítimo interesse em medir os nossos anúncios (LGPD, art. 7º, IX). Você pode desligar essa medição quando quiser em Preferências de privacidade, no rodapé da página inicial do site, e desligar não impede navegar nem comprar. Essa escolha fica guardada só neste navegador, por 180 dias. Depois desse prazo, ou se você limpar os dados do navegador, a medição volta a ficar ligada e você pode desligar de novo. O Pixel não existe dentro do aplicativo e não recebe nada do que você registra no Grana.',
    },
    { tipo: 'subtitulo', texto: '4. Com quem os dados são compartilhados' },
    {
      tipo: 'lista',
      itens: [
        'Supabase (banco de dados, autenticação e armazenamento de arquivos): infraestrutura que hospeda todos os dados descritos acima.',
        'Groq (Whisper), somente para transcrever mensagens de áudio enviadas pelo app ou widget, quando você usa voz. O áudio é enviado só para a transcrição e não é retido por nós após o processamento.',
        'Google (Gemini), somente para gerar a resposta textual do Granabô a partir da pergunta, do contexto da conversa e dos resultados financeiros necessários para responder. O modelo não recebe acesso direto ao banco.',
        `Google (ML Kit), biblioteca que lê a foto da nota no próprio aparelho, no Android. Segundo a documentação do Google, o ML Kit não envia aos servidores do Google a imagem, o conteúdo lido nem o resultado da leitura. A biblioteca envia ao Google métricas de diagnóstico e uso: dados do aparelho e da versão do app, um identificador por instalação, configuração e tamanho da leitura, tempo de processamento, versão do recurso, eventos e códigos de erro. O Google informa que usa essas métricas para manter, melhorar e proteger as APIs. O Grana. não recebe essas métricas. A biblioteca faz parte do app e é iniciada sempre que ele abre, inclusive pelo widget, mesmo que você não use a foto da nota. Por isso, não garantimos que nenhuma métrica seja enviada sem o uso dessas funções. A base legal desse envio é o legítimo interesse (LGPD, art. 7º, IX, e art. 10): manter a leitura da foto da nota funcionando com segurança. Você pode se opor a esse tratamento. Deixar de usar a foto da nota, que é opcional, evita as métricas dessa leitura, e você também pode escrever para ${EMAIL_CONTATO}.`,
        'Google Ads e Meta, somente se você chegou por um anúncio e seguiu dali para a compra: recebem o identificador daquele clique e a informação de que a compra aconteceu, para medir a campanha. A Meta recebe ainda, pelo Pixel, as visitas descritas na seção anterior, a menos que você desligue essa medição em Preferências de privacidade, no rodapé da página inicial do site. Nenhuma das duas recebe seus dados financeiros nem seu uso do app.',
        'Microsoft (Clarity), somente na página inicial pública do site (granaponto.com.br): recebe eventos técnicos de interação com a página (rolagem, cliques, dimensões da tela e dados técnicos do navegador) para mapas de calor e gravações da sessão. O formulário do aviso do iPhone fica oculto nessas gravações. Os cookies _clck e _clsk vêm ligados. Quando você desliga a medição em Preferências de privacidade, no rodapé da página inicial, esses cookies são apagados e o Clarity continua funcionando sem eles. A base legal é o legítimo interesse em entender como a página é usada (LGPD, art. 7º, IX). Hoje não é possível desligar o Clarity por completo pelo site. Se preferir, você pode bloqueá-lo nas configurações de rastreadores do seu navegador. Não roda no aplicativo nem recebe dados financeiros.',
        'Resend, serviço de e-mail: envia os e-mails da sua conta (confirmação de cadastro, troca de senha e avisos sobre prazo e estado da assinatura) e recebe as mensagens que você manda para contato@granaponto.com.br e suporte@granaponto.com.br. Para isso, recebe o seu endereço de e-mail e o conteúdo dessas mensagens. Os avisos de assinatura informam o prazo de acesso e como renovar ou atualizar a cobrança, sem incluir seus lançamentos, saldos, cartões ou metas. Se você pediu o aviso do app de iPhone no site, a Resend também recebe o seu nome e o seu e-mail para enviar esse aviso e, se você aceitou, as novidades e ofertas.',
        'Google (Gmail), a caixa de e-mail em que o nosso atendimento lê e responde as suas mensagens. As mensagens que você manda para o atendimento, com os anexos, e as nossas respostas ficam guardadas nessa caixa.',
        'Google Play, se você assinar pelo app da Google Play: processa a compra, o pagamento, a renovação e o cancelamento com a sua conta Google. O Grana. não recebe nem armazena dados de cartão.',
        'RevenueCat, serviço que confere as assinaturas da Google Play para o Grana.: recebe o código interno da sua conta no Grana., o histórico de compras de assinatura feitas no app (plano, recibo, datas e situação), o país aproximado, obtido pelo endereço IP, e dados técnicos do aparelho e do uso (marca e modelo, versão do sistema, idioma, versão do app e data do último uso). Usamos esses dados para liberar o plano certo e para restaurar a sua compra. Não enviamos à RevenueCat seu nome, seu e-mail nem seus dados financeiros.',
        ehCanalPlay()
          ? 'Assinaturas já vinculadas à conta: o prestador responsável pelo pagamento nos informa o e-mail usado na contratação e o estado da assinatura (ativa, atrasada, cancelada, reembolsada), só para liberar o acesso correspondente. O Grana. não recebe nem armazena dados de cartão.'
          : 'Cakto, se você assinar o Grana. como plano pago: o processamento do pagamento é feito inteiramente pela Cakto, que nos informa o e-mail usado na compra e o status da assinatura (ativa, atrasada, cancelada, reembolsada), só para liberar o acesso correspondente. O Grana. não recebe nem armazena dados de cartão.',
      ],
    },
    {
      tipo: 'paragrafo',
      texto: 'Enviamos a cada um desses serviços só os dados necessários para a função descrita no item dele. As métricas do ML Kit são coletadas pela própria biblioteca do Google, nas condições descritas no item correspondente, e não passam pelo Grana.',
    },
    { tipo: 'subtitulo', texto: '5. Por quanto tempo guardamos seus dados' },
    {
      tipo: 'paragrafo',
      texto:
        'Seus dados ficam armazenados enquanto sua conta existir. Você pode excluir a conta a qualquer momento diretamente no app (Perfil → Excluir conta e dados, ou na tela de assinatura), o que apaga permanentemente seus lançamentos, contas, orçamentos e categorias, sem necessidade de contato prévio.',
    },
    {
      tipo: 'paragrafo',
      texto:
        'O pedido de aviso do app de iPhone feito no site tem prazo próprio. Se você pediu só o aviso, apagamos o seu cadastro 90 dias depois do lançamento do app de iPhone ou 24 meses depois do pedido, o que acontecer primeiro. Se você aceitou receber novidades e ofertas, o cadastro fica até você pedir para sair, pelo link presente em todo e-mail de novidades ou por contato@granaponto.com.br. Como esse cadastro não é ligado a uma conta do Grana., excluir a conta no app não o apaga: para isso, peça por contato@granaponto.com.br, a partir do e-mail cadastrado, e apagamos todos os pedidos feitos com aquele endereço.',
    },
    {
      tipo: 'paragrafo',
      texto:
        `Há quatro exceções, e elas ficam registradas aqui por inteiro. A primeira: os feedbacks que você enviar pelo app continuam guardados depois da exclusão, com os campos de vínculo anonimizados. Apagamos o vínculo com a sua conta, a identificação do aparelho e qualquer imagem anexada; ficam o tipo, a nota, o texto e a data, que é o que nos ajuda a corrigir e melhorar o app. O texto que você escreveu é mantido como está. Se ele contiver dado pessoal, peça a remoção por ${EMAIL_CONTATO} e apagamos o comentário.`,
    },
    {
      tipo: 'paragrafo',
      texto:
        `A segunda: os e-mails trocados com o nosso atendimento ficam na caixa de e-mail do atendimento, fora do banco de dados do app, e por isso a exclusão da conta não os apaga. Guardamos essas mensagens para acompanhar a sua solicitação e eventuais pedidos seguintes sobre o mesmo assunto. Para apagá-las, peça por ${EMAIL_CONTATO} e excluímos as mensagens trocadas com você.`,
    },
    {
      tipo: 'paragrafo',
      texto:
        'A terceira: os registros de pagamento da assinatura (valor, desconto, taxas, forma de pagamento, parcelas, plano e data) continuam guardados depois da exclusão, porque precisamos deles para cumprir obrigações fiscais e contábeis. Na exclusão, apagamos dessas linhas o código do pedido e o da assinatura, que são o que as liga a você; ficam só os valores e as datas.',
    },
    {
      tipo: 'paragrafo',
      texto:
        `A quarta: se você usa o app da Google Play, o cadastro da sua conta na RevenueCat (código interno da conta, histórico de compras, país aproximado e dados técnicos do aparelho e do uso) não é apagado automaticamente quando você exclui a conta. Para apagá-lo, peça por ${EMAIL_CONTATO}, a partir do e-mail cadastrado, antes de excluir a conta, e pedimos a exclusão à RevenueCat. Faça o pedido antes porque esse cadastro não tem o seu e-mail: depois que a conta é excluída, não conseguimos mais localizá-lo por ele.`,
    },
    {
      tipo: 'paragrafo',
      texto:
        'Ao enviar um feedback, você pode marcar uma autorização para que aquele comentário seja usado na divulgação do Grana., como site, redes sociais e anúncios, sem o seu nome. A escolha é feita comentário a comentário, a caixa nunca vem marcada, e deixá-la em branco não muda nada no envio.',
    },
    { tipo: 'subtitulo', texto: '6. Seus direitos (LGPD, art. 18)' },
    { tipo: 'paragrafo', texto: 'Você pode, a qualquer momento:' },
    {
      tipo: 'lista',
      itens: [
        'Confirmar a existência e acessar os dados que temos sobre você. Com acesso liberado, use Perfil → Baixar meus dados. Com a assinatura vencida, solicite uma cópia pela tela de assinatura, em Solicitar meus dados, ou por suporte@granaponto.com.br, sem precisar renovar;',
        'Corrigir dados incompletos, inexatos ou desatualizados (editando-os diretamente no app);',
        'Solicitar a exclusão de dados desnecessários ou excessivos;',
        'Excluir sua conta e os dados associados a ela, pelo próprio app ou pelo e-mail de contato acima, com as exceções explicadas na seção 5;',
        'Solicitar informações sobre com quem seus dados são compartilhados;',
        'Retirar o seu consentimento para o aviso do app de iPhone ou para as novidades e ofertas, quando quiser, pelo link de saída do e-mail ou por contato@granaponto.com.br. Retirar o consentimento não afeta o que foi feito antes dele.',
      ],
    },
    { tipo: 'subtitulo', texto: '7. Segurança' },
    {
      tipo: 'paragrafo',
      texto:
        'O acesso aos seus dados no banco é restrito por políticas de Row Level Security: pelo app, cada conta só enxerga os próprios dados. A equipe do Grana. usa uma ferramenta interna, protegida por senha e código de autenticação, que mostra de cada conta o e-mail, a data de cadastro, as datas do último login e do último acesso e o estado da assinatura, para atendimento e operação do serviço. Essa ferramenta não mostra lançamentos, saldos, cartões nem metas. A equipe só lida com os seus dados financeiros quando você pede uma cópia deles pelo atendimento, quando você os envia, por exemplo num print anexado a um feedback ou a um e-mail, ou quando é preciso investigar um problema que você relatou. No aparelho, a sessão de login é armazenada de forma criptografada. No Android, o bloqueio de captura de tela vem ligado e você pode desligá-lo em Perfil; no iPhone e na versão web o Grana. não bloqueia capturas de tela.',
    },
    { tipo: 'subtitulo', texto: '8. Crianças e adolescentes' },
    {
      tipo: 'paragrafo',
      texto: 'O Grana. não é direcionado a menores de 18 anos e não coleta intencionalmente dados de crianças.',
    },
    { tipo: 'subtitulo', texto: '9. Alterações desta política' },
    {
      tipo: 'paragrafo',
      texto:
        'Podemos atualizar este documento quando o app ganhar novas funcionalidades que envolvam dados pessoais. A data no topo desta página sempre reflete a versão vigente.',
    },
    { tipo: 'subtitulo', texto: '10. Contato' },
    { tipo: 'paragrafo', texto: `Para qualquer solicitação relacionada aos seus dados pessoais: ${EMAIL_CONTATO}.` },
  ],
};

export const TERMOS_DE_SERVICO: DocumentoLegal = {
  titulo: 'Termos de Uso',
  atualizadoEm: ehCanalPlay() ? '27 de novembro de 2026' : '4 de outubro de 2026',
  blocos: [
    {
      tipo: 'paragrafo',
      texto:
        'Estes Termos regem o uso do Grana., um aplicativo de controle financeiro pessoal. Ao criar uma conta ou usar o aplicativo, você concorda com o que está descrito aqui. Para saber quais dados coletamos e como os tratamos, veja também a nossa [Política de Privacidade](/privacidade).',
    },
    { tipo: 'subtitulo', texto: '1. O que é o Grana.' },
    {
      tipo: 'paragrafo',
      texto:
        'O Grana. é uma ferramenta de organização financeira pessoal: registro de lançamentos, contas a pagar, orçamentos por categoria e um diagnóstico gerado a partir desses dados. O aplicativo não é uma instituição financeira, não movimenta dinheiro de verdade, não processa pagamentos e não oferece consultoria de investimentos. Tudo que ele mostra é um reflexo do que você mesmo registra, a exatidão dos números depende do que é informado.',
    },
    { tipo: 'subtitulo', texto: '2. Sua conta' },
    {
      tipo: 'lista',
      itens: [
        'Você precisa ter 18 anos ou mais para usar o Grana.',
        'Você é responsável por manter sua senha em sigilo e por tudo que acontecer na sua conta.',
        'As informações fornecidas (e-mail, nome) devem ser verdadeiras.',
        'Você pode excluir sua conta a qualquer momento, direto no app (Perfil → Excluir conta e dados). Isso apaga permanentemente seus dados, de forma irreversível.',
      ],
    },
    { tipo: 'subtitulo', texto: '3. Uso aceitável' },
    { tipo: 'paragrafo', texto: 'Ao usar o Grana., você concorda em não:' },
    {
      tipo: 'lista',
      itens: [
        'Tentar acessar dados de outras contas ou burlar as proteções do aplicativo;',
        'Usar o aplicativo para qualquer finalidade ilegal.',
      ],
    },
    { tipo: 'paragrafo', texto: 'Contas que violem isso podem ser suspensas ou encerradas.' },
    { tipo: 'subtitulo', texto: '4. Recursos que dependem de terceiros' },
    {
      tipo: 'paragrafo',
      texto:
        'Alguns recursos (voz no app/widget e Granabô) dependem de serviços de terceiros: Groq (Whisper) e Google (Gemini). Interrupções, mudanças de política ou indisponibilidade desses serviços podem afetar esses recursos específicos sem que isso dependa de nós.',
    },
    { tipo: 'subtitulo', texto: '5. Planos pagos e assinatura' },
    {
      tipo: 'paragrafo',
      texto:
        ehCanalPlay()
          ? `A contratação de novos planos pela Google Play ainda não está disponível nesta versão. Quem já tem acesso vinculado à conta pode continuar usando-o. As condições de cobrança, renovação, período de acesso e cancelamento de uma assinatura existente são as apresentadas no momento da contratação. Para dúvidas sobre essa assinatura, use ${EMAIL_CONTATO}. O processamento da cobrança não limita seus direitos nem afasta as responsabilidades legais do fornecedor.`
          : 'O Grana. atualmente oferece acesso pago. A cobrança é processada por um parceiro de pagamento (atualmente Cakto), e não diretamente por nós. As condições de cobrança, renovação, período de acesso e cancelamento válidas são as apresentadas na página de compra no momento da assinatura. Cancelamento e contestação de cobrança são tratados pelo parceiro de pagamento conforme a política aplicável; o acesso ao app é ajustado automaticamente a partir dessas notificações. Nas contratações a distância, você pode exercer o direito de arrependimento em até 7 dias, nos termos do art. 49 do CDC. Solicite pelo canal de atendimento indicado ou pelo checkout da Cakto. O processamento pelo parceiro de pagamento não limita seus direitos nem afasta as responsabilidades legais do fornecedor.',
    },
    { tipo: 'subtitulo', texto: '6. Limites técnicos do serviço' },
    {
      tipo: 'paragrafo',
      texto:
        'Fazemos o possível para manter o serviço no ar e os dados corretos, mas não garantimos disponibilidade contínua nem ausência total de erros, inclusive nas heurísticas automáticas de categorização e leitura de valores (por texto ou voz), que são estimativas e podem errar. As leituras automáticas podem conter erros; confira os lançamentos. Essa limitação técnica não exclui os direitos e garantias previstos em lei. Revise os lançamentos importantes antes de tomar decisões financeiras com base neles.',
    },
    { tipo: 'subtitulo', texto: '7. Limitação de responsabilidade' },
    {
      tipo: 'paragrafo',
      texto:
        'Na máxima medida permitida por lei, o Grana. não se responsabiliza por decisões financeiras tomadas com base nas informações do aplicativo, nem por perdas indiretas decorrentes do uso ou da indisponibilidade do serviço.',
    },
    { tipo: 'subtitulo', texto: '8. Alterações' },
    {
      tipo: 'paragrafo',
      texto: 'Podemos atualizar estes Termos quando o aplicativo mudar de forma relevante. A data no topo desta página sempre reflete a versão vigente.',
    },
    { tipo: 'subtitulo', texto: '9. Contato' },
    { tipo: 'paragrafo', texto: `Dúvidas sobre estes Termos: ${EMAIL_CONTATO}.` },
  ],
};

export const EXCLUSAO_DE_DADOS: DocumentoLegal = {
  titulo: 'Como excluir seus dados do Grana.',
  atualizadoEm: '27 de dezembro de 2026',
  blocos: [
    {
      tipo: 'paragrafo',
      texto: 'Você pode excluir permanentemente sua conta e os dados associados a ela a qualquer momento, de duas formas. Alguns registros continuam guardados, e eles estão listados no fim desta página.',
    },
    { tipo: 'subtitulo', texto: 'Antes de excluir, se você usa o app da Google Play' },
    {
      tipo: 'lista',
      itens: [
        'Cancele a assinatura na Google Play. Excluir a conta do Grana. não cancela a assinatura feita na Google Play, e a cobrança continua até você cancelar por lá: abra Assinaturas na Google Play, selecione a do Grana. e toque em Cancelar assinatura;',
        `Se quiser apagar também o seu cadastro na RevenueCat, serviço que confere as assinaturas da Google Play, peça por ${EMAIL_CONTATO}, a partir do e-mail cadastrado, antes de excluir a conta. Depois da exclusão, não conseguimos mais localizar esse cadastro pelo seu e-mail.`,
      ],
    },
    { tipo: 'subtitulo', texto: 'Opção 1: direto no aplicativo (recomendado)' },
    {
      tipo: 'passos',
      itens: [
        'Abra o Grana. e entre na sua conta;',
        'Vá em Perfil (ou, se sua assinatura estiver vencida, use a própria tela de assinatura);',
        'Toque em Excluir conta e dados;',
        'Confirme sua senha quando solicitado.',
      ],
    },
    { tipo: 'paragrafo', texto: 'A exclusão é imediata e definitiva. Não é possível desfazer.' },
    { tipo: 'subtitulo', texto: 'Opção 2: por e-mail' },
    {
      tipo: 'paragrafo',
      texto: `Se você não tiver mais acesso ao aplicativo, envie um e-mail para ${EMAIL_CONTATO} a partir do endereço cadastrado na sua conta, pedindo a exclusão. Vamos confirmar sua identidade e excluir os dados em até 15 dias.`,
    },
    { tipo: 'subtitulo', texto: 'O que é excluído' },
    {
      tipo: 'lista',
      itens: [
        'Sua conta de login (e-mail e senha);',
        'Todos os lançamentos, contas a pagar, orçamentos e categorias personalizadas;',
        'Foto de perfil e nome de exibição;',
        'Histórico e memória do Granabô, se houver;',
        'Token de notificações, preferências e recibos técnicos associados ao aparelho;',
        'Recibos técnicos de operações de voz, sem retenção do arquivo de áudio;',
        'Vínculo com sua assinatura, se houver; o registro da compra em si permanece com o parceiro de pagamento, fora do nosso controle.',
      ],
    },
    { tipo: 'subtitulo', texto: 'O que continua guardado' },
    {
      tipo: 'lista',
      itens: [
        `Feedbacks que você tiver enviado pelo app, com os campos de vínculo anonimizados: sai o vínculo com a sua conta, sai a identificação do aparelho, sai qualquer imagem anexada, e ficam o tipo, a nota, o texto e a data. O texto é mantido como está; se ele contiver dado pessoal, escreva para ${EMAIL_CONTATO} e apagamos o comentário;`,
        `E-mails trocados com o nosso atendimento. Para apagá-los, peça por ${EMAIL_CONTATO};`,
        'Registros de pagamento da assinatura (valores, forma de pagamento, plano e datas), para cumprir obrigações fiscais e contábeis, sem o código do pedido nem o da assinatura, que são o que os liga a você;',
        'Cadastro da sua conta na RevenueCat, se você usa o app da Google Play, a não ser que você peça para apagá-lo antes de excluir a conta.',
      ],
    },
    {
      tipo: 'paragrafo',
      texto: 'Não mantemos cópias de backup dos dados apagados. Mais detalhes sobre quais dados coletamos, por quê e por quanto tempo estão na nossa [Política de Privacidade](/privacidade).',
    },
  ],
};
