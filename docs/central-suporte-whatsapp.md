# WhatsApp da Central de Suporte

Cada novo ticket gera um aviso para o número do suporte. A aplicação tenta o envio após receber o pedido. Um agendamento retoma avisos pendentes sem depender de uma aba aberta. Encaminhamentos e decisões ficam no histórico e nas notificações da Central.

## Modelo de novo chamado

| Modelo sugerido | Corpo sugerido | Botão |
| --- | --- | --- |
| `central_suporte_novo_ticket` | Um novo chamado foi registrado na Central de Suporte do CEO Club Hub. Abra a Central para conferir o chamado. | Abrir chamado |

No WhatsApp Manager, configure o modelo em português do Brasil (`pt_BR`), como utilidade, com corpo fixo e um botão de URL dinâmica na primeira posição. Para novos modelos use `https://cc-one-hub.vercel.app/suporte/?ticket={{1}}`. O modelo já aprovado pode usar `https://www.ceoclubmentoria.app.br/central-suporte?ticket={{1}}`, cujo endereço leva ao chamado no Hub. Use um UUID fictício como exemplo. A única variável é o identificador do chamado usado pelo botão. O destinatário entra com seu próprio login e a Central verifica a permissão pelo perfil autenticado.

Confirme a aprovação do modelo e o consentimento de quem recebe os avisos do suporte. O remetente usa um número cadastrado na WhatsApp Business Platform. [Modelos de utilidade da Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/utility-templates/utility-templates)

## Configuração no servidor

| Variável | Valor esperado |
| --- | --- |
| `CENTRAL_SUPPORT_WHATSAPP_ENABLED` | `1` após configurar e validar o remetente, o número do suporte e o modelo. Sem o valor, os avisos ficam na fila. |
| `CENTRAL_SUPPORT_WHATSAPP_TOKEN` | Token Meta com permissão de envio para o remetente. |
| `CENTRAL_SUPPORT_WHATSAPP_PHONE_ID` | Identificador do remetente fornecido pela Meta. |
| `CENTRAL_SUPPORT_WHATSAPP_GRAPH_VERSION` | Versão ativa da Graph API. O padrão do código é `v25.0`. |
| `CENTRAL_SUPPORT_WHATSAPP_SUPPORT_TO` | WhatsApp do suporte no formato internacional, só dígitos. |
| `CENTRAL_SUPPORT_WHATSAPP_NEW_TEMPLATE` | Nome aprovado do modelo de novo ticket. |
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

Em **CEO Club Hub → Suporte → Integrações → Central de Suporte**, use **Atualizar status** para conferir a configuração e os avisos na fila. Quando o remetente está configurado e há avisos pendentes, **Processar avisos pendentes** aciona a mesma rotina do agendamento para até 12 avisos elegíveis. A rotina respeita o horário da próxima tentativa e registra os resultados no histórico do chamado.

1. Em um ambiente de teste, use o remetente e o número de homologação aceitos pela Meta.
2. Abra um ticket e confira o aviso no WhatsApp do suporte, o link e o login. Se a homologação usar outro domínio, crie o modelo de teste com esse domínio.
3. Encaminhe o ticket e registre uma decisão. Confira a sinalização na Central e confirme que a fila do WhatsApp contém somente o aviso inicial.
4. Simule uma resposta temporária do provedor para verificar a retomada do aviso e um erro definitivo para verificar o histórico.
5. Antes de habilitar envio real, revise os avisos pendentes e confirme o remetente, o número do suporte e o modelo no ambiente.

O histórico diferencia aviso aceito pela Meta de falha definitiva. A aceitação indica que a plataforma devolveu um identificador de mensagem. A confirmação de entrega e leitura no dispositivo exige um webhook de status. Se a conexão se perder depois de a Meta aceitar o envio, uma nova tentativa pode repetir o aviso.
