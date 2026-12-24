import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Karumbu Ledger",
    short_name: "Karumbu",
    description: "Cane sugar sales and customer ledger.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f7f7f3",
    theme_color: "#285d42",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
