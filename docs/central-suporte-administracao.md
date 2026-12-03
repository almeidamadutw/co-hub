# Administração na Central de Suporte

A Central reúne três áreas de trabalho. **Chamados** tem a fila operacional. **Pedidos de acesso** filtra o mesmo fluxo por senha, código, liberação e perfil. **Gerenciar acessos** e **Integrações**, disponíveis ao suporte, consultam os sistemas de origem e oferecem as operações habilitadas por cada conector.

## Uso

1. Entre com o perfil de suporte na Mentoria e abra a Central.
2. Abra **Gerenciar acessos** ou **Integrações**, selecione o sistema e a unidade. A lista apresenta as contas ou conexões do ambiente consultado. Confira a identificação da conta e os campos disponíveis.
3. Para executar criação, alteração, emissão de código, configuração ou teste de conexão administrativa, abra e aprove o chamado apropriado e inicie a execução. Nas ferramentas, selecione o chamado vinculado à mesma unidade, sistema e tipo de ação. Para códigos, confirme a identidade antes de emitir. Na Mentoria, a emissão verifica a conta indicada no chamado.
4. Após a execução, confira o registro da operação no histórico e registre o comprovante necessário para concluir o ticket. Códigos de uso único aparecem na resposta ao suporte e devem ser entregues pelo canal autorizado. As credenciais e os códigos ficam fora do histórico.
5. Se o sistema de origem não confirmar o resultado, confira a execução antes de abrir outro chamado ou repetir a operação.

## Conexões e permissões

- A Mentoria usa as funções da própria aplicação para consultar, criar, atualizar e excluir contas, com os critérios do fluxo de ticket. A emissão de código usa a conta autorizada pela recuperação. Para excluir e anonimizar, a conta precisa estar cancelada e a exclusão deve ser confirmada.
- Os demais sistemas preservam seus próprios cadastros e autenticação. O servidor da Central valida o perfil de suporte e envia apenas ações administrativas conhecidas para um endpoint específico. O sistema de origem assina ou verifica as operações conforme o mesmo contrato e aplica suas permissões e vínculos locais.
- A capacidade de alterar uma integração depende do que seu conector suporta. Uma integração que mostra apenas o estado continua com as credenciais da operação gerenciadas no ambiente do provedor. Uma integração que oferece configuração mantém os segredos no sistema de origem, com campos de senha que chegam vazios à interface.
- As abas só aparecem para suporte. O aprovador acessa a fila de aprovações. O solicitante acompanha apenas suas próprias solicitações. Os endpoints também validam a permissão, de modo independente da navegação.
- O cadastro de suporte da Mentoria e a emissão avulsa têm seus atalhos sob `/central-suporte`. A área de administração da mentoria continua com os fluxos específicos de biblioteca, financeiro e perfil.

## Implantação coordenada

1. Aplique as migrações da Central e `20261202160000_central_suporte_administracao.sql` em um ambiente isolado. Para a prévia, use URL, chave pública e chave de servidor do mesmo banco de testes com perfis sintéticos. Use credenciais do ambiente de produção somente no ambiente que as possui.
2. Em cada sistema, registre o endpoint administrativo, o ator de execução quando exigido e as permissões por unidade. Use uma chave forte exclusiva por conector e ambiente. No servidor da Mentoria, configure `CENTRAL_SUPPORT_{AVERA,LYVRA,STERYA,RE_HUMAN}_ADMIN_URL` e `CENTRAL_SUPPORT_{AVERA,LYVRA,STERYA,RE_HUMAN}_ADMIN_SECRET`, substituindo o trecho entre chaves pelo nome do conector. AVERA e NEZVA compartilham o mesmo backend, com escopos de chamada distintos. Guarde as chaves correspondentes no ambiente do conector.
3. O conector aceita POST com JSON `{system,unit,action,actorId,ticketId,operationId,data}`. Use HMAC SHA-256 sobre `timestamp.rawBody` e os cabeçalhos `x-ceo-support-timestamp` e `x-ceo-support-signature`. O servidor do sistema de origem valida a assinatura, sua validade e a unidade antes de executar. As mutações incluem um chamado aprovado e um identificador de operação.
4. Homologue cada sistema com dados fictícios e confira a separação entre unidades, as permissões de aprovação, a emissão de códigos, os campos de configuração e o histórico. Teste também a recusa do mesmo pedido já executado e de um chamado de outro sistema.
5. Depois de verificar as operações no ambiente correto, publique as entradas da Central e os redirecionamentos dos sistemas de origem. Mantenha os fluxos de entrar na conta e utilizar um código já emitido nos aplicativos que concedem aquele acesso.

## Verificação local

O build Next.js e a verificação TypeScript foram executados com credenciais fictícias. Em PostgreSQL isolado, a suíte confirmou autorização do suporte, exigência de chamado aprovado em execução, recusa de outra unidade, outro sistema e tipo incompatível, bloqueio de duplicidade, histórico da operação e conclusão com comprovação. As validações locais usam cadastros de teste. O acesso aos conectores implantados deve ser homologado antes de desativar as áreas de origem.

## Operação com o CEO Club Hub

Com a entrada central habilitada, o botão **Área de acesso** leva ao Hub. **Falar com suporte** abre o formulário público. O painel da Central usa o mesmo histórico e a mesma fila de aprovações já existentes.

1. Para cadastro, mudança de setor, desativação ou emissão de código do Hub, abra um chamado do sistema **CEO Club Hub**. Informe o login de destino, a unidade e os acessos solicitados. Para acessos que abrangem mais de uma unidade, selecione **Hub · todas as unidades**.
2. O suporte faz a triagem e encaminha à Dra. Luciana. Quando a aprovação for registrada, inicie a execução e abra **Gerenciar acesso deste chamado**. O Hub aproveita o protocolo e o usuário selecionados.
3. No cadastro ou na emissão de código, confirme a identidade pelo canal habitual. A senha é definida pela própria pessoa em **Ativar acesso** ou **Esqueci a senha**. Um chamado executado não pode emitir outro código.
4. Ao atribuir o aplicativo a uma pessoa que já possui conta, use a busca de perfis do sistema e confira nome, papel e unidade. A Central consulta o cadastro de origem. A concessão identifica aquele registro pelo seu identificador estável.
5. Na aba **Integrações**, as operações de configuração e sincronização continuam ligadas ao conector e ao chamado do sistema correspondente.

A configuração requer as duas migrações do repositório `ceo-club-one` no banco da Central, os segredos de comunicação no servidor e o vínculo entre o administrador do Hub e o perfil de suporte existente. O banco operacional de cada aplicativo continua responsável pelos registros da clínica.
