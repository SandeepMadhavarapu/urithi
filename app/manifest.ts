import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Urithi — claim a loved one's M-PESA money",
    short_name: "Urithi",
    description:
      "Free, independent guide for Kenyan families claiming a deceased relative's M-PESA money. English and Kiswahili.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#0e0c0a",
    theme_color: "#0e0c0a",
    lang: "en",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
