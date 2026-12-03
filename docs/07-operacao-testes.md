# Operação, testes e deploy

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
5. Verifique a conversa, as notificações no painel, o aviso nativo com a Central em outra aba e a preservação de tickets anteriores da Mentoria. Publique os atalhos do CEO Club One e dos sistemas de origem depois de verificar a Central no domínio da Mentoria. No AVERA, preserve o arquivo restrito para o chamado em aberto e aplique a retirada da abertura legada somente após confirmar os redirecionamentos.
6. Configure o remetente, o número do suporte, o modelo e o reprocessamento conforme o [guia de WhatsApp](central-suporte-whatsapp.md). Use um número de homologação para confirmar que o WhatsApp recebe apenas a entrada de novos chamados e que o link abre a Central.

Se os avisos do WhatsApp precisarem ser pausados, desative a configuração de envio no servidor. Antes de reativar, revise os registros pendentes. Em rollback de interface, preserve os tickets, o histórico e os comprovantes no banco.

A verificação local dos seletores com dados fictícios confirmou a ordem de A a Z no formulário, nos filtros e nas opções administrativas de sistema e unidade. Também confirmou o rótulo inicial de cada campo e a sequência das opções de etapa e prioridade.

Na revisão local, build do Next.js, TypeScript e lint direcionado passaram. Testes em PostgreSQL isolado verificaram preservação do histórico, permissões por perfil, aprovação, negativa, comprovação privada, limites e reenvio do formulário público e reprocessamento da fila. Em Chromium com contas e chamados fictícios, foram conferidos o pedido aberto sem sessão, os filtros de Acessos, o encaminhamento, o link que retorna ao chamado após o login, a aprovação e a comprovação. A entrega real de avisos e a homologação no ambiente da clínica permanecem pendentes.

No Storage gerenciado, o executor da migração pode não ser dono de `storage.objects`. Nesse caso, a criação do bucket privado só prossegue com RLS ativo e com as políticas permissivas de biblioteca e materiais verificadas pela migração. Acesso aos comprovantes é feito no servidor. Revise essas políticas antes de ampliar o acesso a novos buckets.

### Configuração do login central

Configure `CEO_HUB_ORIGIN` antes do build e da execução. Use segredos distintos em `CEO_HUB_MENTORIA_SECRET` e `CEO_HUB_CENTRAL_SECRET` (32 caracteres ou mais), junto das chaves existentes do Supabase local. Registre as entradas `/api/hub/start?app=mentoria` e `/api/hub/start?app=central`, com callbacks `/api/hub/callback/mentoria` e `/api/hub/callback/central`, respectivamente. O Hub associa o UUID existente a cada concessão. Mentoria verifica o papel local. A Central verifica seu papel próprio (`requester`, `support` ou `approver`). O atendimento público usa `/central-suporte/publico?novo=1`.

O servidor valida PKCE, introspecta a sessão e mantém o token Supabase nativo em cookie cifrado HttpOnly. As consultas do navegador e as APIs recebem somente a autorização da aplicação correspondente. Reabra o aplicativo no Hub após a expiração do token local. O cadastro dos sistemas, a configuração dos provedores do Supabase e o encerramento de sessões legadas fazem parte do corte operacional.

Na verificação local com Hub e Supabase simulados, a Mentoria e a Central abriram as páginas previstas por perfil. A aplicação recusou estado de callback incorreto, prova ausente, papel divergente, autorização de outro aplicativo e sessão revogada. O teste de Central também confirmou que a concessão exclusiva de tickets não abriu o endpoint de dados da Mentoria.

Em PostgreSQL local com perfis fictícios foram verificados o vínculo entre usuário e protocolo, a recusa de criação antes da aprovação, o bloqueio de unidade divergente, a confirmação da identidade, a recusa de reuso e o registro único de execução. O acesso anônimo ao cadastro e à consulta de perfis foi recusado.

Na ativação coordenada do projeto, aplique a migração `hub_native_session_gate` com a nova versão do aplicativo já preparada. Ela exige o ID de uma sessão Supabase registrada pelo servidor do Hub, verifica o UUID local e limita a autorização ao menor prazo entre as sessões nativa e central. A proteção cobre PostgREST, operações autenticadas em Storage e tabelas da publicação Realtime existente. Inclua a política restritiva ao publicar novas tabelas Realtime. Verifique antes da virada os outros clientes do projeto e o hook preexistente do PostgREST. A Mentoria exige a unidade `mentoria`. Na Central, `support` e `approver` abrangem Sorocaba, Salto, Mentoria e Outra unidade, que devem ser concedidas explicitamente. `requester` visualiza os próprios pedidos.

Aplique também `provision_hub_profiles` para criar novos perfis no primeiro acesso. A sessão identifica o usuário pelo UUID reservado pelo Hub. O servidor valida a identificação protegida da conta nativa antes de retomar operações interrompidas. Um perfil exclusivo da Central fica fora das listas de mentorados. Conta antiga ou divergente exige vínculo explícito. Testes locais cobriram repetição, colisão de identidade e tentativa de criar operador privilegiado.
