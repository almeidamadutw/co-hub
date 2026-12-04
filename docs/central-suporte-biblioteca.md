# Biblioteca da Mentoria pelo CEO Club Hub

No Hub, abra **Central de Suporte → Operações → CEO Club Mentoria → Biblioteca**. O painel permite criar, editar e excluir pastas, enviar arquivos e links, editar e mover materiais, selecionar o público e abrir os materiais cadastrados. A remoção de material de aula continua na aula de origem.

As rotas `/api/biblioteca` e `/api/biblioteca/pastas` aceitam uma autorização de uso único emitida no banco compartilhado para a sessão ativa de suporte do Hub. O método e o recurso precisam corresponder. A operação usa a identidade da Mentoria vinculada ao suporte. Os critérios de destinatário, o armazenamento, os URLs assinados e a auditoria passam pelos mesmos handlers já usados pelo painel da Mentoria.

1. Instale no banco compartilhado a migração do Hub chamada `hub_biblioteca_requests`.
2. Publique estas rotas na Mentoria e publique a interface do Hub.
3. Com um perfil de suporte do Hub, confira os filtros e a abertura de um item existente. Faça as ações de criação, mudança de destino, substituição de arquivo e exclusão com registros descartáveis no ambiente de validação. Confira a auditoria e a recusa com conta solicitante.
4. Teste o envio até o limite efetivo da hospedagem. O servidor da Mentoria continua aplicando suas regras de extensão e tamanho.

A verificação TypeScript foi concluída. O teste de banco no Hub cobre o acesso de suporte, método e recurso incompatíveis e credenciais de uso único e revogadas.
