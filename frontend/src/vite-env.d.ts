/// <reference types="vite/client" />

declare module "vanta/dist/vanta.fog.min" {
  const FOG: (options: Record<string, unknown>) => { destroy: () => void };
  export default FOG;
}

declare module "leaflet.heat";
