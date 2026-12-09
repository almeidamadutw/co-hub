# Dados e integrações

## Entidades de referência
A aplicação utiliza conjuntos de registros para perfis, módulos/aulas, materiais, liberação de módulos, mentorados, atividades, simulados, tentativas, agenda, financeiro, biblioteca/pastas, tickets e logs. Tabelas e colunas exatas devem ser verificadas nas migrações e nas consultas antes de alterações.

Exemplos diretamente observados:
- `profiles` com campos como `role`, `status` e identificação;
- módulos com estado de liberação `aberto`, `fechado` e `agendado`;
- parcelas financeiras com `Pago`, `Pendente`, `Atrasado`, `Cancelado`;
- eventos de agenda com `Confirmada`, `Aguardando`, `Concluída`, `Cancelada`.

## Interfaces de API no repositório
- `app/api/admin/modulos/route.ts` e `admin/usuarios/route.ts`;
- `app/api/tickets/route.ts`;
- `app/api/biblioteca/route.ts` e `biblioteca/pastas/route.ts`;
- `app/api/simulados/mentorado/route.ts`;
- `app/api/cloudflare/stream/upload-url/route.ts`;
- `app/api/calendar/ics/route.ts`;
- `app/api/perfil/foto/route.ts`;
- `app/api/auth/` para recuperação e redefinição de senha.

## Integrações

- Na entrada incorporada, `/api/hub/entrada?embed=1` devolve o desafio PKCE ao Hub. As rotas de retorno e troca usam cookies temporários particionados. A troca mantém a sessão nativa do Supabase vinculada à autorização do Hub.
- A troca confirma o perfil atual ao vincular a sessão nativa. Na abertura do painel, a Mentoria aproveita o usuário recém-verificado pelo Supabase Auth para consultar seu perfil na aplicação.
Supabase é a fonte de identidade/persistência. Há caminhos para armazenamento de arquivo, vídeo e exportação de calendário ICS. Verificar em ambiente quais serviços externos estão configurados antes de afirmar que estão ativos.

## Segurança de dados
Manter autenticação na API, políticas de Row Level Security, bucket de foto privado e validação de permissões financeiras; conferir migrações em `supabase/migrations`. Nunca documentar senhas ou registros pessoais reais.

## Identidade e códigos de acesso

A interface aceita `nome@ceoclubmentoria`. O adaptador em `utils/loginCEO.ts` resolve o endereço técnico já cadastrado no Auth. A senha e o UUID existentes continuam associados ao mesmo perfil. O suporte gera códigos com a API administrativa do Auth. A aplicação registra uma assinatura HMAC do código vinculada ao perfil e ao pedido, e valida a prova de uso único antes de alterar a senha. A validade segue o limite de OTP configurado no Auth e a janela de até duas horas da solicitação. A rotação da chave administrativa exige nova emissão para códigos pendentes.

A migração `20261118131015_codigos_de_acesso.sql` registra o pedido na fila de chamados, vincula a emissão à solicitação e atualiza o histórico na conclusão. As quatro funções são restritas ao papel de serviço.

## Central de Suporte

- `GET /api/central-suporte` lista os tickets permitidos e aceita filtros por sistema, unidade, categoria, etapa, prioridade, identidade do solicitante e busca. `?ticket=<uuid>` abre um ticket. Para consultar avisos, use `?mode=notifications`. `?mode=proof&ticket=<uuid>` devolve a imagem apenas para a equipe autorizada.
- `POST /api/central-suporte` recebe a abertura, o registro de leitura e os comandos do fluxo. A abertura usa uma chave de idempotência por envio. A entrada sem login tem limites por IP, e-mail e volume global a cada hora.
- Os novos pedidos de acesso do Hub enviam `companyId` e `branchId` para a função `hub_create_company_ticket`, restrita ao servidor. O banco confere a unidade da empresa e define o campo de unidade usado pelos fluxos anteriores. Uma unidade nula abrange a empresa escolhida. A fila e o detalhe de chamados autorizados recebem os identificadores e os nomes da empresa e da unidade gravados no pedido.
- A migração `20261201154000_central_suporte.sql` acrescenta sistema, unidade, etapa, decisão e comprovação a `suporte_tickets`. `suporte_ticket_mensagens` conserva as conversas anteriores. `central_suporte_events` contém as movimentações, `central_suporte_notifications` registra os avisos por destinatário e `support_whatsapp_jobs` sustenta o envio e as novas tentativas dos avisos de novos chamados ao WhatsApp do suporte.
- A integração de entrada aceita `?sistema=avera|nezva|lyvra|sterya|re-human|mentoria|cc-one`, `?unidade=sorocaba|salto|mentoria|outra` e `?categoria=senha|codigo|acesso`, entre as categorias disponíveis. Envie identificadores de contexto sem nomes, e-mails, senhas, códigos ou outros dados pessoais na URL.
- O envio e a retomada dos avisos pelo WhatsApp usam um processo separado da consulta dos tickets. Veja o modelo, as variáveis e ponto de execução no [guia de WhatsApp](central-suporte-whatsapp.md).
