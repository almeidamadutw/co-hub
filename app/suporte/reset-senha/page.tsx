"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import PageLoading from "@/components/PageLoading";
import SuporteSidebar from "@/components/SuporteSidebar";
import { obterCabecalhoAutorizacao } from "@/utils/apiAuthClient";
import { rotaInicialUsuario, sincronizarUsuarioComSessao, type User } from "@/utils/auth";
import { isTicketId, ticketReference } from "@/utils/centralSuporte";
import { loginVisivel } from "@/utils/loginCEO";

const endpoint = "/api/auth/recuperar-senha/suporte";

type Conta = {
  profile_id: string;
  nome: string | null;
  email: string;
};

export default function ResetSenhaSuportePage() {
  const router = useRouter();
  const [usuario, setUsuario] = useState<User | null>(null);
  const [ticketId, setTicketId] = useState("");
  const [acessos, setAcessos] = useState("/central-suporte?aba=acessos");
  const [conta, setConta] = useState<Conta | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [confirmada, setConfirmada] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState("");

  useEffect(() => {
    let ativo = true;
    async function carregar() {
      try {
        const user = await sincronizarUsuarioComSessao();
        if (!ativo) return;
        if (!user) {
          router.replace("/login");
          return;
        }
        if (user.role !== "suporte") {
          router.replace(rotaInicialUsuario(user));
          return;
        }
        setUsuario(user);

        const parametros = new URLSearchParams(window.location.search);
        const busca = parametros.get("busca");
        if (busca) setAcessos("/central-suporte?aba=acessos&usuario=" + encodeURIComponent(busca));
        const ticket = parametros.get("ticket");
        if (!ticket) return;
        if (!isTicketId(ticket)) {
          setErro("Chamado inválido.");
          return;
        }
        setTicketId(ticket);
        const cabecalho = await obterCabecalhoAutorizacao();
        const resposta = await fetch(endpoint + "?ticket=" + encodeURIComponent(ticket), {
          headers: cabecalho, cache: "no-store",
        });
        const dados = await resposta.json().catch(() => null);
        if (!resposta.ok || !dados?.ok || !dados.conta) {
          throw new Error(dados?.error || "Não foi possível localizar a conta autorizada.");
        }
        if (ativo) setConta(dados.conta);
      } catch (falha) {
        if (ativo) setErro(falha instanceof Error ? falha.message : "Não foi possível carregar a conta.");
      } finally {
        if (ativo) setCarregando(false);
      }
    }
    void carregar();
    return () => { ativo = false; };
  }, [router]);

  async function emitir(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!confirmada || !conta || !ticketId || enviando || codigo) return;
    setErro("");
    setEnviando(true);
    try {
      const cabecalho = await obterCabecalhoAutorizacao();
      const resposta = await fetch(endpoint, {
        method: "POST",
        cache: "no-store",
        headers: { ...cabecalho, "Content-Type": "application/json" },
        body: JSON.stringify({ ticketId, profileId: conta.profile_id, identidadeConfirmada: true }),
      });
      const dados = await resposta.json().catch(() => null);
      if (!resposta.ok || !dados?.ok || typeof dados.codigo !== "string" || !/^\d{6,10}$/.test(dados.codigo)) {
        throw new Error(dados?.error || "Não foi possível gerar o código.");
      }
      setCodigo(dados.codigo);
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : "Não foi possível gerar o código.");
    } finally {
      setEnviando(false);
    }
  }

  if (carregando || !usuario) return <PageLoading pagina="emissão de código" />;

  const retorno = ticketId ? "/central-suporte?ticket=" + encodeURIComponent(ticketId) : acessos;

  return (
    <main className="ceo-screen flex min-h-screen overflow-x-hidden bg-[#f3f5f8] text-[#08163F]" data-ceo-screen="suporte/reset-senha">
      <SuporteSidebar nome={usuario.nome} role={usuario.role} />
      <section className="min-w-0 flex-1">
        <header className="ceo-screen-topbar sticky top-0 z-20 flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-black/5 bg-white/85 px-4 py-2 backdrop-blur-xl sm:px-6">
          <h1 className="text-xl font-black">Emissão de código de acesso</h1>
          <Link href={retorno} className="rounded-xl border border-[#c2d1e5] bg-white px-4 py-2.5 text-sm font-bold">
            {ticketId ? "Voltar ao chamado" : "Abrir Acessos"}
          </Link>
        </header>
        <div className="mx-auto w-full max-w-3xl px-4 py-5 sm:px-6">
          <section className="ceo-screen-panel rounded-[22px] bg-white p-5 shadow-lg shadow-slate-200/70 sm:p-6">
            {ticketId && <p className="mb-2 text-sm font-bold text-slate-600">Chamado {ticketReference(ticketId)}</p>}
            {!conta && <p className="max-w-2xl text-sm font-medium leading-6 text-slate-700">
              Na aba <strong>Acessos</strong>, abra um chamado da Mentoria, registre a aprovação e inicie a execução. O próprio chamado abre esta tela com a conta autorizada.
            </p>}
            {conta && (
              <>
                <h2 className="text-lg font-black">{conta.nome || "Conta da Mentoria"}</h2>
                <p className="mt-1 break-all text-sm text-slate-700">{loginVisivel(conta.email)}</p>
                {codigo ? (
                  <div role="status" className="mt-5 rounded-2xl bg-emerald-50 p-4 text-sm leading-6 text-emerald-900">
                    <p className="font-bold">Código de uso único</p>
                    <p className="select-all font-mono text-xl font-bold tracking-wide">{codigo}</p>
                    <p className="mt-2">Entregue o código à pessoa pelo canal confirmado. No chamado, registre a entrega ou a ação realizada sem incluir o código.</p>
                  </div>
                ) : (
                  <form onSubmit={emitir} className="mt-5 grid gap-4">
                    <label className="flex items-start gap-3 text-sm leading-6 text-slate-700">
                      <input type="checkbox" className="mt-1.5 size-4 accent-[#08163F]" checked={confirmada}
                        onChange={(event) => setConfirmada(event.target.checked)} required disabled={enviando} />
                      Confirmei a identidade da pessoa por um canal de contato já conhecido.
                    </label>
                    <button type="submit" disabled={!confirmada || enviando} className="w-fit rounded-xl bg-[#08163F] px-4 py-2.5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-60">
                      {enviando ? "Gerando…" : "Gerar código"}
                    </button>
                  </form>
                )}
              </>
            )}
            {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">{erro}</p>}
          </section>
        </div>
      </section>
    </main>
  );
}
