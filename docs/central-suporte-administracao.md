# Administração na Central de Suporte

A Central reúne três áreas de trabalho. **Chamados** tem a fila operacional. **Pedidos de acesso** filtra o mesmo fluxo por senha, código, liberação e perfil. **Gerenciar acessos** e **Integrações**, disponíveis ao suporte, consultam os sistemas de origem e oferecem as operações habilitadas por cada conector.

## Uso

1. Entre no CEO Club Hub com um perfil de suporte e abra a Central de Suporte.
2. Abra **Gerenciar acessos** ou **Integrações**, selecione o sistema e a unidade. A lista apresenta as contas ou conexões do ambiente consultado. Confira a identificação da conta e os campos disponíveis.
3. Para executar criação, alteração, emissão de código, configuração ou teste de conexão administrativa, abra e aprove o chamado apropriado e inicie a execução. Nas ferramentas, selecione o chamado vinculado à mesma unidade, sistema e tipo de ação. Para códigos, confirme a identidade antes de emitir. Na Mentoria, a emissão verifica a conta indicada no chamado.
4. Após a execução, confira o registro da operação no histórico e registre o comprovante necessário para concluir o ticket. Códigos de uso único aparecem na resposta ao suporte e devem ser entregues pelo canal autorizado. As credenciais e os códigos ficam fora do histórico.
5. Se o sistema de origem não confirmar o resultado, confira a execução antes de abrir outro chamado ou repetir a operação.

## Conexões e permissões

- A Mentoria usa as funções da própria aplicação para consultar, criar, atualizar e excluir contas, com os critérios do fluxo de ticket. A emissão de código usa a conta autorizada pela recuperação. Para excluir e anonimizar, a conta precisa estar cancelada e a exclusão deve ser confirmada.
- Os demais sistemas preservam seus próprios cadastros e autenticação. O servidor da Central valida o perfil de suporte e envia apenas ações administrativas conhecidas para um endpoint específico. O sistema de origem assina ou verifica as operações conforme o mesmo contrato e aplica suas permissões e vínculos locais.
- A capacidade de alterar uma integração depende do que seu conector suporta. Uma integração que mostra apenas o estado continua com as credenciais da operação gerenciadas no ambiente do provedor. Uma integração que oferece configuração mantém os segredos no sistema de origem, com campos de senha que chegam vazios à interface.
- As abas só aparecem para suporte. O aprovador acessa a fila de aprovações. O solicitante acompanha apenas suas próprias solicitações. Os endpoints também validam a permissão, de modo independente da navegação.
- O Hub oferece gestão de contas e emissão de códigos em **Acessos**, além das ferramentas de financeiro, histórico e biblioteca da Mentoria em **Operações**. A área de conta pessoal fica em **Minha conta** na Mentoria.

## Implantação coordenada

1. Aplique as migrações da Central e `20261202160000_central_suporte_administracao.sql` em um ambiente isolado. Para a prévia, use URL, chave pública e chave de servidor do mesmo banco de testes com perfis sintéticos. Use credenciais do ambiente de produção somente no ambiente que as possui.
2. Em cada sistema, registre o endpoint administrativo, o ator de execução quando exigido e as permissões por unidade. Use uma chave forte exclusiva por conector e ambiente. No servidor da Mentoria, configure `CENTRAL_SUPPORT_{AVERA,LYVRA,STERYA,RE_HUMAN}_ADMIN_URL` e `CENTRAL_SUPPORT_{AVERA,LYVRA,STERYA,RE_HUMAN}_ADMIN_SECRET`, substituindo o trecho entre chaves pelo nome do conector. AVERA e NEZVA compartilham o mesmo backend, com escopos de chamada distintos. Guarde as chaves correspondentes no ambiente do conector.
3. O conector aceita POST com JSON `{system,unit,action,actorId,ticketId,operationId,data}`. Use HMAC SHA-256 sobre `timestamp.rawBody` e os cabeçalhos `x-ceo-support-timestamp` e `x-ceo-support-signature`. O servidor do sistema de origem valida a assinatura, sua validade e a unidade antes de executar. As mutações incluem um chamado aprovado e um identificador de operação.
4. Homologue cada sistema com dados fictícios e confira a separação entre unidades, as permissões de aprovação, a emissão de códigos, os campos de configuração e o histórico. Teste também a recusa do mesmo pedido já executado e de um chamado de outro sistema.
5. Depois de verificar as operações no ambiente correto, publique as entradas da Central e os redirecionamentos dos sistemas de origem. Mantenha os fluxos de entrar na conta e utilizar um código já emitido nos aplicativos que concedem aquele acesso.

## Conexão do Hub com a Central e a Mentoria

- O endpoint de servidor `POST /api/hub/integrations` recebe as ações `status` de Central e Mentoria e `whatsapp-process` da Central. A configuração usa uma credencial dedicada em `HUB_INTEGRATIONS_SECRET` ou no Vault compartilhado com o Hub. Nesse caso, aplique primeiro a migração do Hub que cria `hub_verify_integration_secret`.
- A Central revalida o perfil de suporte e o acesso às quatro unidades do vínculo central. O status consulta a fila de avisos ou confirma a conexão do Supabase. Configurações e tokens permanecem no servidor.
- Para homologar, entre no Hub com uma conta de suporte e confira os estados nas duas integrações. Use uma fila de teste para acionar **Processar avisos pendentes** e confira o resultado no chamado e o funcionamento do agendamento. Verifique a recusa com conta de aprovação e conta solicitante.
- Para gerenciar a conta nativa da Mentoria, abra um pedido de acesso com o login da Mentoria, registre a aprovação e inicie a execução. Use **Gerenciar acesso deste chamado** no Hub. A tela carrega a conta identificada pelo pedido e oferece criação, edição, emissão de código ou exclusão da conta cancelada, conforme o tipo do chamado e a situação da conta.
- O fluxo usa os mesmos cadastros e APIs da Mentoria. A criação de uma conta ativa continua a emitir o código inicial. O código avulso continua vinculado ao chamado e exige confirmação de identidade. A exclusão anonimiza a conta cancelada e preserva o histórico. Aplique `20261204184039_mentoria_account_ticket_login.sql` antes de publicar o formulário do Hub para guardar o login da Mentoria em todos os tipos de pedido de acesso.

## Verificação local

O build Next.js e a verificação TypeScript foram executados com credenciais fictícias. Em PostgreSQL isolado, a suíte confirmou autorização do suporte, exigência de chamado aprovado em execução, recusa de outra unidade, outro sistema e tipo incompatível, bloqueio de duplicidade, histórico da operação e conclusão com comprovação. As validações locais usam cadastros de teste. O acesso aos conectores implantados deve ser homologado antes de desativar as áreas de origem.

Os testes de sessão em `tests/central-ticket-session.test.mjs` também verificaram o conector com respostas simuladas do Supabase. Foram exercitados a credencial dedicada, o Vault, a checagem de suporte global, o status de Mentoria, a contagem da fila, o processamento e a recusa quando o WhatsApp está desativado.

## Endereços antigos da Mentoria

As famílias de rotas `/central-suporte` e `/suporte` redirecionam para a Central oficial do CEO Club Hub. O redirecionamento leva o identificador válido do chamado, sistema, unidade, categoria e aba, quando aplicáveis. As antigas ferramentas de acesso e código abrem **Gerenciar acessos**. Biblioteca, financeiro e histórico abrem a visão correspondente das **Operações** da Mentoria. **Minha conta** é edição do próprio perfil e abre a rota `/mentor/conta`.

Os atalhos de suporte nos painéis e na recuperação de senha levam diretamente ao Hub. O login de uma conta de suporte abre a Central. Os botões já aprovados nos modelos de WhatsApp passam pelo redirecionamento de compatibilidade. Os endpoints da Mentoria que atendem o Hub usam as autorizações existentes da Central. Os pedidos de acesso do LYVRA e STERYA identificam a conta pelo login nativo e encaminham o código de unidade ao banco.

Publique os redirecionamentos da Mentoria junto com a liberação do suporte no domínio oficial do Hub. Confira o histórico com a identidade do solicitante, o retorno ao chamado após o login e a autorização separada de suporte e aprovação.

Para usar uma conta existente, selecione **Entrar com a conta da Mentoria** na Central. A página de entrada autentica a sessão no Supabase e retorna ao chamado no Hub por código único vinculado ao navegador. A permissão permanece associada à conta e à sessão autenticada da Mentoria. O solicitante acompanha suas solicitações, a aprovadora recebe seus chamados encaminhados e o perfil com acesso auxiliar ao suporte utiliza as operações da Mentoria.

A implantação depende da migração `hub_mentoria_native_session` e da versão correspondente do Hub. Em homologação, confira expiração, revogação da sessão, recusa de código reutilizado e acesso às ferramentas de acordo com o perfil nativo.
