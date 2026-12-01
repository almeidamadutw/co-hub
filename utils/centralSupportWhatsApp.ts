import "server-only";
import { after } from "next/server";
import { criarClienteAdmin } from "@/utils/apiAuth";

type TipoAviso = "new_ticket" | "approval_requested" | "approval_decided";
type Destinatario = "suporte" | "dra";

type AvisoPendente = {
  id: string;
  ticket_id: string;
  kind: TipoAviso;
  recipient: Destinatario;
  attempt_count: number;
  lease_token: string;
};

type Configuracao = {
  endpoint: string;
  token: string;
  telefones: Record<Destinatario, string>;
  modelos: Record<TipoAviso, string>;
};

type RespostaMeta = {
  messages?: Array<{ id?: string }>;
  error?: { code?: number; is_transient?: boolean };
};

type ResultadoEnvio =
  | { aceito: true; id: string }
  | { aceito: false; erro: string; repetirEm: number | null };

const codigosTemporarios = new Set([
  1, 2, 4, 17, 32, 613, 130429, 131000, 131016, 131056,
]);

function whatsappAtivo() {
  return process.env.CENTRAL_SUPPORT_WHATSAPP_ENABLED === "1";
}

function obterConfiguracao(): Configuracao {
  const token = process.env.CENTRAL_SUPPORT_WHATSAPP_TOKEN?.trim();
  const idRemetente = process.env.CENTRAL_SUPPORT_WHATSAPP_PHONE_ID?.trim();
  const versao = process.env.CENTRAL_SUPPORT_WHATSAPP_GRAPH_VERSION?.trim() || "v25.0";
  const telefoneSuporte = process.env.CENTRAL_SUPPORT_WHATSAPP_SUPPORT_TO?.trim();
  const telefoneDra = process.env.CENTRAL_SUPPORT_WHATSAPP_APPROVER_TO?.trim();
  const modeloNovo = process.env.CENTRAL_SUPPORT_WHATSAPP_NEW_TEMPLATE?.trim();
  const modeloAprovacao = process.env.CENTRAL_SUPPORT_WHATSAPP_APPROVAL_TEMPLATE?.trim();
  const modeloDecisao = process.env.CENTRAL_SUPPORT_WHATSAPP_DECISION_TEMPLATE?.trim();
  const telefoneValido = /^[1-9]\d{7,14}$/;
  const modeloValido = /^[a-z0-9_]{1,512}$/;

  if (
    !token ||
    !idRemetente || !/^\d+$/.test(idRemetente) ||
    !/^v\d+\.\d+$/.test(versao) ||
    !telefoneSuporte || !telefoneValido.test(telefoneSuporte) ||
    !telefoneDra || !telefoneValido.test(telefoneDra) ||
    !modeloNovo || !modeloValido.test(modeloNovo) ||
    !modeloAprovacao || !modeloValido.test(modeloAprovacao) ||
    !modeloDecisao || !modeloValido.test(modeloDecisao)
  ) {
    throw new Error("Configuração do WhatsApp da Central de Suporte incompleta.");
  }

  return {
    endpoint: `https://graph.facebook.com/${versao}/${idRemetente}/messages`,
    token,
    telefones: { suporte: telefoneSuporte, dra: telefoneDra },
    modelos: {
      new_ticket: modeloNovo,
      approval_requested: modeloAprovacao,
      approval_decided: modeloDecisao,
    },
  };
}

function atrasoNovaTentativa(tentativa: number, retryAfter?: string | null) {
  const atrasoPadrao = Math.min(1_800, 60 * 2 ** (tentativa - 1));
  if (!retryAfter) return atrasoPadrao;

  const segundos = /^\d+$/.test(retryAfter)
    ? Number(retryAfter)
    : Math.ceil((Date.parse(retryAfter) - Date.now()) / 1_000);

  return Number.isFinite(segundos)
    ? Math.min(3_600, Math.max(atrasoPadrao, segundos))
    : atrasoPadrao;
}

async function enviarAviso(
  config: Configuracao,
  aviso: AvisoPendente,
): Promise<ResultadoEnvio> {
  let resposta: Response;
  try {
    resposta = await fetch(config.endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: config.telefones[aviso.recipient],
        type: "template",
        template: {
          name: config.modelos[aviso.kind],
          language: { code: "pt_BR" },
          components: [{
            type: "button",
            sub_type: "url",
            index: "0",
            parameters: [{ type: "text", text: aviso.ticket_id }],
          }],
        },
      }),
      redirect: "error",
      signal: AbortSignal.timeout(6_000),
    });
  } catch {
    return {
      aceito: false,
      erro: "WhatsApp sem resposta confirmada.",
      repetirEm: atrasoNovaTentativa(aviso.attempt_count),
    };
  }

  const corpo = await resposta.json().catch(() => null) as RespostaMeta | null;
  const idProvedor = corpo?.messages?.[0]?.id;
  if (resposta.ok && typeof idProvedor === "string" && idProvedor.startsWith("wamid.")) {
    return { aceito: true, id: idProvedor };
  }

  const codigo = corpo?.error?.code;
  const temporario =
    resposta.ok ||
    resposta.status === 408 ||
    resposta.status === 429 ||
    resposta.status >= 500 ||
    corpo?.error?.is_transient === true ||
    (typeof codigo === "number" && codigosTemporarios.has(codigo));

  return {
    aceito: false,
    erro: typeof codigo === "number"
      ? `WhatsApp API código ${codigo}.`
      : `WhatsApp API HTTP ${resposta.status} sem confirmação.`,
    repetirEm: temporario
      ? atrasoNovaTentativa(aviso.attempt_count, resposta.headers.get("retry-after"))
      : null,
  };
}

export async function processarWhatsAppSuporte(limite = 4) {
  if (!whatsappAtivo()) return { ativo: false, processados: 0 };

  const config = obterConfiguracao();
  const admin = criarClienteAdmin();
  const { data, error } = await admin.rpc("support_claim_whatsapp_jobs", {
    p_limit: limite,
  });
  if (error) throw new Error("Falha ao buscar avisos do WhatsApp.");

  const registros = await Promise.allSettled(
    ((data ?? []) as AvisoPendente[]).map(async (aviso) => {
      const resultado = await enviarAviso(config, aviso);
      const { data: confirmado, error: erroConfirmacao } = await admin.rpc(
        "support_finish_whatsapp_job",
        {
          p_id: aviso.id,
          p_lease_token: aviso.lease_token,
          p_provider_id: resultado.aceito ? resultado.id : null,
          p_error: resultado.aceito ? null : resultado.erro,
          p_retry_after_seconds: resultado.aceito ? null : resultado.repetirEm,
        },
      );

      if (erroConfirmacao) throw new Error("Falha ao registrar o resultado do WhatsApp.");
      return confirmado === true;
    }),
  );

  if (registros.some((registro) => registro.status === "rejected")) {
    throw new Error("Falha ao registrar um ou mais avisos do WhatsApp.");
  }

  return {
    ativo: true,
    processados: registros.filter(
      (registro) => registro.status === "fulfilled" && registro.value,
    ).length,
  };
}

export function agendarEnvioWhatsAppSuporte() {
  if (!whatsappAtivo()) return;

  after(async () => {
    try {
      await processarWhatsAppSuporte();
    } catch (erro) {
      console.error(erro instanceof Error ? erro.message : "Falha do WhatsApp da Central de Suporte.");
    }
  });
}
