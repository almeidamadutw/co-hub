# WhatsApp da Central de Suporte

O processo recebe os avisos gravados junto com cada ticket no Supabase. A aplicação tenta o envio após responder à operação. Um agendamento chama a mesma fila para retomar avisos pendentes sem depender de uma aba aberta. A Central e as notificações dentro dela funcionam com o WhatsApp desativado.

## Eventos e modelos

| Evento | WhatsApp | Modelo sugerido | Corpo sugerido | Botão |
| --- | --- | --- | --- | --- |
| Ticket aberto | Suporte | `central_suporte_novo_ticket` | Um novo chamado foi registrado na Central de Suporte do CEO Club One. Abra a central para conferir o chamado. | Abrir chamado |
| Ticket encaminhado à Dra. Luciana | Dra. Luciana | `central_suporte_revisao_ticket` | Há uma solicitação aguardando sua decisão na Central de Suporte do CEO Club One. Entre com a sua conta para aprovar ou negar. | Revisar chamado |
| Decisão da Dra. Luciana registrada | Suporte | `central_suporte_decisao_ticket` | A decisão sobre um chamado foi registrada na Central de Suporte do CEO Club One. Abra a central para conferir o resultado. | Ver decisão |

No WhatsApp Manager, configure os modelos em português do Brasil (`pt_BR`), como utilidade, com corpo fixo e um botão de URL dinâmica na primeira posição. A URL deve ser `https://www.ceoclubmentoria.app.br/central-suporte?ticket={{1}}`. Use um UUID fictício como exemplo. A única variável é o identificador do chamado usado pelo botão. O destinatário entra com seu próprio login e a Central verifica a permissão pelo perfil autenticado.

Confirme a aprovação dos modelos e o consentimento dos dois destinatários para receber esses avisos. O remetente usa um número cadastrado na WhatsApp Business Platform. Os modelos da régua de cobrança têm propósito próprio e a integração da Central usa suas próprias variáveis. [Modelos de utilidade da Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/utility-templates/utility-templates)

## Configuração no servidor

| Variável | Valor esperado |
| --- | --- |
| `CENTRAL_SUPPORT_WHATSAPP_ENABLED` | `1` após configurar e validar o remetente, os destinatários e os modelos. Sem o valor, os avisos ficam na fila. |
| `CENTRAL_SUPPORT_WHATSAPP_TOKEN` | Token Meta com permissão de envio para o remetente. |
| `CENTRAL_SUPPORT_WHATSAPP_PHONE_ID` | Identificador do remetente fornecido pela Meta. |
| `CENTRAL_SUPPORT_WHATSAPP_GRAPH_VERSION` | Versão ativa da Graph API. O padrão do código é `v25.0`. |
| `CENTRAL_SUPPORT_WHATSAPP_SUPPORT_TO` | WhatsApp do suporte no formato internacional, só dígitos. |
| `CENTRAL_SUPPORT_WHATSAPP_APPROVER_TO` | WhatsApp da Dra. Luciana no formato internacional, só dígitos. |
| `CENTRAL_SUPPORT_WHATSAPP_NEW_TEMPLATE` | Nome aprovado do modelo de novo ticket. |
| `CENTRAL_SUPPORT_WHATSAPP_APPROVAL_TEMPLATE` | Nome aprovado do modelo de solicitação de decisão. |
| `CENTRAL_SUPPORT_WHATSAPP_DECISION_TEMPLATE` | Nome aprovado do modelo de decisão registrada. |
| `CRON_SECRET` | Segredo aleatório dedicado à execução do processamento. |

Guarde os valores no ambiente do servidor. O ponto de execução `/api/central-suporte/whatsapp` aceita GET ou POST com o cabeçalho `Authorization: Bearer <CRON_SECRET>`. As mensagens enviadas à Meta contêm o telefone do destinatário, o nome do modelo e o UUID usado pelo link. Dados do solicitante, descrição, senhas, códigos e comprovantes ficam fora dos avisos.

## Retomada automática da fila

Escolha um agendamento que chame o ponto de execução a cada minuto. O Vercel oferece essa frequência no Pro e Enterprise. No Supabase, habilite Cron e `pg_net`, guarde o mesmo `CRON_SECRET` no Vault com o nome `central_support_cron_secret` e registre, no projeto do CEO Club, o agendamento abaixo. O segredo enviado serve somente para esta rota. [Vercel Cron](https://vercel.com/docs/cron-jobs/usage-and-pricing) · [Supabase Cron e Vault](https://supabase.com/docs/guides/functions/schedule-functions)

```sql
select cron.schedule(
  'central-suporte-whatsapp',
  '* * * * *',
  $job$
    select net.http_post(
      url := 'https://www.ceoclubmentoria.app.br/api/central-suporte/whatsapp',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || decrypted_secret
      ),
      timeout_milliseconds := 25000
    )
    from vault.decrypted_secrets
    where name = 'central_support_cron_secret';
  $job$
);
```

## Verificação e acompanhamento

1. Em um ambiente de teste, use o remetente e os números de homologação aceitos pela Meta.
2. Abra um ticket, encaminhe para a conta aprovadora e registre uma decisão. Confira os três avisos, o destino, o link e a exigência de login. Se a homologação usar outro domínio, crie os modelos de teste com esse domínio.
3. Confira que a conta de solicitante permanece restrita quando abre o link. Verifique também uma aprovação e uma negativa.
4. Simule uma resposta temporária do provedor para verificar a retomada do aviso e um erro definitivo para verificar o histórico.
5. Antes de habilitar envio real, revise os avisos pendentes e confirme os números e modelos no ambiente.

O histórico diferencia aviso aceito pela Meta de falha definitiva. A aceitação indica que a plataforma devolveu um identificador de mensagem. A confirmação de entrega e leitura no dispositivo exige um webhook de status. Se a conexão se perder depois de a Meta aceitar o envio, uma nova tentativa pode repetir o aviso. A decisão continua vinculada ao mesmo ticket.
