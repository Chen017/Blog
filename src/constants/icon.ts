import type { Favicon } from "@/types/config.ts";


export const defaultFavicons: Favicon[] = [
    {
        src: "/favicon/favicon.ico",
        sizes: "16x16 32x32 48x48",
    },
    {
        src: "/favicon/favicon.svg",
        type: "image/svg+xml",
    },
    {
        src: "/favicon/apple-touch-icon.png",
        rel: "apple-touch-icon",
        sizes: "180x180",
    },
];
