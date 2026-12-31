import {
  getMaintenanceMessage,
  isMaintenanceModeEnabled,
} from "@/lib/maintenance-mode";
import { packagesIntroVideoUrl } from "@/lib/packages-campaigns";

export const dynamic = "force-dynamic";

function escapeHtml(value: string) {
  return value.replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ]!,
  );
}

/**
 * Bakım ekranı. Site kabuğundan (menü, alt bilgi) ve veritabanından bağımsız,
 * tek başına çalışan bir sayfadır; veritabanı kapalıyken de açılır.
 */
function renderPage() {
  return `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#000000">
<title>Yenileniyoruz | Bekography</title>
<link rel="icon" href="/favicon.ico">
<link rel="preload" href="/packages-intro-poster.jpg" as="image">
<style>
@font-face{font-family:Gilroy;src:url(/fonts/Gilroy-Medium.ttf);font-display:swap}
@font-face{font-family:Operetta;src:url(/fonts/operetta-18-bold.ttf);font-display:swap}
@font-face{font-family:Andes;src:url(/fonts/andes.ttf);font-display:swap}
*{box-sizing:border-box;margin:0}
body{background:#000;color:#fff;font-family:Gilroy,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
.bg{position:fixed;inset:0;overflow:hidden}
.bg img,.bg video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.bg video{opacity:0;transition:opacity .9s}
.bg video.on{opacity:1}
.bg::after{content:"";position:absolute;inset:0;background:radial-gradient(ellipse at center,rgba(0,0,0,.15),rgba(0,0,0,.4) 80%),linear-gradient(180deg,rgba(0,0,0,.45),rgba(0,0,0,.1) 35%,rgba(0,0,0,.75))}
main{position:relative;min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;align-items:center;justify-content:space-between;gap:48px;text-align:center;padding:max(40px,env(safe-area-inset-top)) 24px max(32px,env(safe-area-inset-bottom))}
.brand{display:inline-flex;align-items:center;gap:10px}
.brand img{height:46px;width:auto}
.brand b{display:block;font:400 34px/1 Andes,Gilroy,sans-serif;letter-spacing:.025em}
.brand small{display:block;margin-top:5px;font-size:9px;line-height:1;letter-spacing:.34em;color:rgba(255,255,255,.55)}
.copy{max-width:640px;text-shadow:0 2px 24px rgba(0,0,0,.6)}
h1{font:italic 400 clamp(44px,11vw,84px)/1.05 Operetta,Georgia,serif}
.copy p{margin-top:22px;font-size:clamp(17px,4.4vw,21px);line-height:1.55;color:rgba(255,255,255,.88)}
.contact{width:100%;max-width:520px}
.contact p{font-size:14px;color:rgba(255,255,255,.7)}
.links{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:16px}
.links a{display:flex;align-items:center;justify-content:center;min-height:50px;border-radius:16px;border:1px solid rgba(255,255,255,.3);background:rgba(0,0,0,.35);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);color:#fff;font-size:15px;text-decoration:none;transition:background .2s}
.links a:hover{background:rgba(255,255,255,.14)}
.links a:focus-visible{outline:2px solid #93f8b6;outline-offset:3px}
.links a.main{background:#93f8b6;border-color:#93f8b6;color:#000}
.links a.main:hover{background:#b8ffd0}
@media (prefers-reduced-motion:no-preference){
.brand,.copy,.contact{animation:rise .9s cubic-bezier(.22,1,.36,1) both}
.copy{animation-delay:.15s}.contact{animation-delay:.3s}
@keyframes rise{from{transform:translateY(14px)}}
}
@media (prefers-reduced-motion:reduce){.bg video{display:none}}
</style>
</head>
<body>
<div class="bg" aria-hidden="true">
<img src="/packages-intro-poster.jpg" alt="">
<video src="${escapeHtml(packagesIntroVideoUrl())}" autoplay muted loop playsinline preload="auto" ontimeupdate="this.classList.add('on')"></video>
</div>
<main>
<div class="brand"><img src="/logo/logo-white.svg" alt=""><span><b>bekography</b><small>FOTOĞRAF &amp; FİLM</small></span></div>
<div class="copy">
<h1>Yenileniyoruz</h1>
<p>${escapeHtml(getMaintenanceMessage())}<br>Çok yakında tekrar buradayız.</p>
</div>
<div class="contact">
<p>Rezervasyon ve sorularınız için bize ulaşabilirsiniz.</p>
<div class="links">
<a class="main" href="https://wa.me/905469370464">WhatsApp</a>
<a href="tel:+905469370464">Ara</a>
<a href="https://www.instagram.com/bekography/">Instagram</a>
</div>
</div>
</main>
</body>
</html>`;
}

export function GET() {
  const active = isMaintenanceModeEnabled();
  return new Response(renderPage(), {
    // 503: arama motorları siteyi kapanmış değil, geçici bakımda sayar.
    status: active ? 503 : 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      ...(active ? { "Retry-After": "3600" } : {}),
    },
  });
}
