"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { BekographyBrand } from "@/components/bekography-brand";
import {
  PACKAGES_INTRO_POSTER,
  PACKAGES_TAGLINE,
  packagesIntroVideoUrl,
} from "@/lib/packages-campaigns";

const VIDEO_CHECK_MS = 5000;
const MAX_VIDEO_RETRIES = 3;

type PackagesIntroOverlayProps = {
  phase: "intro" | "exiting";
  onDismiss: () => void;
  onExitComplete: () => void;
};

export function PackagesIntroOverlay({
  phase,
  onDismiss,
  onExitComplete,
}: PackagesIntroOverlayProps) {
  const isExiting = phase === "exiting";
  const exitStartedRef = useRef(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const videoSrc = packagesIntroVideoUrl();
  const [videoVisible, setVideoVisible] = useState(false);

  useEffect(() => {
    if (isExiting) exitStartedRef.current = true;
  }, [isExiting]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (isExiting) {
      video.pause();
      return;
    }

    // Safari sessiz otomatik oynatma için özelliği öğenin kendisinde arar.
    video.muted = true;
    video.defaultMuted = true;

    const play = () => {
      if (video.paused) void video.play().catch(() => undefined);
    };
    const showVideo = () => setVideoVisible(true);
    const onVisible = () => {
      if (document.visibilityState === "visible") play();
    };

    // Yükleme takılırsa birkaç kez baştan dene; bu sırada kapak görünür.
    let retries = 0;
    let lastTime = -1;
    let receivedData = false;
    const onProgress = () => {
      receivedData = true;
    };
    const watchdog = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      if (video.currentTime !== lastTime) {
        lastTime = video.currentTime;
        return;
      }
      // Yavaş ama ilerleyen indirme baştan başlatılmaz.
      const stuck =
        video.error !== null || (video.readyState < 2 && !receivedData);
      receivedData = false;
      if (stuck && retries < MAX_VIDEO_RETRIES) {
        retries += 1;
        video.load();
      }
      play();
    }, VIDEO_CHECK_MS);

    video.addEventListener("progress", onProgress);
    video.addEventListener("canplay", play);
    video.addEventListener("timeupdate", showVideo);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", play);
    // Düşük Güç Modu otomatik oynatmayı engeller; ilk dokunuşta başlat.
    window.addEventListener("touchend", play, { passive: true });
    play();

    return () => {
      window.clearInterval(watchdog);
      video.removeEventListener("progress", onProgress);
      video.removeEventListener("canplay", play);
      video.removeEventListener("timeupdate", showVideo);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", play);
      window.removeEventListener("touchend", play);
    };
  }, [isExiting]);

  return (
    <motion.div
      className="fixed inset-0 z-[200] overflow-hidden bg-black"
      initial={false}
      animate={{ opacity: isExiting ? 0 : 1 }}
      transition={{ duration: 0.72, ease: [0.22, 1, 0.36, 1] }}
      onAnimationComplete={() => {
        if (exitStartedRef.current && isExiting) {
          onExitComplete();
        }
      }}
      aria-hidden={isExiting}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={PACKAGES_INTRO_POSTER}
        alt=""
        fetchPriority="high"
        className="absolute inset-0 h-full w-full object-cover"
      />
      <video
        ref={videoRef}
        className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${
          videoVisible ? "opacity-100" : "opacity-0"
        }`}
        src={videoSrc}
        autoPlay
        muted
        playsInline
        loop
        preload="auto"
        aria-hidden
      />

      <div
        className="absolute inset-0 bg-gradient-to-b from-black/65 via-black/25 to-black/70"
        aria-hidden
      />

      <div className="relative z-10 flex min-h-[100dvh] flex-col px-6 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(2.5rem,env(safe-area-inset-top))] sm:px-8 sm:pb-10 sm:pt-12">
        <motion.div
          className="mx-auto flex w-full max-w-lg flex-col items-center text-center"
          initial={{ opacity: 0, y: 10 }}
          animate={{
            opacity: isExiting ? 0 : 1,
            y: isExiting ? -8 : 0,
          }}
          transition={{
            duration: isExiting ? 0.55 : 0.8,
            ease: [0.22, 1, 0.36, 1],
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
          >
            <BekographyBrand href={null} size="lg" className="justify-center" />
          </motion.div>

          <motion.p
            className="mt-4 max-w-md text-base italic leading-relaxed text-white drop-shadow-[0_2px_18px_rgba(0,0,0,0.65)] sm:mt-5 sm:text-xl sm:leading-relaxed"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              delay: 0.2,
              duration: 0.7,
              ease: [0.22, 1, 0.36, 1],
            }}
          >
            {PACKAGES_TAGLINE}
          </motion.p>
        </motion.div>

        <div className="min-h-0 flex-1" aria-hidden />

        <motion.div
          className="mx-auto flex w-full max-w-lg flex-col gap-3 sm:flex-row sm:gap-4"
          initial={{ opacity: 0, y: 12 }}
          animate={{
            opacity: isExiting ? 0 : 1,
            y: isExiting ? 8 : 0,
          }}
          transition={{
            delay: isExiting ? 0 : 0.35,
            duration: isExiting ? 0.45 : 0.6,
            ease: [0.22, 1, 0.36, 1],
          }}
        >
          <Link
            href="/kampanyalar"
            className="inline-flex min-h-12 flex-1 items-center justify-center rounded-2xl border border-white/35 bg-black/35 px-6 py-3.5 text-sm font-semibold text-white backdrop-blur-md transition hover:bg-white/10 sm:text-base"
            tabIndex={isExiting ? -1 : undefined}
            onClick={(event) => {
              if (isExiting) event.preventDefault();
            }}
          >
            Kampanyalar
          </Link>
          <button
            type="button"
            onClick={onDismiss}
            disabled={isExiting}
            className="min-h-12 flex-1 rounded-2xl bg-[#93f8b6] px-6 py-3.5 text-sm font-semibold text-black transition hover:bg-[#b8ffd0] disabled:cursor-not-allowed disabled:opacity-40 sm:text-base"
          >
            Paketler
          </button>
        </motion.div>
      </div>
    </motion.div>
  );
}

export { PACKAGES_TAGLINE } from "@/lib/packages-campaigns";
export {
  PACKAGES_CAMPAIGN_ITEMS,
  PACKAGES_CAMPAIGNS,
} from "@/lib/packages-campaigns";
