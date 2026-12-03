import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers() {
    const value = process.env.CEO_HUB_ORIGIN;
    if (!value) return [];
    const origin = new URL(value).origin;
    return [{source:"/:path*", headers:[
      {key:"Content-Security-Policy",value:"frame-ancestors 'self' " + origin},
      {key:"Referrer-Policy",value:"strict-origin-when-cross-origin"},
    ]}];
  },
  env: { NEXT_PUBLIC_CEO_HUB_MODE: String(Boolean(process.env.CEO_HUB_ORIGIN)) },
  async redirects() {
    return [
      { source: "/mentorado/suporte", destination: "/central-suporte", permanent: false },
      { source: "/suporte/tickets", destination: "/central-suporte", permanent: false },
      { source: "/suporte/usuarios", destination: "/central-suporte?aba=gerenciar-acessos&sistema=mentoria", permanent: false },
      { source: "/suporte/reset-senha", destination: "/central-suporte/emitir-codigo", permanent: false },
      { source: "/dashboard", destination: "/mentor/dashboard", permanent: false },
      { source: "/agenda", destination: "/mentor/agenda", permanent: false },
      { source: "/mentorados", destination: "/mentor/mentorados", permanent: false },
      { source: "/mentorados/:path*", destination: "/mentor/mentorados/:path*", permanent: false },
      { source: "/modulos", destination: "/mentor/modulos", permanent: false },
      { source: "/modulos/:path*", destination: "/mentor/modulos/:path*", permanent: false },
      { source: "/simulados", destination: "/mentor/simulados", permanent: false },
      { source: "/financeiro", destination: "/mentor/financeiro", permanent: false },
      { source: "/relatorios", destination: "/mentor/relatorios", permanent: false },
      { source: "/usuarios", destination: "/central-suporte?aba=gerenciar-acessos&sistema=mentoria", permanent: false },
      { source: "/conta", destination: "/mentor/conta", permanent: false },
    ];
  },
};

export default nextConfig;
