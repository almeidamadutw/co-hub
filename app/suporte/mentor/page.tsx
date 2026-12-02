import { permanentRedirect } from "next/navigation";

export default function SuporteMentorRedirectPage() {
  permanentRedirect("/central-suporte?aba=gerenciar-acessos&sistema=mentoria&perfil=mentor");
}
