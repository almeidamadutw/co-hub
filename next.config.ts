import type { NextConfig } from "next";
import { centralHubOrigin } from "./utils/centralHubUrl";

const nextConfig: NextConfig = {
  async headers() {
    return ["/api/hub/:path*", "/entrada-hub", "/mentor/:path*", "/mentorado/:path*"].map(source => ({
      source,
      headers: [{ key: "Content-Security-Policy", value: `frame-ancestors ${centralHubOrigin}` }],
    }));
  },
  async redirects() {
    return [
      { source: "/mentorado/suporte/:path*", destination: "/central-suporte/:path*", permanent: false },
      { source: "/dashboard", destination: "/mentor/dashboard", permanent: false },
      { source: "/agenda", destination: "/mentor/agenda", permanent: false },
      { source: "/mentorados", destination: "/mentor/mentorados", permanent: false },
      { source: "/mentorados/:path*", destination: "/mentor/mentorados/:path*", permanent: false },
      { source: "/modulos", destination: "/mentor/modulos", permanent: false },
      { source: "/modulos/:path*", destination: "/mentor/modulos/:path*", permanent: false },
      { source: "/simulados", destination: "/mentor/simulados", permanent: false },
      { source: "/financeiro", destination: "/mentor/financeiro", permanent: false },
      { source: "/relatorios", destination: "/mentor/relatorios", permanent: false },
      { source: "/usuarios", destination: "/suporte/usuarios", permanent: false },
      { source: "/conta", destination: "/mentor/conta", permanent: false },
    ];
  },
};

export default nextConfig;
