export const APP_NAME = 'Olho na Via';
export const APP_VERSION = '1.9.46';
export const APP_BUILD_TAG = '2027.01.01-fix-bottom-map-tiles-and-top-cta-card';

export const APP_CHANGELOG = [
  {
    version: '1.9.46',
    date: '01/01/2027',
    title: 'Cobertura Completa do Mapa Inferior e Card CTA Azul no Topo',
    highlights: [
      'Corrigida a área quadriculada abaixo do modal flutuante estendendo o carregamento de tiles OpenStreetMap até a borda inferior (dy = -2..5) no PNG 9:16 e na prévia.',
      'Substituído o balão com ponteiro por um card azul #1A73E8 fiel à Sugestão 1 das propostas, posicionado na parte superior da imagem e alinhado ao modal com ícone, título e link.',
    ],
  },
  {
    version: '1.9.45',
    date: '01/01/2027',
    title: 'Balão "Confira este relato no Olho na Via!" no Topo do Print',
    highlights: [
      'Movido o balão "Confira este relato no Olho na Via!" para a parte superior da imagem 9:16 (acima do mapa/pino), mantendo a pílula de status logo abaixo e restaurando a altura maior da foto dentro do modal flutuante.',
      'Prévia interativa sincronizada com o novo posicionamento do balão.',
    ],
  },
  {
    version: '1.9.44',
    date: '01/01/2027',
    title: 'Prévia Interativa com Enquadramento da Foto e Convite no Topo',
    highlights: [
      'Adicionada a faixa "Confira este relato no Olho na Via!" no topo do modal flutuante da imagem de compartilhamento (9:16).',
      'Antes de compartilhar, agora abre uma prévia ao vivo onde é possível arrastar, dar zoom (pinça, roda do mouse ou botões +/−) e centralizar a foto do buraco exatamente dentro da moldura do modal.',
    ],
  },
  {
    version: '1.9.43',
    date: '01/01/2027',
    title: 'Cartão 9:16 com Mapa Tela Cheia e Modal Flutuante do App',
    highlights: [
      'A imagem de compartilhamento agora exibe o mapa OpenStreetMap cobrindo 100% do fundo 9:16 com um modal flutuante idêntico ao Olho na Via (#F1F3F4 com sub-cards brancos, alça superior, foto, pills de tipo e gravidade, endereço, autor/confirmações, comentário opcional e rodapé da marca).',
      'Pino posicionado dinamicamente no espaço livre entre a pílula de status e o topo do modal, mantendo todas as áreas seguras do Instagram Stories.',
    ],
  },
  {
    version: '1.9.42',
    date: '01/01/2027',
    title: 'Cartão de Compartilhamento 9:16 (Instagram Stories) e Novo Pino',
    highlights: [
      'Formato otimizado para 1080×1920 (9:16), preenchendo toda a tela do Instagram Stories e Status do WhatsApp sem faixas cinzas, respeitando áreas seguras dos botões laterais e inferiores.',
      'Pino do mapa redesenhado em formato gota geométrica com gradiente, borda branca espessa, sombra de contato, halo de radar GPS e ícone vetorial centralizado exatamente na coordenada real.',
    ],
  },
  {
    version: '1.9.41',
    date: '01/01/2027',
    title: 'Compartilhamento de Relato em Imagem (Mapa + Foto)',
    highlights: [
      'O botão de compartilhar nos relatos agora gera uma imagem 4:5 (1080×1350) no estilo Cartão Dividido Clássico com o mapa real (OpenStreetMap) e o pino exato na metade superior.',
      'A pílula no canto superior esquerdo exibe o status real do relato no app ("Em Aberto", "Revisão Solicitada" ou "Resolvido").',
      'A metade inferior exibe a foto em boa qualidade, endereço geolocalizado, comentário do autor (quando existir), confirmações e assinatura do Olho na Via, funcionando na Web e no App Android/iOS.',
    ],
  },
  {
    version: '1.9.40',
    date: '01/01/2027',
    title: 'Remoção Temporária do Vídeo de Retrospectiva Semanal',
    highlights: [
      'Removida temporariamente a geração de vídeo da semana (9:16), trilhas de áudio e arquivos relacionados, mantendo o restante da Retrospectiva Semanal e o compartilhamento de pódio funcionando normalmente.',
    ],
  },
  {
    version: '1.9.39',
    date: '01/01/2027',
    title: 'Correção de Sobreposição no RN 0.88 e Swipe em Toda a Tela no Android',
    highlights: [
      'Corrigida a incompatibilidade de StyleSheet.absoluteFillObject (removido no React Native 0.88.1) que posicionava a prévia do próximo relato abaixo do conteúdo no Android e causava a faixa em branco inferior.',
      'Aplicada a mesma correção preventiva nos overlays de AdminPanelModal, AdminPromoteUpdateModal e PotholeCameraModal.',
      'Simplificado o gesto horizontal no App Android/iOS para permitir arrastar o dedo para os lados a partir de qualquer área do card do relato (e não apenas no botão circular).',
    ],
  },
  {
    version: '1.9.38',
    date: '01/01/2027',
    title: 'Fechamento Automático da Gaveta e Correção da Área Inferior no Android',
    highlights: [
      'A gaveta horizontal de fotos agora fecha automaticamente ao abrir qualquer relato (da própria gaveta ou de um pino isolado no mapa) e não reaparece aberta ao fechar o modal.',
      'Corrigida a faixa em branco na parte inferior do modal de relato de pilha no Android (Expo Go), removendo camadas com elevação sobrepostas em repouso e mantendo a transição suave durante o arraste lateral.',
    ],
  },
  {
    version: '1.9.37',
    date: '01/01/2027',
    title: 'Modal Unificado (Web e App) e Prévia Completa na Transição Lateral',
    highlights: [
      'O modal do relato agora utiliza o mesmo cartão flutuante com cantos arredondados e altura delimitada no Web e no App Android/iOS, corrigindo o corte da parte inferior no Expo Go.',
      'A prévia do relato adjacente durante o arraste lateral agora exibe exatamente o mesmo cabeçalho, foto, pills de tipo/gravidade, endereço, confirmações, abas e autor do relato real.',
    ],
  },
  {
    version: '1.9.36',
    date: '01/01/2027',
    title: 'Navegação Limpa, Arraste Lateral Corrigido e Abertura Rápida da Pilha',
    highlights: [
      'Removidos os botões duplicados "Anterior" e "Próximo" do cabeçalho do relato; agora apenas o contador "X de N neste trecho" fica visível junto aos botões circulares translúcidos e ao arraste lateral.',
      'Corrigido o clique/arraste lateral fora dos botões no Web PC, Web Celular e App Android (via eventos nativos de ponteiro no Web e faixas laterais dedicadas no Android/iOS).',
      'Tocar novamente em uma pilha já aberta na gaveta agora abre imediatamente o primeiro relato do trecho.',
    ],
  },
  {
    version: '1.9.35',
    date: '01/01/2027',
    title: 'Botões Redondos Translúcidos e Troca Pré-Carregada entre Relatos',
    highlights: [
      'Os botões laterais (‹ / ›) agora são redondos em cinza translúcido, seguindo o padrão circular do aplicativo, com destaque breve ao abrir o primeiro relato da pilha antes de suavizarem.',
      'Ampliada a área de arraste lateral para que gestos horizontais nas laterais (e não apenas sobre o botão de seta) troquem de relato com fluidez.',
      'Os relatos adjacentes da gaveta agora são pré-carregados e deslizados lado a lado, eliminando o espaço em branco durante a transição.',
    ],
  },
  {
    version: '1.9.34',
    date: '01/01/2027',
    title: 'Arraste pela Borda e Orelhas Puxáveis no Modal do Relato',
    highlights: [
      'Ao abrir um relato a partir de uma pilha de fotos, agora é possível arrastar pela borda direita/esquerda (faixa ativa de 46px) para avançar ou voltar entre os relatos do trecho, mantendo o centro da tela livre para rolagem vertical.',
      'Adicionadas orelhas laterais discretas (‹ / ›) que podem ser tocadas ou puxadas no Web PC, Web Celular e App Android, com transição suave de slide lateral.',
    ],
  },
  {
    version: '1.9.33',
    date: '01/01/2027',
    title: 'Navegação na Gaveta de Fotos e no Detalhe do Relato',
    highlights: [
      'No Web PC, a gaveta de fotos agora fica centralizada na parte inferior (sem encostar no botão "+ Novo Registro") e conta com rolagem pela roda do mouse e botões de seta esquerda/direita.',
      'Ao abrir um relato a partir da gaveta, o modal de detalhes exibe a barra "Anterior / X de N neste trecho / Próximo" (com suporte também às setas do teclado no PC) para navegar sem voltar ao mapa.',
    ],
  },
  {
    version: '1.9.32',
    date: '01/01/2027',
    title: 'Pilhas de Fotos por Trecho com Gaveta Horizontal',
    highlights: [
      'No nível de rua (zoom >= 17), relatos próximos são agrupados em pilhas de fotos com selo de quantidade (×N), mantendo relatos isolados no ponto GPS exato.',
      'Ao tocar em uma pilha, uma gaveta horizontal exibe as fotos daquele trecho no Web PC, Web Celular e App Android para abrir qualquer relato com um toque.',
      'Tocar em uma área vazia do mapa, trocar a cidade ou mudar o filtro de status fecha a gaveta automaticamente.',
    ],
  },
  {
    version: '1.9.31',
    date: '01/01/2027',
    title: 'Mapa de Calor Adaptativo e Pinos Limpos no Nível de Rua',
    highlights: [
      'Mapa de calor agora acompanha também zooms intermediários (14 a 16) com raio e opacidade adaptativos por nível de zoom.',
      'Legenda compactada para "Mapa de calor", sem sobrepor o botão "+ Novo Registro" em telas menores.',
      'Removidas as linhas tracejadas entre fotos no nível de rua (>= 17); relatos próximos agora são separados suavemente sem sobreposição, mantendo os isolados no ponto GPS exato.',
      'Ajustada a ordem de camadas para que o ponto azul do GPS não cubra números dos clusters.',
    ],
  },
  {
    version: '1.9.30',
    date: '01/01/2027',
    title: 'Mapa de Calor e Clusters Progressivos',
    highlights: [
      'Visão de cidade (zoom <= 13) agora exibe mapa de calor contínuo ponderado por gravidade com até 5 polos principais clicáveis e legenda discreta.',
      'Zoom intermediário (14–16) exibe clusters progressivos mais limpos (56px em 14–15 e 40px em 16), otimizados para alto volume de relatos.',
      'Nível de rua (zoom >= 17) mantém miniaturas individuais com spiderfy automático em colisões.',
    ],
  },
  {
    version: '1.9.29',
    date: '21/12/2026',
    title: 'Vídeo de Retrospectiva Semanal Sob Demanda (9:16)',
    highlights: [
      'Novo botão "Ver Vídeo da Semana (9:16)" na Retrospectiva Semanal com prévia interativa em tempo real usando o mapa real e fotos dos seus relatos.',
      'Exportação sob demanda do vídeo vertical para Stories/Reels (com seletor de Esta Semana ou Semana Anterior) direto no navegador ou para compartilhamento no Android.',
    ],
  },
  {
    version: '1.9.28',
    date: '19/12/2026',
    title: 'Botões de Som e Flash na Câmera Web',
    highlights: [
      'Corrigida a exibição do botão de som da câmera também na versão Web.',
      'Adicionado suporte ao controle de flash (lanterna) no navegador quando suportado pela câmera do aparelho.',
    ],
  },
  {
    version: '1.9.27',
    date: '19/12/2026',
    title: 'Ciclo de Vida de 7 + 7 Dias para Relatos Resolvidos',
    highlights: [
      'Relatos marcados como resolvidos permanecem no mapa principal (Todos) por 7 dias para confirmação comunitária e continuam na aba Resolvidos por mais 7 dias (total de 14 dias).',
      'Após 14 dias sem contestação, o relato é arquivado do mapa mantendo todo o histórico, Ranking Semanal e visualização no Painel Administrativo.',
      'Adicionada coluna resolved_at com preenchimento automático para relatos já resolvidos.',
    ],
  },
  {
    version: '1.9.26',
    date: '18/12/2026',
    title: 'Busca de Cidades no Mapa e Correção de Zoom no Painel Admin',
    highlights: [
      'Seletor de cidade agora permite pesquisar qualquer cidade brasileira por nome e centraliza o mapa automaticamente na cidade escolhida.',
      'Barra de seleção de cidade alinhada de ponta a ponta com a barra superior e os filtros de status.',
      'Corrigida a ampliação de fotos ao abrir um relato pelo Painel Administrativo, exibindo em tela cheia acima da barra de navegação.',
    ],
  },
  {
    version: '1.9.25',
    date: '18/12/2026',
    title: 'Filtro por Cidade na Tela Principal e Ranking Sincronizado',
    highlights: [
      'Novo seletor de cidade exclusivamente na tela principal: detecta automaticamente sua cidade pelo GPS e permite alternar manualmente para outra cidade ou "Todas as cidades".',
      'Contadores do mapa e Ranking Semanal (incluindo o selo do topo) agora puxam automaticamente a cidade selecionada na tela principal.',
      'Adicionada coluna city em potholes com preenchimento automático para relatos existentes.',
    ],
  },
  {
    version: '1.9.24',
    date: '18/12/2026',
    title: 'Inspetor Fixo na Lista de Logs no Desktop',
    highlights: [
      'Na versão Web Desktop do Painel Administrativo, a lista de logs agora rola de forma independente mantendo o Inspetor do Evento sempre fixo e visível ao lado do item selecionado.',
    ],
  },
  {
    version: '1.9.23',
    date: '18/12/2026',
    title: 'Snapshot de Usuário-Alvo nos Logs Administrativos',
    highlights: [
      'Logs de exclusão de conta, remoção de perfil, bloqueio, privilégios e troca obrigatória de senha agora preservam o apelido e o e-mail mascarado do usuário afetado antes da alteração ou exclusão.',
      'Lista e inspetor de Logs agora separam claramente o usuário afetado ("Alvo") de quem executou a ação ("Por"), além de traduzir o evento DELETE_ACCOUNT.',
    ],
  },
  {
    version: '1.9.22',
    date: '18/12/2026',
    title: 'Acabamento Visual do Painel Admin e Formatação dos Logs',
    highlights: [
      'Painel Administrativo alinhado ao padrão visual do app (cartão com cantos arredondados, borda, sombra e fundo escurecido em todas as telas).',
      'Detalhes dos logs agora exibem campos legíveis em português (sem JSON escapado ou UUID bruto), selos curtos sem corte na data e fundo sólido no item selecionado.',
    ],
  },
  {
    version: '1.9.21',
    date: '18/12/2026',
    title: 'Novo Painel Administrativo Completo e Logs de Autenticação/Erros',
    highlights: [
      'Novo Painel Administrativo com 5 áreas (Visão Geral, Moderação, Usuários, Logs & Auth e Avisos): layout amplo com menu lateral no Web Desktop e experiência idêntica com barra inferior no APK Android e Web Celular.',
      'Telemetria remota LGPD-safe (app_telemetry_logs) registrando tentativas e falhas de login, erros de cadastro, erros de upload/GPS/câmera e ações administrativas em uma linha do tempo unificada com exportação JSON.',
    ],
  },
  {
    version: '1.9.20',
    date: '18/12/2026',
    title: 'Modal de Relato em Abas e Aviso Diário na Câmera',
    highlights: [
      'Modal de detalhes do relato reorganizado em 3 abas ("Resumo", "Comentários" e "Histórico"), eliminando repetições de autor/data e mantendo todas as informações acessíveis.',
      'Aviso de Responsabilidade e Privacidade ao abrir a câmera agora é exibido apenas uma vez por dia, no primeiro uso diário do usuário.',
    ],
  },
  {
    version: '1.9.19',
    date: '14/12/2026',
    title: 'Conquistas, Ofensiva Diária no Sino e Novidades da Versão',
    highlights: [
      'Progressão de Conquistas iniciada do zero com patentes permanentes (Observador a Lenda Urbana) e exibição exclusiva das medalhas conquistadas.',
      'Ofensiva Diária exibida nas notificações com ícone de fogo no botão de Sino e acesso direto às Conquistas.',
      'Tela "Novidades da Versão" atualizada com resumo das entregas recentes (Conquistas, Ofensiva, Confirmação em 1 toque, Tags de problema, Sons Épicos e Zoom por pinça).',
    ],
  },
  {
    version: '1.9.18',
    date: '13/12/2026',
    title: 'Feedbacks Sonoros Épicos, Zoom por Pinça e Barra PWA no Padrão do Celular',
    highlights: [
      'Adicionados feedbacks sonoros no estilo Épico (metais quentes, tímpano suave e harpa) para criar relato, avisar correção, subir de posição no ranking, receber notificações e exibir o Ranking Semanal após o carregamento — funcionando na Web/PWA, Expo Go e APK Android.',
      'Unificada a configuração de áudio em "Sons do Aplicativo" (controlando efeitos sonoros das ações, ranking, notificações e câmera em um único interruptor).',
      'Corrigido o gesto de zoom com pinça (dois dedos) no visualizador de fotos tanto no Android quanto na Web Mobile.',
      'Corrigida a barra inferior do PWA instalado no Android para seguir o tema claro/escuro do celular em vez de ficar azul fixa.',
    ],
  },
  {
    version: '1.9.17',
    date: '13/12/2026',
    title: 'QR Code de Acesso no Desktop, Layout Admin no APK e Privacidade no Ranking',
    highlights: [
      'Adicionado cartão com QR Code e link direto para o Olho na Via ao tentar enviar relatos por navegadores desktop, facilitando a abertura rápida no celular.',
      'Ajustado o layout do Painel Administrativo no APK Android para melhor encaixe em tela e prevenção de cortes.',
      'Incluída opção de privacidade para permanecer anônimo no Ranking Semanal e foco no pódio Top 3, além de ajustes na câmera web e alinhamento da revisão de fotos.',
    ],
  },
  {
    version: '1.9.16',
    date: '09/12/2026',
    title: 'Sistema de Movimento, Haptics e Microinterações',
    highlights: [
      'Novo sistema de movimento (150–400ms) com respeito total à opção "Reduzir movimento" do sistema: modais entram com escala suave, listas aparecem escalonadas e botões respondem ao toque com efeito elástico.',
      'Feedback tátil (haptics) no Android em ações importantes, botões com estado "carregando → confirmado", tremida em erros de formulário e motivo explícito quando o botão Publicar está desabilitado.',
      'Progresso real (%) no envio de fotos de novos relatos e verificações, "Desfazer" por 4s ao excluir comentário ou marcar todas as notificações como lidas, e "segurar para confirmar" nas exclusões do Painel Administrativo.',
      'Celebração ao publicar relato (+3 pontos no Ranking Semanal) e pulso sutil nos selos do sino e do troféu quando chegam novas notificações.',
    ],
  },
  {
    version: '1.9.15',
    date: '09/12/2026',
    title: 'Atalho do Modo Administrador no Topo das Configurações',
    highlights: [
      'Para usuários administradores, o seletor "Ativar Modo Administrador" e a seção condicional "Área Restrita — Moderação Administrativa" agora aparecem como o primeiro item no topo do modal Configurações, acima de "Raio de exibição no mapa" e "Relatos Recentes".',
      'Mantida integralmente a ordem padrão para cidadãos comuns e visitantes.',
    ],
  },
  {
    version: '1.9.14',
    date: '09/12/2026',
    title: 'Correção no Painel Admin, Auditoria de Banco/Código e Lista de Relatos Recentes',
    highlights: [
      'Corrigido ReferenceError ("profile is not defined") no Painel Administrativo e removidos trechos obsoletos de redefinição direta de senha e aliases duplicados no frontend.',
      'Criada migração de limpeza e hardening SQL removendo admin_reset_user_password, padronizando SECURITY DEFINER / search_path / grants em todas as RPCs ativas, garantindo trigger de cascata de apelido e índice em potholes(created_at DESC).',
      'Adicionada a visualização "Relatos Recentes" em Configurações para todos os usuários, listando os relatos em ordem cronológica (mais recentes primeiro) com filtros rápidos (Todos, Em Aberto, Resolvidos), contagem de comentários, endereço, miniatura com borda de status e navegação direta para o mapa.',
    ],
  },
  {
    version: '1.9.13',
    date: '08/12/2026',
    title: 'Separação Estrita de Modo por Nível de Zoom (Círculos < 17 / Fotos >= 17)',
    highlights: [
      'Unificado o limiar global STREET_DETAIL_ZOOM = 17: abaixo do zoom 17, 100% dos marcadores são exibidos exclusivamente como círculos (clusters numerados e círculos individuais "!" / check) sem nenhuma miniatura quadrada misturada.',
      'A partir do zoom 17, 100% dos agrupamentos se dissolvem em miniaturas quadradas com foto, mantendo o spiderfy automático em leque/espiral para colisões (< 44px), linhas-guia tracejadas e selo de comentários.',
    ],
  },
  {
    version: '1.9.12',
    date: '08/12/2026',
    title: 'Notificações Cruzadas de Ranking (RPC), Testador Admin e Troca Obrigatória de Senha',
    highlights: [
      'Corrigidas notificações automáticas do Ranking Semanal com RPC SECURITY DEFINER evaluate_weekly_ranking_notifications() e seed inicial de snapshots para alertar subidas de posição e ultrapassagens entre usuários distintos.',
      'Adicionada ferramenta "Testar Notificações" no Painel Administrativo para disparar alertas de teste para Troféu (Ranking) ou Sininho (Atividade/Comentário) com atualização imediata dos selos.',
      'Substituída a digitação de senha pelo administrador pelo fluxo seguro "Forçar troca de senha no próximo login" com bloqueio obrigatório via ForcePasswordChangeModal ao autenticar.',
    ],
  },
  {
    version: '1.9.11',
    date: '08/12/2026',
    title: 'Zoom Progressivo da v1.9.3 com Selo de Comentários e Spiderfy na Rua',
    highlights: [
      'Restaurada a progressão exata de clusterização da v1.9.3 (CLUSTER_RADIUS_PX = 44): círculos/agrupamentos em zoom <= 14, grupos restantes + miniaturas isoladas em zoom 15-17 e dissolução completa dos clusters em zoom >= 18.',
      'Mantido o selo circular de balão de fala no canto superior direito tanto nos círculos de agrupamento (sólidos ou divididos) quanto nos pinos individuais com comentários.',
      'Implementado spiderfy automático em leque (ou espiral suave) com linhas-guia tracejadas e ponto âncora na via quando pinos colidem (< 44px) em zoom de rua (>= 18), preservando as coordenadas reais no banco.',
    ],
  },
  {
    version: '1.9.10',
    date: '08/12/2026',
    title: 'Selo de Comentários em Agrupamentos (Clusters) do Mapa',
    highlights: [
      'Clusters do mapa (círculos sólidos verdes/vermelhos ou divididos 50/50 em aberto/resolvido) agora exibem o selo circular de balão de fala no canto superior direito sempre que qualquer relato do grupo possuir comentários.',
      'Mantida a atualização em tempo real do selo ao publicar ou excluir comentários e o comportamento de zoom suave ao tocar no agrupamento.',
    ],
  },
  {
    version: '1.9.9',
    date: '08/12/2026',
    title: 'Respostas em Comentários (1 Nível) e Limite de 24h por Relato',
    highlights: [
      'Adicionadas respostas em comentários com indentação em 1 nível, botão "Responder", menção @apelido, barra dispensável "Respondendo a @..." e foco automático no campo de texto.',
      'Respostas enviam notificação no Sino (type: "comment") ao autor do comentário respondido e ao autor do relato (sem duplicidade), concedendo +1 ponto no Ranking Semanal quando em relatos de terceiros.',
      'Implementado limite de 24 horas por usuário e por relato em pothole_updates (via SQL trigger e repositório), desabilitando os botões "Continua em Aberto" e "Já foi Resolvido" com aviso do tempo restante.',
    ],
  },
  {
    version: '1.9.8',
    date: '08/12/2026',
    title: 'Onboarding em Modal Centralizado, Ranking Detalhado ao Toque e Lightbox em Modal',
    highlights: [
      'Tutorial inicial (OnboardingScreen) convertido para modal centralizado com fundo escuro semitransparente dispensável ao toque fora e sincronização completa de arraste.',
      'Modal Novidades (WhatsNewModal) atualizado com explicação clara do Ranking Semanal + distribuição de pontos (+3, +2, +1) e reinício às segundas-feiras 00h.',
      'Removidas métricas abreviadas dos cartões do Ranking Semanal; tocar em qualquer colaborador abre o detalhamento completo por extenso de registros, verificações e comentários.',
      'Visualizador de fotos em tela cheia no PotholeDetailModal convertido para Modal dedicado com fechamento ao toque no backdrop escuro e rótulo contextual.',
    ],
  },
  {
    version: '1.9.7',
    date: '08/12/2026',
    title: 'Acordeões Refinados, Perfil e Segurança Unificado, Novidades e Swipe no Guia',
    highlights: [
      'Seção "Raio de exibição no mapa" em Configurações convertida em acordeão retrátil fechado por padrão com subtítulo indicando o valor atual (ex.: "Atual: 5 km") e remoção do botão redundante "Concluir".',
      'Seções "Perfil & Apelido" e "Segurança da Conta" unificadas em "Perfil e Segurança" com edição e propagação de apelido nos relatos/comentários e formulário condicional para alterar senha.',
      'Adicionado atalho "Rever novidades da versão" em Sobre e texto de WhatsNewModal focado exclusivamente nas regras de pontuação do Ranking Semanal.',
      'Corrigida a sincronização em tempo real dos indicadores de paginação e do botão "Começar" ao deslizar horizontalmente no Onboarding.',
    ],
  },
  {
    version: '1.9.6',
    date: '08/12/2026',
    title: 'Raio em Configurações, Colocação no Topo, Alertas no Troféu e Histórico Persistente',
    highlights: [
      'Seletor de raio do mapa (5 km, 7 km, 10 km e Tudo) movido para o topo de Configurações ("Raio de exibição no mapa") com persistência local, deixando a barra superior mais limpa.',
      'Badge de colocação semanal exibida ao lado do apelido do usuário autenticado na barra superior (coroa ouro #1, medalha prata #2, medalha bronze #3 e #4+ discreta).',
      'Notificações do Ranking Semanal (subida de posição e ultrapassagem no Top 10) direcionadas exclusivamente ao botão de Troféu com banner interno dispensável, mantendo o Sino dedicado a comentários e revisões com histórico persistente (lidas e não lidas) e botão "Marcar todas como lidas".',
      'Removidas todas as menções ao termo "raio" dos textos do Ranking Semanal e de Novidades.',
    ],
  },
  {
    version: '1.9.5',
    date: '08/12/2026',
    title: 'Ranking Semanal por Raio, Pódio Escalonado, Regras em (i) e Novidades',
    highlights: [
      'Ranking Semanal agora filtra pontuações estritamente dentro do raio selecionado no mapa (5 km, 7 km, 10 km ou Tudo) e exibe pódio escalonado com destaque dominante para o 1º lugar.',
      'Cabeçalho enxuto com subtítulo "{DD/MM} a {DD/MM} • Raio de X km", botão informativo (i) abrindo as regras completas sem abreviações e ocultação de nomes ("Colaborador #N") no Modo Demonstração/Anônimo.',
      'Adicionado modal único pós-atualização "Novidade na v1.9.5" ao entrar no mapa (sem sobreposição ao Onboarding inicial) com acesso direto "Ver Ranking Agora".',
    ],
  },
  {
    version: '1.9.4',
    date: '08/12/2026',
    title: 'Ranking Semanal de Colaboradores e Novo Layout dos Botões do Mapa',
    highlights: [
      'Adicionado o modal "Ranking Semanal" (Segunda a Domingo) com pódio Top 3 (Ouro, Prata e Bronze), lista classificatória, destaque "(Você)", regras de pontuação (+3 pts registro, +2 pts verificação, +1 pt comentário) e barra fixa com a posição do usuário.',
      'Botão de Troféu em âmbar/ouro adicionado na barra superior direita ao lado de Notificações e Configurações.',
      'Botão circular Recarregar Mapa (48x48px) movido para imediatamente acima do botão de GPS no canto inferior direito do mapa.',
    ],
  },
  {
    version: '1.9.3',
    date: '08/12/2026',
    title: 'Foto Original Preservada no Histórico de Verificações',
    highlights: [
      'A seção "Histórico de Verificações" agora exibe sempre o item "Registro inicial" com a miniatura clicável da foto original do problema na via, preservada antes de qualquer sobrescrita por novas verificações ou aprovações de reparo.',
      'A imagem principal no topo dos detalhes continua exibindo a foto mais recente ou de resolução, enquanto o histórico mantém o antes e o depois clicáveis em tela cheia.',
    ],
  },
  {
    version: '1.9.2',
    date: '08/12/2026',
    title: 'Clusters Mistos com Círculo Dividido (Vermelho/Verde)',
    highlights: [
      'Agrupamentos de mapa com status misto agora exibem círculo dividido 50/50 nas mesmas dimensões originais, com problemas em aberto em vermelho à esquerda, resolvidos em verde à direita e divisor vertical branco nítido de 1,5px.',
      'Agrupamentos homogêneos mantêm preenchimento sólido vermelho (em aberto) ou verde (resolvidos) com zoom suave ao toque.',
    ],
  },
  {
    version: '1.9.1',
    date: '08/12/2026',
    title: 'Opção "Tudo" no Seletor de Raio do Mapa',
    highlights: [
      'Adicionada a quarta opção "Tudo" no seletor de raio da barra superior (5 km padrão, 7 km, 10 km e Tudo) para visualizar todas as ocorrências do banco de dados sem limite de distância.',
      'Contadores (Todos, Em Aberto e Resolvidos) e clusterização por zoom preservados integralmente tanto na visão global ("Tudo") quanto ao retornar aos raios numéricos.',
    ],
  },
  {
    version: '1.9.0',
    date: '07/12/2026',
    title: 'Comentários em Relatos, Clusterização no Mapa e Miniaturas Full-Bleed',
    highlights: [
      'Adicionada seção expansível "Comentários (N)" nos detalhes do relato (recolhida por padrão) com envio em tempo real, remoção pelo autor/admin e notificação automática ao autor da ocorrência.',
      'Descrição inicial do autor destacada em cartão próprio "Relato inicial do autor" no topo dos detalhes da ocorrência.',
      'Implementada clusterização espacial por nível de zoom com contador de relatos agrupados e zoom suave ao toque.',
      'Corrigido falso positivo do balão de comentários no mapa (exibido apenas quando há comentários reais) e preenchimento 100% full-bleed nas miniaturas quadradas de fotos em retrato.',
    ],
  },
  {
    version: '1.8.4',
    date: '07/12/2026',
    title: 'Filtros Alinhados à Barra Superior e Marcadores do Mapa Refinados',
    highlights: [
      'Linha de filtros ("Todos", "Em Aberto" e "Resolvidos") ajustada estritamente à mesma largura da barra superior, mantendo os três botões lado a lado sem rolagem horizontal nem cortes de texto.',
      'Pinos distantes reduzidos para 26px com borda branca nítida de 2px e miniaturas aproximadas exibindo a foto completa sem faixas laterais e sem o emblema flutuante (!).',
      'Adicionado marcador discreto de balão de fala branco (16x16px) no canto superior direito dos pinos e miniaturas que possuem comentários ou atualizações registradas.',
    ],
  },
  {
    version: '1.8.3',
    date: '07/12/2026',
    title: 'Botões e Textos Maiores + Logout nas Configurações',
    highlights: [
      'Ação "Sair da Conta" movida da barra superior do mapa para dentro do modal de Configurações, liberando espaço para exibir o nome completo do usuário sem cortes.',
      'Botões e textos da barra superior (42px, ícones de 20px), dos filtros deslizáveis (sem reticências) e dos botões flutuantes do mapa (+ Novo Registro com 54px e GPS com 52x52px) ampliados para maior conforto ao toque.',
      'Tipografia e altura mínima de botões (48px) aprimoradas nos modais de Configurações, Detalhes do Relato (incluindo o cartão expansível Atualizar Situação da Via) e Revisão de Foto.',
    ],
  },
  {
    version: '1.8.2',
    date: '07/12/2026',
    title: 'Alinhamento da Barra Superior e Botão Principal "Novo Registro"',
    highlights: [
      'Pílula de identificação expandida (flex: 1) à esquerda na barra superior e seletor de raio alinhado imediatamente ao lado dos botões circulares de ação à direita com espaçamento uniforme de 8px.',
      'Botão flutuante principal no mapa renomeado para "Novo Registro" mantendo o ícone +.',
    ],
  },
  {
    version: '1.8.1',
    date: '07/12/2026',
    title: 'Seletor de Raio Integrado na Barra Superior e Cartão de Atualização Colapsável',
    highlights: [
      'Seletor compacto de raio geográfico (5 km padrão, 7 km e 10 km) integrado na primeira linha da barra superior ao lado da identificação do usuário, mantendo o HUD enxuto em exatamente 2 linhas e preservando contadores (Todos, Em Aberto, Resolvidos) e pinos consistentes ao dar zoom.',
      'Cartão "Atualizar Situação da Via" nos detalhes do relato agora inicia fechado como cabeçalho interativo e só expande os botões "Continua em Aberto" e "Já foi Resolvido" ao toque, evitando toques acidentais.',
    ],
  },
  {
    version: '1.8.0',
    date: '07/12/2026',
    title: 'Nova Terminologia ("Problema na via" / "Resolvido") e Promoção Administrativa em Mapa',
    highlights: [
      'Terminologia da interface atualizada em todo o aplicativo de "Buraco" / "Tampado" para "Problema na via" / "Resolvido" (filtros Em Aberto e Resolvidos, etiquetas de status, cartões de verificação, notificações, onboarding e diálogo pós-publicação).',
      'Adicionado seletor interativo em mapa (Satélite + Ruas, OSM e Esri) dentro do Painel Administrativo para converter qualquer atualização vinculada com foto em um relato independente no mapa.',
      'Adicionada detecção automática no Storage e botão de restauração da foto original do relato pai quando atualizações posteriores sobrescreveram a miniatura inicial.',
    ],
  },
  {
    version: '1.7.9',
    date: '07/12/2026',
    title: 'Confirmação Pós-Publicação para Registrar Novo Relato ou Voltar ao Mapa',
    highlights: [
      'Após publicar um novo buraco, o mapa é centralizado no pino criado e exibe o diálogo "Relato Publicado com Sucesso!" com as opções diretas "Registrar Novo Relato" e "Voltar ao Mapa", evitando abrir imediatamente os detalhes do relato.',
      'Adicionada orientação discreta no cartão "Atualizar Situação da Via" dentro dos detalhes do relato esclarecendo que os botões atualizam o mesmo buraco e indicando o botão + no mapa para novos locais.',
    ],
  },
  {
    version: '1.7.8',
    date: '28/11/2026',
    title: 'Painel Administrativo Reorganizado com Abas e Navegação Master-Detail',
    highlights: [
      'Barra superior segmentada com 3 abas e contagens em tempo real: Usuários, Registros & Fotos e Auditoria.',
      'Aba Usuários reformulada no padrão lista compacta primeiro (busca por apelido/e-mail + badge de papel) e visão de detalhes com dados completos e ações administrativas (alterar senha, conceder/remover admin, bloquear/desbloquear, apagar perfil e excluir conta).',
      'Aba Registros & Fotos reorganizada com filtros rápidos (Todos, Abertos, Revisão, Tampados), linhas compactas com miniatura 48x48 e contagem de fotos, além de tela de detalhes com foto ampliável sob demanda, identidade real, Aprovar/Recusar e atualizações vinculadas.',
    ],
  },
  {
    version: '1.7.7',
    date: '27/11/2026',
    title: 'Carregamento Sob Demanda da Foto Original HD ao Ampliar',
    highlights: [
      'A pré-visualização principal do cartão de detalhes agora carrega apenas a miniatura imediata com o selo estático "Toque para ampliar", evitando consumo desnecessário de dados.',
      'A foto original em alta resolução (HD) passa a ser baixada somente quando o usuário toca na imagem ou em miniaturas do Histórico de Verificações / revisões pendentes para abrir o visualizador em tela cheia.',
      'Enquanto a imagem HD carrega no visualizador, a miniatura permanece visível como fundo instantâneo acompanhada do indicador discreto "Carregando foto original...".',
    ],
  },
  {
    version: '1.7.6',
    date: '27/11/2026',
    title: 'Painel Superior à Esquerda no Desktop Web e Pinos Persistentes no Zoom/Pan',
    highlights: [
      'Em navegadores Desktop (width >= 768px), o HUD superior (identidade, ações e filtros de status) passa a ficar alinhado à esquerda (420px), deixando centro e direita do mapa livres.',
      'Reconciliação incremental de marcadores no Leaflet por ID sem apagar camadas durante animações de zoom/pan e mesclagem de registros em memória ao navegar pelo mapa.',
    ],
  },
  {
    version: '1.7.5',
    date: '25/11/2026',
    title: 'Contagem de Visualizações Únicas por Relato',
    highlights: [
      'Implementada RPC atômica record_pothole_view e tabela pothole_views com deduplicação por usuário autenticado (user:<uid>) ou visitante anônimo persistente (@olhonavia:visitor_device_id).',
      'Exibição discreta de visualizações únicas ("1 visualização única" / "N visualizações únicas") nos detalhes do relato e sincronização imediata no mapa.',
    ],
  },
  {
    version: '1.7.4',
    date: '25/11/2026',
    title: 'Confirmação Explícita ao Alternar Modo Anônimo / Identificado',
    highlights: [
      'Adicionado diálogo modal de confirmação Material You (compatível com Web e Android) ao alternar entre Modo Anônimo e Modo Identificado pelo atalho no topo do mapa ou nas Configurações.',
      'Mantida a sincronização imediata entre o indicador do topo do mapa e a preferência em Configurações apenas após confirmação em "OK".',
    ],
  },
  {
    version: '1.7.3',
    date: '25/11/2026',
    title: 'Moderação Administrativa Limpa e Botões Aprovar / Recusar Sem Corte',
    highlights: [
      'Ocultado o cartão cidadão "Atualizar Situação da Via" enquanto o Modo Administrador está ativo (reaparecendo automaticamente ao desativar o Modo Admin em Configurações).',
      'Encurtados os botões da moderação administrativa e avaliação admin de revisões para "Aprovar" e "Recusar" com centralização perfeita e overflow protegido para evitar vazamento de ícone.',
    ],
  },
  {
    version: '1.7.2',
    date: '25/11/2026',
    title: 'Alternância Modo Admin, Moderação Global Sem Foto, Cabeçalho Limpo e Demo Real',
    highlights: [
      'Adicionada opção "Ativar Modo Administrador" em Configurações (exclusiva para admins reais) permitindo alternar entre visão administrativa e experiência comum de cidadão.',
      'Administradores com Modo Admin ativo agora podem aprovar/recusar qualquer revisão pendente ou alterar diretamente o status de qualquer relato no mapa sem exigir foto.',
      'Cabeçalho do modal simplificado para exibir apenas uma única pílula limpa ("Revisão solicitada (N)") quando há revisões pendentes.',
      'Modo Demonstração agora carrega exclusivamente relatos reais da nuvem centralizados no GPS atual do visitante e mascara todos os nomes de autores como "Cidadão (oculto)".',
    ],
  },
  {
    version: '1.7.1',
    date: '25/11/2026',
    title: 'Estado Unificado em Amarelo para Revisões Pendentes no Mapa, Cabeçalho e Histórico',
    highlights: [
      'Pinos no mapa (Android e Web) passam a exibir estado visual próprio em âmbar/amarelo ("REVISÃO") quando há revisão pendente aguardando aprovação do autor.',
      'Cabeçalho do modal substitui "Buraco Aberto" por pílula âmbar "Revisão solicitada" acompanhada da contagem exata ("1 revisão pendente" / "N revisões pendentes").',
      'Itens do Histórico de Verificações enviados por cidadãos como solicitação de correção passam a exibir badge âmbar "Revisão solicitada", reservando o verde apenas para aprovações confirmadas.',
    ],
  },
  {
    version: '1.7.0',
    date: '25/11/2026',
    title: 'Carregamento Instantâneo na Câmera, Fila Multi-Revisão e Pílula Pendente',
    highlights: [
      'Adicionado overlay visual imediato ("Carregando, aguarde um momento...") ao pressionar o obturador da câmera enquanto captura foto e trava o GPS (timeout de 4,5s).',
      'Implementada fila multi-revisão de reparos com pílula âmbar ("1 revisão pendente" / "N revisões pendentes") visível no modal de detalhes.',
      'Impedida duplicidade de revisão pendente pelo mesmo cidadão (índice parcial único no banco e cartão "Revisão já enviada"), mantendo outros moradores livres para colaborar.',
      'O autor original agora visualiza todas as comprovações pendentes com foto ampliável, comentário e botões individuais para aprovar a escolhida ou rejeitar.',
    ],
  },
  {
    version: '1.6.9',
    date: '25/11/2026',
    title: 'Aprovação Obrigatória pelo Autor, Histórico Sem Foto e Cartão Exclusivo',
    highlights: [
      'Sugestões de "Já foi Tampado" enviadas por outros cidadãos agora mantêm o pino em aberto ("Buraco Aberto") até a aprovação explícita do autor original.',
      'Permitidos registros de avaliação do autor sem nova foto (thumb_url e full_url opcionais em pothole_updates) com política RLS explícita para o autor atualizar o próprio relato.',
      'Exibição exclusiva do cartão "Avaliar Correção Informada" com sub-badge de pendência enquanto o autor não decide, ocultando o cartão duplicado de atualização.',
      'Lista de histórico no modal adaptada para renderizar decisões do autor sem foto usando ícone de status limpo.',
    ],
  },
  {
    version: '1.6.8',
    date: '25/11/2026',
    title: 'Trava de GPS na Foto, Comentário Opcional, Notificações de Correção e Login UI',
    highlights: [
      'Captura instantânea de coordenadas GPS de alta precisão exatamente no clique do obturador (Android e Mobile Web), mantendo latitude/longitude travadas mesmo ao editar o endereço depois.',
      'Comentário sobre o buraco agora é opcional no formulário e no banco, bastando foto verificada e GPS para publicar.',
      'Notificações no app (sino com contador e lista) avisando o autor original quando outro usuário marca seu buraco como "Já foi Tampado", com cartão para Aprovar Correção ou Reabrir o relato.',
      'Botão Lua/Sol no canto superior direito da tela de login e interruptor "Lembrar-me" redesenhado com alto contraste nos modos Claro e Escuro.',
    ],
  },
  {
    version: '1.6.7',
    date: '25/11/2026',
    title: 'Modo Escuro no Cabeçalho, Acordeões Recolhidos e Aviso de Transparência',
    highlights: [
      'Adicionado botão Lua/Sol no cabeçalho de Configurações alternando o tema Material You Claro/Escuro globalmente (persistido em @olhonavia:settings).',
      'Todas as seções de Configurações refatoradas em acordeões que iniciam recolhidos por padrão.',
      'Aviso destacado e toast imediato sobre visibilidade administrativa ao ativar o modo anônimo no novo relato, na verificação e em Configurações.',
      'Removidas restrições anônimas legadas do schema.sql garantindo armazenamento do user_id para moderação.',
    ],
  },
  {
    version: '1.6.5',
    date: '25/11/2026',
    title: 'Captura pela Câmera Traseira no Mobile Web (Bloqueio em Desktop)',
    highlights: [
      'Criado detector estrito de navegador móvel (UA móvel + hardware touch) em devicePlatform.js mantendo computadores bloqueados para envio de fotos.',
      'Habilitada captura ao vivo pela câmera traseira (facing="back" travado) em navegadores de smartphones com o mesmo termo pré-captura e tela de revisão com tarja por toque.',
      'Processamento e upload em Blob/Base64 via HTML5 Canvas no Mobile Web compatível com Chrome Android e Safari iOS.',
    ],
  },
  {
    version: '1.6.3',
    date: '25/11/2026',
    title: 'Escala Mobile Web 1:1 e Modais Ajustados ao Conteúdo',
    highlights: [
      'Garantida meta tag viewport (width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover) em dist/index.html, 404.html e runtime Web.',
      'Ajustados PotholeDetailModal, SettingsModal e AdminPanelModal para abraçarem a altura natural do conteúdo (maxHeight: 88dvh) sem faixas brancas vazias no navegador.',
    ],
  },
  {
    version: '1.6.2',
    date: '25/11/2026',
    title: 'Alteração de Senha pelo Usuário e Redefinição Administrativa',
    highlights: [
      'Adicionada seção "Segurança da Conta" em Configurações para alteração de própria senha com verificação da senha atual.',
      'Implementada RPC SECURITY DEFINER admin_reset_user_password e modal administrativo "Alterar Senha" na aba Perfis & Contas.',
    ],
  },
  {
    version: '1.6.0',
    date: '25/11/2026',
    title: 'Correção ENOENT/RLS, Revisão com Tarja e Captura Exclusiva Android',
    highlights: [
      'Corrigido erro ENOENT ao salvar e enviar fotos garantindo criação recursiva do diretório e uso direto de base64 em memória na geração e upload.',
      'Garantido vínculo user_id = auth.uid() nas inserções de buracos e verificações mesmo em postagens anônimas, resolvendo violação RLS.',
      'Bloqueado envio de fotos por webcam ou arquivo no navegador Web, exibindo aviso exclusivo para o aplicativo Android.',
      'Adicionado termo de responsabilidade pré-captura, detecção automática de rostos no dispositivo e tela de revisão com tarjas por toque e confirmação obrigatória.',
    ],
  },
  {
    version: '1.5.3',
    date: '25/11/2026',
    title: 'Identificação de Autores para Admin, Ajustes Limpos e Card Opaco',
    highlights: [
      'Preservado user_id interno em relatos e comentários anônimos para moderação administrativa via RPC admin_get_user_identities.',
      'Badges exclusivos de administrador revelando apelido e e-mail real de postagens anônimas no Painel Admin e nos detalhes da via.',
      'Diagnóstico e histórico de versões restritos a administradores; seção Sobre simplificada com botão Ver Tutorial Inicial para todos.',
      'Corrigida a elevação do cartão Área Restrita — Moderação Administrativa com fundo sólido Material You sem artefato cinza.',
    ],
  },
  {
    version: '1.5.2',
    date: '25/11/2026',
    title: 'Ícones Web no GitHub Pages, Flash/Lanterna e Obturador Silencioso',
    highlights: [
      'Corrigida a publicação das fontes @expo/vector-icons no GitHub Pages em dist/fonts/ com injeção @font-face na Web.',
      'Adicionado controle de prontidão da câmera (onCameraReady) e ativação conjunta de flash e lanterna (enableTorch) na captura de buracos.',
      'Som do obturador da câmera silenciado por padrão, com opção "Som da câmera ao fotografar" em Configurações.',
    ],
  },
  {
    version: '1.5.1',
    date: '25/11/2026',
    title: 'Painel Admin Responsivo, Lembrar-me e Modo Demo Somente Leitura',
    highlights: [
      'Cabeçalho do Painel Administrativo ajustado para não cortar o título e barra horizontal de abas com Auditoria integrada e consulta flexível em admin_audit_logs.',
      'Nova opção "Lembrar-me" na aba Entrar para manter ou limpar automaticamente a sessão entre reinicializações (armazenando apenas preferência e e-mail).',
      'Modo Demonstração agora exibe registros e fotos reais da nuvem em modo estritamente somente leitura, com atalho direto para Criar Conta.',
    ],
  },
  {
    version: '1.5.0',
    date: '25/11/2026',
    title: 'Suporte Completo para Navegadores Web e Desktop',
    highlights: [
      'Mapa Leaflet.js compatível com navegadores via iframe + postMessage usando os mesmos azulejos gratuitos OpenStreetMap.',
      'Geolocalização no navegador com fallback automático para centro padrão caso a permissão de GPS no desktop seja recusada.',
      'Envio de fotos no computador via seletor de arquivos ou webcam, com compressão Canvas em dupla resolução (200px e 1080px).',
      'Layout responsivo centralizado (maxWidth: 520) em telas largas para Autenticação, Onboarding e modais.',
    ],
  },
  {
    version: '1.4.0',
    date: '25/11/2026',
    title: 'Sistema de Moderação Administrativa Restrita e Auditoria',
    highlights: [
      'Verificação estrita de privilégios administrativos diretamente na tabela public.app_admins (sem credenciais ou chaves privilegiadas no app).',
      'Moderação inline no Bottom Sheet para administradores excluírem registros com fotos (thumbs/ e originals/) ou comentários individuais com dupla confirmação.',
      'Novo Painel Administrativo em Configurações com abas Registros & Fotos, Comentários, Perfis & Contas e Auditoria.',
      'Exclusão segura de contas via função PostgreSQL SECURITY DEFINER (admin_delete_user_account) e trilha em admin_audit_logs.',
    ],
  },
  {
    version: '1.3.2',
    date: '25/11/2026',
    title: 'Onboarding Rápido, Bottom Sheet Interativo e Cadastro Inteligente',
    highlights: [
      'Novo guia inicial em 3 slides explicando o mapa colaborativo, segurança ao fotografar e privacidade LGPD (reabrível em Configurações > Sobre).',
      'Detalhes do buraco convertidos em Bottom Sheet Material You (85% da tela) com abertura suave e gesto de arrastar para baixo na alça superior.',
      'Tratamento inteligente de e-mail já cadastrado: entra automaticamente se a senha coincidir ou alterna para a aba Entrar sem gerar tela vermelha de erro.',
    ],
  },
  {
    version: '1.3.1',
    date: '24/11/2026',
    title: 'Correção de Loop de GPS, Mapa Leaflet Zero-Chave, Cadastro Imediato e Material You Único',
    highlights: [
      'Corrigido loop infinito de recarregamento de GPS/mapa com inicialização única na montagem e aquisição rápida via última posição conhecida + timeout de 10s.',
      'Substituído o mapa nativo dependente de API Key por Leaflet.js em WebView com azulejos oficiais OpenStreetMap, ponto azul pulsante e marcadores progressivos por zoom.',
      'Adicionado botão flutuante "Minha Localização" para centralizar a câmera sob demanda sem recarregar a tela.',
      'Removida a exigência de confirmação por e-mail no cadastro: login automático imediato após criar conta.',
      'Tema unificado permanentemente em Material You (#1A73E8) em todo o aplicativo.',
    ],
  },
  {
    version: '1.3.0',
    date: '24/11/2026',
    title: 'Sincronização na Nuvem com Supabase, Anonimato LGPD Estrito e Pipeline APK',
    highlights: [
      'Integração com Supabase Auth (cadastro com perfil, login e sessão persistida) mantendo fallback para Modo Demonstração offline.',
      'Envio das fotos para o bucket pothole-photos (thumbs/ e originals/) com cache local exclusivo de miniaturas e carregamento sob demanda da foto original.',
      'Garantia estrita de anonimato LGPD: relatos e verificações anônimas gravam user_id: null e author_nickname: null no banco.',
      'Sincronização geográfica por área visível do mapa (bounding box) com botão de atualização manual no topo.',
      'Configuração EAS Build (eas.json) e script automatizado npm run build:apk para geração do .apk Android.',
    ],
  },
  {
    version: '1.2.0',
    date: '24/11/2026',
    title: 'Marcadores Progressivos por Zoom, Foto Original Sob Demanda e Verificação Comunitária',
    highlights: [
      'Transição automática dos pinos no mapa conforme o zoom: ícones compactos de longe e miniaturas 48x48 arredondadas de perto.',
      'Barra de filtros rápida no mapa para alternar entre Todos, Abertos e Tampados.',
      'Tela de detalhes do buraco com carregamento sob demanda da foto original em alta resolução e visualizador com gesto de pinça/toque.',
      'Fluxo comunitário de atualização de status ("Continua Aberto" ou "Já foi Tampado") com nova foto comprobatória e linha do tempo cronológica.',
    ],
  },
  {
    version: '1.1.0',
    date: '24/11/2026',
    title: 'Captura de Foto, Compressão em Dupla Resolução e Publicação no Mapa',
    highlights: [
      'Nova câmera nativa em tela cheia com guia de enquadramento, controle de flash e pré-visualização imediata.',
      'Compressão automática em duas resoluções (miniatura 200px para o mapa e HD até 1080px para inspeção em tela cheia).',
      'Formulário de novo relato com captura de GPS de alta precisão, endereço editável via Nominatim e opção de publicação anônima.',
      'Persistência local de relatos publicados com visualização instantânea no mapa e foto em alta resolução.',
    ],
  },
  {
    version: '1.0.0',
    date: '24/11/2026',
    title: 'Lançamento Inicial — Fundação, LGPD e Mapa Nativo',
    highlights: [
      'Identidade inicial do Olho na Via para Android (Expo SDK 58 / React Native 0.88).',
      'Design system Material You, autenticação em conformidade com a LGPD e bloqueio obrigatório de GPS.',
      'Três ocorrências de exemplo geradas próximas à sua localização para validação imediata.',
    ],
  },
];
