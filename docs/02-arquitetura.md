# Arquitetura técnica

O Hub hospeda os painéis da Mentoria em um quadro isolado no domínio da Mentoria. O quadro inicia o PKCE e envia o desafio ao Hub. O Hub mantém a navegação da plataforma e autoriza a entrada usando sua própria sessão.

## Tecnologias
- Next.js 16 App Router, React 19, TypeScript.
- Supabase: autenticação, PostgreSQL, políticas RLS e armazenamento.
- Rotas de API Next.js para serviços internos e operações protegidas.
- Componentes React em `components/`; utilitários e autenticação em `utils/`.
- Integração de vídeo por componente `CloudflareVideoEmbed` e endpoint de URL de upload (não equivale a disponibilidade irrestrita da API).

## Estrutura
```text
app/
  mentor/         # painel e gestão da mentoria
  mentorado/      # área de estudo e progresso
  suporte/        # administração interna
  central-suporte/ # abertura, triagem, acessos e decisões de tickets
  api/            # backend de módulos, usuários, tickets, biblioteca etc.
  login/          # autenticação
  esqueci-senha/  # recuperação
  redefinir-senha/
components/       # layout, controles, vídeo, biblioteca, fichas
utils/            # autenticação, estado, queries, validações
supabase/migrations/ # versão do banco e das políticas
docs/             # contratos e guias
```

## Princípios
- Verificar autorização no servidor e no banco; ocultar botão não substitui RLS.
- Migração de banco deve entrar no mesmo commit da alteração de contrato de dados.
- Separar conteúdo de aprendizagem, dados financeiros e tickets por permissões.
- A estrutura das rotas é estável no código; publicação e habilitação de conteúdo dependem de dados da instância.

## Carga inicial do painel do mentorado

Depois de confirmar o perfil, o painel busca agenda, módulos, liberações, aulas, progresso, simulados, tentativas e cobranças em paralelo. Os filtros por mentorado, regras de liberação e políticas de acesso se aplicam a cada leitura. A exibição das tentativas depende da configuração de cada simulado.

## Central de Suporte do CEO Club Hub

A página `/central-suporte`, hospedada na aplicação da Mentoria, reúne solicitações do CEO Club Hub, da Mentoria e dos sistemas da clínica. Cada sistema de origem aponta para a Central e pode informar o sistema, a unidade e a categoria na URL. A Central valida os valores aceitos no servidor.

A página consulta a API da própria aplicação para obter tickets, histórico, conversas e notificações. O banco registra as transições e as notificações na mesma operação. O processamento do WhatsApp lê a fila persistente de avisos de novos chamados para o suporte. Os comprovantes são imagens em armazenamento privado ou relatos escritos vinculados ao ticket.
