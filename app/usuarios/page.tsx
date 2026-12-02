import { redirect } from "next/navigation";

export default function Usuarios() {
  redirect("/central-suporte?aba=gerenciar-acessos&sistema=mentoria");
}
