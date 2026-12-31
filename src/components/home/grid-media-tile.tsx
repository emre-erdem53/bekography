"use client";

import { useEffect, useRef } from "react";
import Image from "next/image";
import type { ExploreMediaItem } from "@/lib/explore-media-types";

type GridMediaTileProps = {
  item: ExploreMediaItem;
  priority?: boolean;
  videoRef: (node: HTMLVideoElement | null) => void;
};

/** Medya önceden indirildikten sonra mount edilir; placeholder yok. */
export function GridMediaTile({ item, priority, videoRef }: GridMediaTileProps) {
  const localVideoRef = useRef<HTMLVideoElement | null>(null);

  // iPhone aynı anda sınırlı sayıda video açabilir; kaldırılan video
  // kaynağını hemen bıraksın ki sonraki sayfanın videosu oynayabilsin.
  useEffect(() => {
    const video = localVideoRef.current;
    if (!video) return;
    if (!video.getAttribute("src")) video.src = item.src;
    return () => {
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [item.src]);

  return (
    <div className="absolute inset-0 [contain:layout_paint]">
      {item.type === "video" ? (
        <video
          ref={(node) => {
            localVideoRef.current = node;
            videoRef(node);
          }}
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          src={item.src}
          poster={item.poster}
          autoPlay
          muted
          loop
          playsInline
          preload="auto"
        />
      ) : (
        <Image
          src={item.src}
          alt={item.title}
          fill
          priority={priority}
          loading="eager"
          decoding="sync"
          unoptimized
          className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          sizes="(max-width: 768px) 33vw, 20vw"
        />
      )}
    </div>
  );
}
