import { permanentRedirect } from "next/navigation";

export default function SuporteMentoresRedirectPage() {
  permanentRedirect("/central-suporte?aba=gerenciar-acessos&sistema=mentoria&perfil=mentor");
}
