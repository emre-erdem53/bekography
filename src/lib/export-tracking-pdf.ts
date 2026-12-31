import { getFontEmbedCSS, toCanvas } from "html-to-image";
import { jsPDF } from "jspdf";

/** A4, 96 dpi CSS pikseli. */
const PAGE_WIDTH = 794;
const PAGE_HEIGHT = 1123;
const MARGIN_X = 32;
const MARGIN_Y = 32;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;
const CONTENT_HEIGHT = PAGE_HEIGHT - MARGIN_Y * 2;
const PIXEL_RATIO = 2;

/** Yalnızca PDF düzeninde geçerli stiller. */
const PDF_CSS = `
  html, body { margin: 0; padding: 0; background: #000; min-height: 0; height: auto; overflow: hidden; }
  *, *::before, *::after { animation: none !important; transition: none !important; }
  [data-pdf-couple] { padding-top: 0 !important; }
  [data-pdf-hero] { aspect-ratio: auto !important; height: 300px !important; }
  [data-pdf-timeline] { min-width: 0 !important; }
  [data-pdf-timeline] > li { min-width: 0 !important; flex: 1 1 0 !important; }
  [data-pdf-timeline] span[title] { white-space: normal !important; text-align: center; border-radius: 10px; }
`;

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Failed to read image blob"));
    reader.readAsDataURL(blob);
  });
}

function unwrapNextImageUrl(url: string): string {
  try {
    const parsed = new URL(url, window.location.origin);
    if (parsed.pathname.includes("/_next/image")) {
      const raw = parsed.searchParams.get("url");
      if (raw) return decodeURIComponent(raw);
    }
  } catch {
    // ignore
  }
  return url;
}

function pickSrcFromSrcset(srcset: string): string | null {
  const candidates = srcset
    .split(",")
    .map((part) => {
      const [url, descriptor] = part.trim().split(/\s+/);
      const width = descriptor?.endsWith("w")
        ? Number.parseInt(descriptor, 10)
        : descriptor?.endsWith("x")
          ? Number.parseFloat(descriptor) * 1000
          : 0;
      return { url, width: Number.isFinite(width) ? width : 0 };
    })
    .filter((entry) => Boolean(entry.url));

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.width - a.width);
  return candidates[0]?.url ?? null;
}

function resolveImageFetchUrl(img: HTMLImageElement): string | null {
  const current = img.currentSrc || "";
  if (current && !current.startsWith("data:")) {
    return unwrapNextImageUrl(current);
  }

  const srcset = img.getAttribute("srcset");
  if (srcset) {
    const fromSrcset = pickSrcFromSrcset(srcset);
    if (fromSrcset && !fromSrcset.startsWith("data:")) {
      return unwrapNextImageUrl(fromSrcset);
    }
  }

  const src = img.getAttribute("src") || img.src || "";
  if (src && !src.startsWith("data:")) {
    return unwrapNextImageUrl(src);
  }

  // Tiny blur placeholder already in src — try data-pdf / original attributes.
  const dataSrc =
    img.getAttribute("data-pdf-src") ||
    img.getAttribute("data-src") ||
    img.getAttribute("data-original");
  if (dataSrc && !dataSrc.startsWith("data:")) {
    return unwrapNextImageUrl(dataSrc);
  }

  return null;
}

async function fetchImageBlob(url: string): Promise<Blob> {
  const absolute = new URL(url, window.location.origin).toString();

  try {
    const direct = await fetch(absolute, {
      mode: "cors",
      credentials: "omit",
      cache: "reload",
    });
    if (direct.ok) return direct.blob();
  } catch {
    // fall through to proxy
  }

  const proxyUrl = `/api/pdf-image?url=${encodeURIComponent(absolute)}`;
  const proxied = await fetch(proxyUrl, { credentials: "same-origin" });
  if (!proxied.ok) {
    throw new Error(`Image proxy failed (${proxied.status})`);
  }
  return proxied.blob();
}

async function videoFrameToDataUrl(
  video: HTMLVideoElement,
): Promise<string | null> {
  if (video.readyState < 2) {
    await new Promise<void>((resolve) => {
      const done = () => {
        video.removeEventListener("loadeddata", done);
        video.removeEventListener("error", done);
        resolve();
      };
      video.addEventListener("loadeddata", done);
      video.addEventListener("error", done);
    });
  }

  if (video.videoWidth <= 0 || video.videoHeight <= 0) return null;

  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(video, 0, 0);
  try {
    return canvas.toDataURL("image/jpeg", 0.92);
  } catch {
    return null;
  }
}

/** Görseli kutusuna "cover" olarak kırpar; PDF'i küçültür ve oranı korur. */
async function cropToCover(
  blob: Blob,
  width: number,
  height: number,
): Promise<string> {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * PIXEL_RATIO);
    canvas.height = Math.round(height * PIXEL_RATIO);
    const context = canvas.getContext("2d");
    if (!context) return blobToDataUrl(blob);
    const scale = Math.max(
      canvas.width / image.naturalWidth,
      canvas.height / image.naturalHeight,
    );
    const drawWidth = image.naturalWidth * scale;
    const drawHeight = image.naturalHeight * scale;
    context.drawImage(
      image,
      (canvas.width - drawWidth) / 2,
      (canvas.height - drawHeight) / 2,
      drawWidth,
      drawHeight,
    );
    return canvas.toDataURL("image/jpeg", 0.9);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function loadImage(img: HTMLImageElement, src: string) {
  img.removeAttribute("srcset");
  img.removeAttribute("sizes");
  img.removeAttribute("loading");
  img.removeAttribute("crossorigin");
  img.src = src;
  await img.decode().catch(() => undefined);
}

/** Kopyadaki görselleri, canlı sayfadaki karşılıklarından veri olarak gömer. */
async function embedMedia(live: HTMLElement, copy: HTMLElement) {
  const view = copy.ownerDocument.defaultView!;
  const liveImages = Array.from(live.querySelectorAll("img"));
  const copyImages = Array.from(copy.querySelectorAll("img"));
  const liveVideos = Array.from(live.querySelectorAll("video"));
  const copyVideos = Array.from(copy.querySelectorAll("video"));

  await Promise.all([
    ...copyImages.map(async (img, index) => {
      const url = resolveImageFetchUrl(liveImages[index]);
      if (!url) return;
      try {
        const blob = await fetchImageBlob(url);
        const box = img.getBoundingClientRect();
        const isCover = view.getComputedStyle(img).objectFit === "cover";
        const src =
          isCover && box.width > 0 && box.height > 0
            ? await cropToCover(blob, box.width, box.height)
            : await blobToDataUrl(blob);
        await loadImage(img, src);
      } catch {
        // Tek bir görsel alınamazsa PDF yine oluşturulur.
        img.style.visibility = "hidden";
      }
    }),
    ...copyVideos.map(async (video, index) => {
      const box = video.getBoundingClientRect();
      const frame = await videoFrameToDataUrl(liveVideos[index]).catch(
        () => null,
      );
      if (!frame) {
        video.remove();
        return;
      }
      const img = copy.ownerDocument.createElement("img");
      img.className = video.className;
      const blob = await (await fetch(frame)).blob();
      video.replaceWith(img);
      await loadImage(img, await cropToCover(blob, box.width, box.height));
    }),
  ]);
}

/**
 * İçeriği, cihazın ekranından bağımsız olarak A4 genişliğinde dizmek için
 * gizli bir çerçeve açar. Ekran genişliğine bağlı stiller (sm:, md:) da
 * telefonda bile A4'e göre çalışır.
 */
async function createPdfFrame(live: HTMLElement) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.style.cssText = `position:fixed;left:-10000px;top:0;width:${PAGE_WIDTH}px;height:${PAGE_HEIGHT}px;border:0;`;
  document.body.appendChild(frame);

  const doc = frame.contentDocument;
  if (!doc) {
    frame.remove();
    throw new Error("PDF frame unavailable");
  }

  doc.open();
  doc.write("<!doctype html><html><head></head><body></body></html>");
  doc.close();
  doc.documentElement.lang = document.documentElement.lang;
  doc.documentElement.className = document.documentElement.className;

  const pendingStyles: Promise<void>[] = [];
  document
    .querySelectorAll<HTMLElement>('link[rel="stylesheet"], style')
    .forEach((node) => {
      const clone = doc.importNode(node, true) as HTMLElement;
      if (node.tagName === "LINK") {
        pendingStyles.push(
          new Promise((resolve) => {
            clone.addEventListener("load", () => resolve());
            clone.addEventListener("error", () => resolve());
          }),
        );
      }
      doc.head.appendChild(clone);
    });
  const pdfStyle = doc.createElement("style");
  pdfStyle.textContent = PDF_CSS;
  doc.head.appendChild(pdfStyle);

  const bodyStyle = window.getComputedStyle(document.body);
  const page = doc.createElement("div");
  // Safari'de "SİPARİŞ" gibi büyük harflerin noktası için dil öğede olmalı.
  page.lang = document.documentElement.lang || "tr";
  page.style.cssText = `position:relative;width:${PAGE_WIDTH}px;height:${PAGE_HEIGHT}px;overflow:hidden;background:#000;color:#fff;font-family:${bodyStyle.fontFamily.replace(/"/g, "'")};`;
  const clip = doc.createElement("div");
  clip.style.cssText = `position:absolute;left:${MARGIN_X}px;top:${MARGIN_Y}px;width:${CONTENT_WIDTH}px;overflow:hidden;`;
  const content = doc.importNode(live, true) as HTMLElement;
  content.style.cssText = `width:${CONTENT_WIDTH}px;max-width:none;margin:0;padding:0;`;
  // Üst boşluğun dışarı taşıp ölçümü kaydırmasını engeller.
  const flow = doc.createElement("div");
  flow.style.cssText = "display:flow-root;";
  flow.appendChild(content);
  clip.appendChild(flow);
  page.appendChild(clip);
  doc.body.appendChild(page);

  await Promise.all(pendingStyles);
  await doc.fonts.ready;
  return { frame, page, clip, flow, content };
}

type Span = { top: number; bottom: number };

/** Sayfa sonları: kartlar, başlıklar ve metin satırları ortadan bölünmez. */
export function computePageBreaks(
  total: number,
  pageHeight: number,
  blocks: Span[],
  lines: Span[],
): Span[] {
  const pages: Span[] = [];
  const unbreakable = blocks.filter(
    (block) => block.bottom - block.top <= pageHeight,
  );
  const cuts = (y: number, spans: Span[]) =>
    spans.some((span) => span.top < y - 0.5 && span.bottom > y + 0.5);

  let start = 0;
  while (total - start > 1) {
    const limit = start + pageHeight;
    if (limit >= total) {
      pages.push({ top: start, bottom: total });
      break;
    }

    const candidates = [...blocks, ...lines]
      .flatMap((span) => [span.top, span.bottom])
      .filter((y) => y > start + 1 && y <= limit)
      .sort((a, b) => b - a);
    const end =
      candidates.find((y) => !cuts(y, unbreakable) && !cuts(y, lines)) ??
      candidates.find((y) => !cuts(y, lines)) ??
      limit;

    pages.push({ top: start, bottom: end });
    // Yeni sayfa boşlukla değil, sıradaki içerikle başlasın.
    const nextTop = Math.min(
      ...[...blocks, ...lines]
        .map((span) => span.top)
        .filter((top) => top >= end - 0.5),
      total,
    );
    start = Math.max(end, nextTop);
  }
  return pages;
}

function measure(flow: HTMLElement) {
  const origin = flow.getBoundingClientRect().top;
  const toSpan = (element: Element): Span => {
    const rect = element.getBoundingClientRect();
    return { top: rect.top - origin, bottom: rect.bottom - origin };
  };

  const blockElements = Array.from(flow.querySelectorAll("[data-pdf-block]"));
  // Harflerin noktası/kuyruğu kutudan taşabildiği için küçük bir pay bırakılır.
  const blocks = blockElements.map((element) => {
    const span = toSpan(element);
    return { top: Math.max(0, span.top - 4), bottom: span.bottom };
  });

  // Başlık, altındaki ilk kartla (sığmazsa en az bir parçasıyla) aynı sayfada kalır.
  for (const heading of flow.querySelectorAll("[data-pdf-heading]")) {
    const span = toSpan(heading);
    const next = blocks
      .filter((block) => block.top >= span.bottom - 0.5)
      .sort((a, b) => a.top - b.top)[0];
    const joined = next && next.bottom - span.top <= CONTENT_HEIGHT;
    blocks.push({
      top: span.top,
      bottom: joined ? next.bottom : span.bottom + 200,
    });
  }

  // Alt öğesi olmayan her öğe (metin satırı, görsel, etiket) bütün kalır.
  const lines = Array.from(flow.querySelectorAll("*"))
    .filter((element) => element.childElementCount === 0)
    .map(toSpan)
    .filter((span) => span.bottom - span.top > 1);

  return { total: flow.getBoundingClientRect().height, blocks, lines };
}

const PDF_PAGE_FORMAT = "a4";

function ensurePdfFilename(filename: string): string {
  const trimmed = filename.trim() || "rezervasyon.pdf";
  return trimmed.toLowerCase().endsWith(".pdf") ? trimmed : `${trimmed}.pdf`;
}

function isMobileClient(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  if (/Mobi|Android|iPhone|iPad|iPod/i.test(ua)) return true;
  // iPadOS desktop UA
  return navigator.maxTouchPoints > 1 && /Macintosh/i.test(ua);
}

/**
 * iOS Safari often opens pdf.save() / application/pdf blobs in a preview tab.
 * Prefer the share sheet on mobile; otherwise force a download via octet-stream.
 */
async function downloadPdfFile(pdf: jsPDF, filename: string): Promise<void> {
  const safeName = ensurePdfFilename(filename);
  const pdfBlob = pdf.output("blob");

  if (isMobileClient() && typeof navigator.share === "function") {
    const file = new File([pdfBlob], safeName, { type: "application/pdf" });
    const canShareFiles =
      typeof navigator.canShare === "function" &&
      navigator.canShare({ files: [file] });

    if (canShareFiles) {
      try {
        await navigator.share({ files: [file], title: safeName });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        // Fall through to anchor download.
      }
    }
  }

  const downloadBlob = new Blob([await pdfBlob.arrayBuffer()], {
    type: "application/octet-stream",
  });
  const url = URL.createObjectURL(downloadBlob);
  const link = document.createElement("a");
  link.href = url;
  link.download = safeName;
  link.rel = "noopener";
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2500);
}

function isSafari(): boolean {
  return /^((?!chrome|chromium|android|crios|fxios|edg).)*safari/i.test(
    navigator.userAgent,
  );
}

/** Siparişi gerçek A4 sayfalarına bölünmüş PDF olarak indirir. */
export async function exportElementToPdf(
  element: HTMLElement,
  filename: string,
): Promise<void> {
  const { frame, page, clip, flow, content } = await createPdfFrame(element);

  try {
    await embedMedia(element, content);

    const { total, blocks, lines } = measure(flow);
    const pages = computePageBreaks(total, CONTENT_HEIGHT, blocks, lines);
    if (pages.length === 0) throw new Error("PDF content is empty");

    const pdf = new jsPDF({
      orientation: "portrait",
      unit: "mm",
      format: PDF_PAGE_FORMAT,
      compress: true,
    });
    const pdfWidth = pdf.internal.pageSize.getWidth();
    const pdfHeight = pdf.internal.pageSize.getHeight();

    const options = {
      width: PAGE_WIDTH,
      height: PAGE_HEIGHT,
      pixelRatio: PIXEL_RATIO,
      backgroundColor: "#000000",
      // Canlı sayfadan okunur: kütüphane, çerçeve içindeki öğelerin yazı
      // tiplerini tanımıyor ve özel başlık yazı tipi kayboluyordu.
      fontEmbedCSS: await getFontEmbedCSS(element),
    };

    for (const [index, span] of pages.entries()) {
      clip.style.height = `${span.bottom - span.top}px`;
      flow.style.marginTop = `${-span.top}px`;

      // Safari gömülü görsel ve yazı tiplerini ilk çizimde atlayabiliyor.
      if (isSafari()) await toCanvas(page, options);
      const canvas = await toCanvas(page, options);
      if (canvas.width === 0 || canvas.height === 0) {
        throw new Error("Canvas is empty");
      }

      if (index > 0) pdf.addPage(PDF_PAGE_FORMAT, "portrait");
      pdf.addImage(
        canvas.toDataURL("image/jpeg", 0.92),
        "JPEG",
        0,
        0,
        pdfWidth,
        pdfHeight,
      );
      canvas.width = 0;
      canvas.height = 0;
    }

    await downloadPdfFile(pdf, filename);
  } finally {
    frame.remove();
  }
}
