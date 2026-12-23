# Operação, testes e deploy

## Menu da Mentoria

1. Execute `node --test tests/hub-navigation.test.mjs` para verificar a primeira renderização, o painel incorporado e a janela independente.
2. Abra a Mentoria no Hub com um perfil autorizado. Confira o menu em tela grande e pelo botão **Menu** em tela pequena. Verifique nome, perfil e navegação entre as páginas liberadas.
3. Confirme que os botões gerais de suporte e saída ficam somente na barra do Hub. As ações específicas de cada tela continuam disponíveis.
4. Em janela independente, quando habilitada, confira os atalhos locais de suporte e saída.

## Execução local
```bash
npm install
npm run dev
npm run lint
npm run build
```
O projeto usa Next.js; configure as variáveis de ambiente necessárias ao Supabase e provedores externos **fora do repositório**. Não adivinhar valores de URL/keys.

## Banco
1. Verificar migrações pendentes em `supabase/migrations/`.
2. Aplicar no ambiente correto seguindo procedimento de backup, revisão e controle de mudança.
3. Conferir RLS por perfil, especialmente biblioteca, módulos, simulados, financeiro e suporte.
4. Não rodar scripts que criem/corrijam usuários reais sem revisão.

## Testes de aceite manuais
- Mentor, mentorado, financeiro e suporte acessam somente suas rotas.
- Mentor cria conteúdo e libera um módulo em ambiente de testes.
- Mentorado visualiza apenas aulas permitidas e registra atividade.
- Simulados, biblioteca e upload verificam permissões e formatos.
- Tickets, reset de senha e logs funcionam com trilha de auditoria.
- Financeiro mantém separação de acesso e estados coerentes.
- Testar dispositivos móveis, estado de carregamento e falhas de rede.

## Publicação
Confirmar build, migrações, variáveis e estado do deploy no provedor real. Não afirmar sucesso de produção por este documento; **a mudança atual é somente documental**.

## Entrada da Mentoria pelo Hub

1. Aplique a migração `20261208140000_mentoria_hub_sessions.sql` antes de publicar as rotas. Confira o banco compartilhado com o Hub e a configuração de identidade OIDC do projeto Vercel.
2. Confira o início em `/api/hub/entrada` e o retorno em `/api/hub/retorno` no domínio oficial `www.ceoclubmentoria.app.br`.
3. Teste o atalho com contas vinculadas para os papéis ativos, a abertura da Central pelo suporte, a recusa de um perfil sem permissão e o encerramento da sessão no Hub.
4. Com os perfis ativos autorizados e o atalho validado, ajuste `private.mentoria_hub_settings.exclusive` para `true`. Confira os redirecionamentos de `/login`, `/esqueci-senha` e `/redefinir-senha`. O valor `false` permite a entrada nativa durante a transição.

Para validar as rotas com dados fictícios, execute `node --test tests/central-ticket-session.test.mjs` em Node 22.15 ou mais recente.

Na entrada incorporada, publique antes as rotas da Mentoria e depois habilite o painel no Hub. No navegador, valide a abertura dentro da área de trabalho, o retorno ao Hub, a expiração e o perfil de suporte com e sem sessão da Central já disponível. A suíte local verificou a separação dos cookies, o desafio recebido da janela oficial e o consumo do código pela sessão nativa.

Para verificar o tempo de abertura, cronometre do clique no atalho até o painel ficar visível. Repita com uma sessão ativa do Hub e confira a Central ao alternar para um perfil de suporte. A suíte confirma que, após verificar o código, um vínculo recusado encerra a sessão recém-criada e devolve erro.


## Revisão visual interna 2026-11-18
- Arquivos alterados: três sidebars, componente compartilhado, três layouts de perfil e `app/globals.css`.
- Verificação estática feita sobre os componentes e rotas existentes antes da mudança: menus, destinos, logout e consulta de inscrição de mentorado foram mantidos. Escopo do tema isolado pela classe `ceo-workspace`.
- **Executado:** build de produção na prévia Vercel, com compilação Next.js 16 e verificação TypeScript concluídas (deployment `dpl_FtWdiPAeehcLwnzTATwpu9fL9dEx`, estado READY). **Ainda pendente:** `npm run lint` e os testes reais em Chromium (1366×768, 390×844) com contas de teste dos perfis, incluindo menu móvel, foco por teclado e barras de rolagem. O ambiente de edição via conector GitHub não fornece uma instalação local do projeto para esses comandos.
- A aprovação em código não equivale à publicação no domínio nem à homologação do usuário final.


## Homologação do refinamento interno, 2026-11-18 (segunda etapa)
- Arquivos alterados: `app/mentor/modulos/page.tsx`, `app/globals.css` e documentação funcional.
- Verificação estática feita: eventos de `Nova aula`, `Novo módulo`, busca, filtros, reordenação, edição e liberação preservados; indicadores continuam derivados de `resumo`, sem inclusão de dados simulados.
- Pendências de homologação: lint, build, revisão visual nas resoluções 390px e 1440px, navegação autenticada em cada perfil, contraste/foco por teclado e teste do menu lateral.
- O redesign desta etapa não altera tabelas, migrações ou permissões do Supabase.


## Revisão do design system e do fluxo de códigos em Usuários
- Aplicação visual por marcadores nas páginas existentes de todos os perfis (mentor, mentorado, financeiro via área financeira, suporte) e na Biblioteca compartilhada. O login público e as chamadas Supabase permanecem independentes.
- A emissão de código reutiliza a API `/api/auth/recuperar-senha/suporte`, autorizada no servidor para suporte, com uso único e expiração controlados pelo fluxo atual; sem migração ou credencial nova. O código não é persistido no frontend além do estado temporário da janela. Cópia só por interação explícita.
- Verificar: criação de usuário ativo, emissão para perfil já ativo, bloqueio de emissão em conta não ativa, expiração e consumo do código, permissão de suporte, login sem domínio .com.br, estado de erros, fechamento e cópia do modal.
- Executar build Next.js/TypeScript no preview Vercel e testar a navegação autenticada de todos os perfis em telas móveis e desktop antes de considerar homologado. Não afirmar que telas/dados de produção foram validados apenas pela compilação.

## Implantação e homologação da Central de Suporte

1. Confirme o estado do banco de teste e aplique `supabase/migrations/20261201154000_central_suporte.sql` , depois `supabase/migrations/20261201154500_central_suporte_codigos.sql` e `supabase/migrations/20261202160000_central_suporte_administracao.sql`. Verifique a fila, o histórico, as permissões e o bucket privado `central-suporte-comprovantes` antes de publicar o frontend que depende da migração.
2. Com acesso administrativo ao banco, vincule o UUID da conta ativa da Dra. Luciana em `public.central_suporte_approvers`. A coluna `singleton` só aceita `true` e mantém uma única conta vinculada. Valide o perfil de suporte e teste com usuários fictícios. Verifique que um solicitante visualiza os próprios chamados e que a Dra. Luciana volta ao ticket após entrar no sistema pelo link.
3. Abra chamados com e sem sessão. Confirme o protocolo, o limite de frequência do formulário externo, a fila, os filtros de Acessos e o reaproveitamento de uma tentativa reenviada.
4. Teste a aprovação pelo suporte, o encaminhamento, a aprovação e a negativa pela Dra. Luciana e as recusas por etapa e perfil. Inicie a execução após aprovar. Valide o bloqueio de conclusão sem comprovante e as conclusões com texto e com imagem.
5. Verifique a conversa, as notificações no painel, o aviso nativo com a Central em outra aba e a preservação de tickets anteriores da Mentoria. Confira o título **Central de Suporte | CEO Club Hub** com e sem o contador de avisos. Publique os atalhos da Mentoria e dos sistemas de origem depois de verificar a Central no domínio oficial do Hub. No AVERA, preserve o arquivo restrito para o chamado em aberto e aplique a retirada da abertura legada somente após confirmar os redirecionamentos.
6. Configure o remetente, o número do suporte, o modelo e o reprocessamento conforme o [guia de WhatsApp](central-suporte-whatsapp.md). Use um número de homologação para confirmar que o WhatsApp recebe apenas a entrada de novos chamados e que o link abre a Central.

Se os avisos do WhatsApp precisarem ser pausados, desative a configuração de envio no servidor. Antes de reativar, revise os registros pendentes. Em rollback de interface, preserve os tickets, o histórico e os comprovantes no banco.

A verificação local dos seletores com dados fictícios confirmou a ordem de A a Z no formulário, nos filtros e nas opções administrativas de sistema e unidade. Também confirmou o rótulo inicial de cada campo e a sequência das opções de etapa e prioridade.

Na revisão local, build do Next.js, TypeScript e lint direcionado passaram. Testes em PostgreSQL isolado verificaram preservação do histórico, permissões por perfil, aprovação, negativa, comprovação privada, limites e reenvio do formulário público e reprocessamento da fila. Em Chromium com contas e chamados fictícios, foram conferidos o pedido aberto sem sessão, os filtros de Acessos, o encaminhamento, o link que retorna ao chamado após o login, a aprovação e a comprovação. A entrega real de avisos e a homologação no ambiente da clínica permanecem pendentes.

No Storage gerenciado, o executor da migração pode não ser dono de `storage.objects`. Nesse caso, a criação do bucket privado só prossegue com RLS ativo e com as políticas permissivas de biblioteca e materiais verificadas pela migração. Acesso aos comprovantes é feito no servidor. Revise essas políticas antes de ampliar o acesso a novos buckets.

## Integração da fila com o Hub

A Central depende das funções do banco compartilhado definidas em `20261204142423_hub_central_ticket_sessions.sql` no repositório do Hub. O Hub envia o código de entrada por formulário HTTPS para `/api/central-suporte/hub-session`; o servidor aceita a origem de prévia nominal configurada em `utils/centralTicketSession.ts`. A aplicação troca o código no servidor e redireciona para a aba solicitada. O navegador recebe um cookie protegido de até 30 minutos. A expiração da sessão do Hub ou a revogação de acesso impedem novas operações na fila.

Para homologar, entre no Hub com contas de teste diferentes para suporte e aprovação. Em um pedido de acesso do Hub, decida diretamente pelo suporte e abra a execução. Em outro, encaminhe o pedido, confirme o bloqueio de decisão pelo suporte e decida com a conta destinatária antes de abrir a execução. Confira também o formulário público e o login nativo da Mentoria. Ao habilitar outro domínio do Hub, revise a origem autorizada do formulário antes de publicar.

Com Node 22.15 ou superior e as dependências instaladas, execute `node --test tests/central-ticket-session.test.mjs`. Os oito testes usam os handlers reais do Next e respostas simuladas do Supabase. Cobrem origem, código, vínculo de perfil, escopo da sessão, atribuição das decisões e permissões nas transições. Build de produção, TypeScript e lint direcionado também passaram na verificação local.
