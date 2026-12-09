# Regras de negócio e permissões

## Identidade e perfis

Os painéis e a entrada incorporada permitem enquadramento somente pela origem oficial do Hub. O navegador separa os cookies temporários da entrada incorporada dos da janela independente. A sessão nativa continua sujeita às permissões do perfil e à vigência do vínculo.
Perfis identificados: `mentor`, `mentorado`, `financeiro`, `suporte`. A gestão de usuários distingue estados como ativo, pendente, inativo, bloqueado, cancelado e suspenso. Acesso depende de estado e permissão, não apenas do nome da rota.

## Ensino
- Liberação de módulo: `aberto`, `fechado` ou `agendado`.
- Restringir módulos e simulados de mentorados ao conteúdo autorizado, conforme migrações de julho/agosto de 2026.
- Atividades e tentativas devem estar vinculadas ao mentorado correto; não permitir leitura cruzada.
- Controles de acesso de vídeos e materiais precisam ser revisados junto das APIs.

## Financeiro
- Estados identificados na interface: Pago, Pendente, Atrasado, Cancelado.
- Perfis financeiros e operações de ajuste têm políticas específicas no banco; não supor que mentorados possam modificar valores.

## Suporte e auditoria
- Edição completa de usuários é restringida em migrações de suporte.
- Reset de senha deve utilizar canais autorizados, com logs e controles de segurança.
- Biblioteca e fotos de perfil possuem políticas de autoria e armazenamento privado.

**Regra de arquitetura:** a permissão final deve ser validada no backend e por RLS, não apenas por condicionais no React.

## Central de Suporte e aprovações

- O suporte autenticado com perfil `suporte` opera a fila e registra a execução. A conta da Dra. Luciana, vinculada por UUID a `central_suporte_approvers`, decide os tickets encaminhados a ela. A decisão precisa ser confirmada na conta autenticada, inclusive quando a pessoa abre o link compartilhado do chamado.
- Pedidos encaminhados ficam reservados à decisão da aprovadora. Para concluir uma execução, o suporte precisa de aprovação registrada, etapa **Em execução** e um relato ou uma imagem.
- A Central restringe a leitura aos participantes autorizados. Solicitantes autenticados acompanham os próprios chamados. O formulário externo entrega um protocolo e identifica o pedido como **Identidade a confirmar**.
- Comprovantes ficam disponíveis apenas pela API autenticada. A URL do aviso de novo chamado no WhatsApp do suporte leva ao ticket e exige o login apropriado. O aviso utiliza texto genérico e o identificador do ticket.
- Ao atender senha, código ou alteração de acesso, confirme a identidade por canal conhecido. Cadastre no histórico o que foi feito. Guarde códigos, credenciais e dados de pacientes fora dos tickets e comprovantes.
- A emissão de código vinculada a um ticket da Mentoria exige a etapa **Em execução**, conta de destino elegível e confirmação da identidade. A Central registra a confirmação e a emissão no histórico. Entregue o código diretamente à pessoa identificada.

### Fila de chamados acessada pelo Hub

- A entrada exige uma sessão vigente do Hub com vínculo de suporte ou aprovação na Central. Em cada requisição, a API valida a sessão e confere o papel atual do perfil nativo. O suporte acompanha a fila completa. A aprovadora acompanha os próprios pedidos e os encaminhados à sua conta.
- O suporte pode aprovar ou negar chamados recebidos ou em triagem, incluindo pedidos de acesso do CEO Club Hub. Depois do encaminhamento, somente a aprovadora destinatária pode registrar a decisão. Essas regras também valem ao entrar pela Mentoria com a conta nativa.
- A sessão de chamados do Hub é aceita somente em `/api/central-suporte`. As ferramentas administrativas e a emissão de códigos da Mentoria exigem a autenticação própria dessas rotas.
