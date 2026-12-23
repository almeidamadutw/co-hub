# Histórico da documentação | CEO Club plataforma

## 2026-12-23 — Menu e cabeçalhos da Mentoria no Hub

A Central de Suporte e a saída ficam na barra do Hub quando a Mentoria abre dentro dele. Em janela própria, os controles locais continuam disponíveis.

A compilação, o TypeScript, o ESLint dos arquivos alterados e os 25 testes passaram. No Chromium, o menu foi testado com dados fictícios em 390 e 1366 px, nos dois modos. A conferência com uma conta real continua pendente.

## 2026-12-09 — Mentoria dentro da área de trabalho do Hub

- Os painéis aceitam a entrada incorporada exclusivamente pela origem oficial do Hub. A sessão conserva o papel nativo. O suporte segue para a Central.
- A abertura reaproveita a identidade verificada e reduz as consultas de autenticação antes do painel. A suíte local cobre o vínculo recusado, incluindo o encerramento da sessão recém-criada.

## 2026-12-08 — Entrada da Mentoria pelo CEO Club Hub

- O atalho do Hub abre o painel do perfil nativo vinculado. A sessão Supabase continua usando as permissões já definidas para esse perfil.
- A Central mantém o caminho de entrada para a operação de suporte. O bloqueio da entrada nativa depende da ativação da configuração de troca.
- As rotas foram verificadas com dados fictícios, incluindo PKCE, código de uso único, recusa de outra origem e redirecionamento legado. A migração foi testada em PostgreSQL isolado.

## 2026-12-07 — Chamados por empresa e unidade

- A API da Central aceita a empresa e a unidade nos pedidos autenticados e usa o cadastro do Hub para validar a abrangência. A fila e o detalhe incluem os nomes gravados no chamado.
- Os testes de servidor cobrem pedidos de acesso com unidade e empresa inteira, chamados técnicos por empresa, validação de identificadores e leitura pela conta autorizada.

## 2026-12-07 — Cancelamento de chamados abertos por engano

- A API da Central aceita o cancelamento autorizado, consulta a elegibilidade no banco e oferece o filtro **Cancelado**. O motivo e o ator ficam no histórico do protocolo.
- Os testes de servidor cobrem a sessão, o envio da ação, a recusa de execução incompatível e a consulta de chamados cancelados.

## 2026-12-06 — Entrada na Central com a conta da Mentoria

- A Mentoria verifica a sessão do Supabase e emite um código de uso único vinculado à entrada iniciada no Hub. Solicitantes e aprovadores preservam o acesso do próprio perfil na Central.
- O teste de servidor cobre destino conhecido, origem, identidade da sessão e retorno do código no fragmento.

## 2026-12-04 — Suporte da Mentoria na Central do Hub

- As antigas rotas de suporte encaminham chamados, acessos, códigos, integrações, biblioteca, financeiro e histórico para as visões do Hub.
- Os atalhos e o login de suporte abrem o Hub. A edição de conta pessoal continua na Mentoria. A aplicação disponibiliza as APIs que atendem o Hub.
- A suíte de sessão passou com 14 testes. A cobertura inclui URLs antigas, encaminhamento para a conta pessoal e remoção de parâmetros além do contexto permitido.


## 2026-12-04 — Administração da Biblioteca pelo Hub

- A Biblioteca aceita autorizações de uso único do suporte do Hub em suas duas rotas, com verificação de método, recurso e sessão. As mesmas rotinas de documentos, pastas, armazenamento e auditoria atendem o Hub.
- TypeScript aprovado. A leitura autenticada e os envios precisam de homologação após a publicação das rotas.

## 2026-12-04 — Encaminhamento das entradas da Central

- Quando habilitado no servidor, pedidos novos, aprovações, integrações e consultas de equipe chegam à Central do Hub. Links de chamado preservam o protocolo. As entradas de consulta do solicitante e administração nativa permanecem acessíveis durante a transição.

## 2026-12-04 — Integrações da Central e da Mentoria pelo Hub

- A Central oferece ao Hub a consulta da configuração e da fila de avisos do WhatsApp, além do processamento de avisos com a rotina já usada pelo agendamento. O mesmo conector consulta a conexão do Supabase da Mentoria.
- O build de produção, o TypeScript, o lint dos arquivos alterados e onze testes de sessão e integração passaram. Os testes usaram respostas simuladas. Homologue o envio no ambiente configurado.

## 2026-12-04 — Acessos nativos da Mentoria pelo Hub

- Criação, edição, emissão de código e exclusão de conta cancelada usam o cadastro da Mentoria e o chamado em execução. A autorização confere o perfil e o login vinculados ao ticket.
- Os testes do conector cobrem o login solicitado, a recusa de outra conta, a confirmação de identidade e exclusão, o bloqueio de duplicidade e o vínculo do código.

## 2026-12-04 — Aprovação direta de pedidos de acesso do Hub

- O suporte pode aprovar, negar ou encaminhar um pedido de acesso recebido ou em triagem. Após encaminhar, a decisão cabe à Dra. Luciana quando o chamado estiver atribuído à conta dela. A decisão e a execução continuam em etapas próprias, com registro no histórico.
- Build, lint dos arquivos alterados e oito testes de sessão da Central passaram. As transições foram verificadas com o Supabase simulado.

## 2026-12-04 — Nome da Central de Suporte

- O título da Central na aba do navegador usa CEO Club Hub ao abrir a página e ao exibir o contador de avisos. A documentação e o texto sugerido para o modelo de WhatsApp usam o mesmo nome.
- O build, o lint dos arquivos alterados e os oito testes de sessão da Central passaram. O título foi conferido na página renderizada localmente.

## 2026-12-04 — Fila e aprovações pelo CEO Club Hub

- A Central recebe a sessão do Hub em uma entrada exclusiva de chamados e abre a fila selecionada. O encaminhamento de pedidos de acesso do Hub exige a decisão da aprovadora atribuída. A autorização de administração e emissão de códigos continua exigindo a sessão nativa da Mentoria.

## 2026-12-04 — Usuário do Hub nos pedidos de acesso

- O formulário de suporte vincula o usuário `@ceoclubhub` ao chamado de acesso e exibe o vínculo no detalhe para conferência. A validação local cobriu abertura com e sem sessão, rejeição de dados inválidos, leitura do chamado e pedidos dos demais fluxos com Supabase simulado. Build e lint dos arquivos alterados passaram.

## 2026-12-03 — Ordenação na Central de Suporte

- Os seletores de sistema, unidade e tipo de pedido exibem os nomes de A a Z no formulário e nos filtros. **Gerenciar acessos** e **Integrações** também exibem sistema e unidade de A a Z.

## 2026-12-02 — Administração na Central de Suporte

- Adicionadas as abas de gestão de contas e integrações para o suporte. As alterações são vinculadas a chamados aprovados, com registro no histórico.
- Redirecionadas as telas antigas de acessos da Mentoria para a Central. Os conectores de outros sistemas exigem configuração e homologação por unidade.

## 2026-12-01 — Central de Suporte do CEO Club Hub

- Criada a fila de tickets da Mentoria e dos sistemas da clínica, com aba Acessos e filtros por sistema, unidade, categoria, etapa, prioridade e situação da identidade.
- Adicionadas a decisão pelo suporte, a aprovação encaminhada à Dra. Luciana, a exigência de comprovante na conclusão e o histórico de movimentação.
- Preparados avisos no navegador e processamento do WhatsApp para avisar o número do suporte sempre que chega um novo chamado. Aprovações e decisões aparecem na Central, com link copiável para a Dra. Luciana. Os pedidos de recuperação entram na Central, e a emissão avulsa exige um chamado da Mentoria aprovado, em execução e vinculado à conta. Ativação e homologação do envio dependem da configuração do ambiente.

## 2026-11-28 — Carga inicial do painel do mentorado

As oito leituras independentes começam após a verificação do perfil. A renderização usa as mesmas regras de agenda, liberação de módulos, exibição de resultados e cobrança.

## 2026-11-18 — Sistema visual interno e códigos de ativação em Usuários

- Aplicado o design system executivo navy/prata nas páginas reais de mentor, mentorado e suporte, incluindo biblioteca compartilhada e telas financeiras, mantendo os dados e handlers.
- Criados estilos comuns para barra superior, banners, cartões, indicadores, formulários e controles, com foco em responsividade e consistência com a barra lateral.
- Em Suporte → Usuários, contas ativas agora têm ação visível para gerar código temporário de ativação/troca diretamente na lista e ficha, reutilizando o endpoint já autorizado. A janela de uso único exibe o código e permite copiá-lo; não é registrado em logs ou armazenamento persistente.
- Documentação funcional e pendências atualizadas. Build de preview e QA visual/autenticado devem ser registrados após execução.

## 2026-11-18 — Harmonização do conteúdo interno com a nova sidebar

- Atualizada a página de Módulos do mentor com cabeçalho azul-marinho editorial, botões em prata, KPIs em grade compacta, faixa de status sem duplicação de indicadores e cartões com acabamento leve.
- Estilos compartilhados refinados para cartões, superfícies, campos e fundo dos painéis internos.
- Sem alteração dos dados, funções administrativas ou chamadas Supabase.
- Build e QA visual dependem da validação de preview; arquivo de logo oficial transparente permanece pendente.

## 2026-11-18 — Reestilização dos painéis internos (branch de revisão)

- Novo componente compartilhado de navegação executiva navy/prata para mentora, mentorado, financeiro e suporte, mantendo as rotas, o logout, as informações de perfil e o acesso condicional ao suporte.
- Removida a imagem JPEG com fundo e moldura dos menus. Utilizada coroa vetorial prateada provisória sem caixa; aguardando a marca transparente oficial.
- Escopo visual criado para `/mentor`, `/mentorado` e `/suporte`: fundo em camadas, cabeçalhos translúcidos, cartões de sombras suaves, navegação adaptativa e estados de foco.
- Sem modificações em regras de negócio, acessos, dados e APIs. Verificação estática realizada e build de preview aprovado na Vercel, incluindo TypeScript; lint e testes de navegação autenticada ainda pendentes.

## 2026-11-18 — Ajustes visuais no login

A coroa percorre cada trecho da animação em seis segundos. O formulário usa um interruptor para manter a sessão e um botão secundário de recuperação abaixo de **Entrar**. Build e lint aprovados. Testados a duração da animação, o movimento reduzido, a seleção por teclado e o acesso à recuperação em Chromium nas larguras de 320, 390, 1024 e 1440 px.

## 2026-11-18 — Login curto e códigos de acesso

- Contas existentes usam o identificador curto com a senha atual. Novos cadastros ativos recebem um código de ativação exibido ao suporte.
- A recuperação abre um chamado. A emissão fica disponível na central de suporte e a pessoa define sua nova senha com o código.
- Build e lint dos arquivos centrais de acesso aprovados. No Chromium, com Auth e RPCs simulados, foram testados o login curto, o pedido, a emissão autorizada, a definição de senha e a recusa de reutilização. A API recusou emissão anônima.
- Migração aplicada. Verificadas as permissões no banco e a compatibilidade dos sete cadastros existentes.

## 2026-11-18 — Entrada da plataforma

- Nova composição em azul-marinho e prata com coroa ilustrada e abertura do formulário na própria rota.
- Build de produção e lint da página aprovados. Testes locais em Chromium nas larguras de 320, 390, 768 e 1440 px verificaram a entrada por `/`, o foco no e-mail, a visibilidade da senha, a desmarcação de manter conectado, o erro de credenciais com resposta simulada e a navegação para recuperar a senha.
- A homologação de login com contas reais dos quatro perfis depende do ambiente de teste.

## 2026-11-11 — Primeira versão padronizada
- Substituído o README vazio por guia funcional e técnico.
- Criados capítulos sobre perfis, módulos, jornadas, banco/APIs, integrações, acesso, testes e pendências.
- Documentadas rotas de mentor, mentorado e suporte; cenário financeiro registrado conforme as telas e migrações.
- Registradas as diferenças entre existência de código e validação real de produção.
- **Nenhuma funcionalidade nem dado operacional foi alterado.**

Nas próximas mudanças, registrar `data | módulo | alteração | migração/API relacionada | como testar`.
