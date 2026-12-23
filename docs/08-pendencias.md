# Pendências e pontos de validação

| Tema | Estado da documentação | Ação |
| --- | --- | --- |
| Menu da Mentoria no Hub | Identificação preservada e controles repetidos removidos do menu e das páginas incorporadas | Conferir a navegação com sessão real após a publicação. |
| Entrada da Mentoria pelo Hub | Rotas e vínculo da sessão nativa implementados e testados com dados fictícios | Validar em produção com perfis ativos vinculados, liberar o atalho e ativar o redirecionamento dos logins antigos. |
| Painel da Mentoria dentro do Hub | Entrada incorporada e transferência para a Central implementadas e testadas com dados fictícios | Homologar no navegador em ambiente publicado, incluindo tela pequena e reprodução de aulas. |
| Tempo de autenticação na Mentoria | Consulta repetida ao perfil removida durante o vínculo e identidade verificada reaproveitada na abertura | Medir em produção com perfil de painel e de suporte. |
| Biblioteca pelo Hub | Autorização por sessão e escopo implementada, TypeScript verificado | Homologar a abertura, o upload, as ações e a auditoria no ambiente configurado antes de desligar a tela antiga. |
| Seletores da Central de Suporte | Ordenação de sistema, unidade e tipo de pedido implementada e verificada com dados fictícios, incluindo os seletores administrativos de sistema e unidade | Conferir os filtros da fila e os seletores administrativos ao entrar com o perfil de suporte. |
| Abertura do painel do mentorado | Leituras independentes iniciadas em paralelo | Medir a abertura no navegador com sessão autenticada e conferir os blocos do painel. |
| Inventário integral de tabelas e políticas RLS | Parcial, migrações disponíveis | Gerar catálogo de dados e permissões por tabela antes de mudanças sensíveis |
| Homologação de cada rota por perfil | Não executada nesta revisão | Validar com contas de teste no ambiente |
| Fluxo real de upload Cloudflare Stream | Código de integração presente | Confirmar credenciais, permissões, quotas e tratamento de erros |
| Sincronização calendário ICS | Endpoint presente | Verificar disponibilidade, links e limites |
| Coerência de módulos publicados com planejamento pedagógico | A validar | Comparar banco, interface e conteúdos aprovados |
| Histórico de mudanças anteriores à padronização | Parcial no Git | Não reconstruir versões fictícias; registrar novas mudanças daqui para frente |
| Atendimento financeiro e rotinas | Rotas presentes | Conferir políticas/estados com a equipe responsável |

**Não confundir lacuna de auditoria com erro comprovado no produto.** Atualizar o status com evidência de teste, código ou configuração.

## Identidade visual

Entrada implementada em `/login`, com ajuste de velocidade da coroa e controles de acesso revisados. A extensão da identidade aos painéis internos está implementada em branch para revisão, ainda sem homologação visual final.

## Acesso por código

Pedido, emissão, ativação e troca de senha implementados. Falta homologar o fluxo completo com uma conta dedicada no ambiente publicado.


## Atualização de identidade interna, 2026-11-18
O menu compartilhado e o tema navy/prata foram implementados na branch `design/ceo-interior-elegante-20261118` para avaliação. **Pendências:** lint e QA visual por perfil (build de preview Vercel aprovado), conferência da responsividade em produção de preview e troca da coroa vetorial pela logo oficial prata com transparência quando enviada.


## Refinamento da área interna, 2026-11-18
- Implementado na branch de trabalho: hero e KPI mais compactos na tela de Módulos; ajuste das superfícies globais e campos dos painéis.
- A validar em preview: responsividade, leitura de títulos longos, modais existentes e consistência com os dashboards de mentorado e suporte.
- A logo oficial transparente ainda requer um arquivo de imagem acessível no repositório ou no chat para substituição segura; não substituir a marca por recorte de print.


## Etapa visual completa e códigos de acesso, 2026-11-18
- Implementado em branch de revisão: classes de design system em todos os painéis e Biblioteca; nova central de emissão e cópia de códigos dentro de **Suporte → Usuários**.
- Pendente: homologação visual em dispositivos reais, verificação das áreas que possuam layouts próprios e testes funcionais autenticados da emissão, expiração, cópia e consumo de OTP.
- A marca prateada oficial foi enviada em PNG com fundo preto; a substituição do símbolo provisório ainda depende de disponibilizar uma versão transparente incorporável ao repositório, preservando o traço oficial.

## Central de Suporte do CEO Club Hub

| Tema | Estado | Ação |
| --- | --- | --- |
| Nome da Central na aba do navegador | Implementado no título inicial e com o contador de notificações | Conferir após o deploy e revisar o texto do modelo de WhatsApp cadastrado na Meta. |
| Entrada na fila pelo CEO Club Hub | Implementada para suporte e aprovação, com vínculo ao perfil nativo | Homologar a decisão direta e a decisão encaminhada com duas contas de teste no domínio publicado. |
| Fila, aba Acessos, decisão e comprovante | Implementados no código em revisão | Homologar as etapas com contas e tickets fictícios. |
| Cancelamento por abertura errada | API implementada com histórico e filtro de cancelados | Conferir a integração com a versão publicada da Central do Hub após a migração do banco. |
| Chamados por empresa e unidade | API autenticada envia a abrangência ao banco, e fila e detalhe exibem os campos para chamados autorizados | Homologar no Hub publicado com um pedido por unidade e outro por empresa. |
| Identidade da aprovadora | Vinculação necessária no ambiente | Confirmar a conta da Dra. Luciana e testar o link com sessão expirada. |
| WhatsApp | Processador e fila implementados | Confirmar remetente, número do suporte, modelo aprovado de novo chamado e agendamento. Homologar com um número de teste. |
| Links dos sistemas de origem | Dependem da publicação coordenada dos projetos | Validar o destino da Central em cada sistema e preservar os históricos durante a transição. |
| Notificação do navegador | Depende da permissão do navegador | Verificar o contador e a notificação com duas abas e com a permissão recusada. |

## Gestão de acessos e integrações

- O formulário da Central já vincula o usuário do Hub ao pedido de acesso. Pendente de homologação publicada a passagem do novo chamado pela aprovação e pela execução no Hub.

- Implementada a gestão de contas da Mentoria e o contrato de integração com os sistemas de origem.
- Implementado o conector para consultar o Supabase da Mentoria e a fila do WhatsApp da Central e processar avisos pendentes pelo Hub. Pendente a homologação do conector publicado com credenciais e fila de teste.
- Implementadas criação, edição, emissão de código e anonimização de contas nativas da Mentoria no Hub por chamado aprovado. Valide com um perfil de teste cada operação e as recusas de tipo, conta e estado antes de trocar a entrada legada.
- Implementado o encaminhamento das telas antigas da Mentoria ao Hub. Homologue a Central do Hub em produção com solicitante, suporte e aprovador antes de publicar os redirecionamentos da Mentoria.
- Implementada a entrada com a conta da Mentoria no Hub. A homologação publicada requer a migração da sessão nativa e a conferência dos acessos de solicitante, aprovadora e suporte auxiliar.
- Homologação pendente por sistema e unidade. A prévia da Vercel exige conexão com um banco isolado antes do teste visual com perfil de suporte.
- Publique os redirecionamentos dos sistemas somente após verificar as ferramentas correspondentes na Central.
