import { permanentRedirect } from "next/navigation";

export default function SuporteMentoradosRedirectPage() {
  permanentRedirect("/central-suporte?aba=gerenciar-acessos&sistema=mentoria&perfil=mentorado");
}
