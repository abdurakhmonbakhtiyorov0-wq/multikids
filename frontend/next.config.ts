import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // E2E sinovlari alohida papkaga yig‘adi (ishlab chiqish serveri bilan to‘qnashmasligi uchun)
  distDir: process.env.NEXT_DIST_DIR || ".next",
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  // `next dev` boshqa host nomlaridan (tunnel, lokal tarmoq IP si) kelgan so‘rovlarni bloklaydi — sayt "jonlanmaydi".
  // Mashhur tunnel xizmatlari va lokal tarmoq ruxsat etiladi; boshqasi kerak bo‘lsa: DEV_ALLOWED_ORIGINS=host1,host2
  allowedDevOrigins: [
    "127.0.0.1",
    "192.168.*.*",
    "10.*.*.*",
    "**.trycloudflare.com",
    "**.ngrok-free.app",
    "**.ngrok-free.dev",
    "**.ngrok.io",
    "**.ngrok.app",
    "**.ngrok.dev",
    "**.loca.lt",
    "**.lhr.life",
    "**.devtunnels.ms",
    "**.serveo.net",
    "**.ts.net",
    ...(process.env.DEV_ALLOWED_ORIGINS?.split(",").map((s) => s.trim()).filter(Boolean) ?? []),
  ],
  // Faqat ishlab chiqishda: brauzer /api/* ni shu saytga yuboradi, sayt esa uni lokal backend'ga uzatadi.
  // Shuning uchun tunnel (ngrok, Cloudflare...) orqali ochilganda ham bitta tunnel yetadi va CORS kerak emas.
  async rewrites() {
    if (process.env.NODE_ENV !== "development") return [];
    const target = (process.env.API_PROXY_TARGET || "http://localhost:4000").replace(/\/$/, "");
    return [{ source: "/api/:path*", destination: `${target}/api/:path*` }];
  },
  async headers() {
    return [
      {
        // Service worker har doim yangilanib turishi kerak (keshlanmaydi).
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        // 3D modellar katta (2–6 MB) va kamdan-kam o‘zgaradi: brauzer bir hafta saqlaydi, har kirishda qayta tekshirmaydi.
        source: "/models/:file*",
        headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" }],
      },
      {
        // Shaxmat dvigateli va doska rasmlari (fayl nomida versiyasi bor, o‘zgarmaydi)
        source: "/:dir(engine|chess)/:file*",
        headers: [{ key: "Cache-Control", value: "public, max-age=2592000, stale-while-revalidate=2592000" }],
      },
      {
        // Asosiy xavfsizlik sarlavhalari: sayt boshqa saytga ramka ichida qo‘yilmaydi, MIME aldovi va ortiqcha ruxsatlar yo‘q.
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
