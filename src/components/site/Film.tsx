"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import type { Footage } from "@/lib/footage";

type Props = {
  footage: Footage;
  sizes: string;
  priority?: boolean;
  /** Hidden where the picture is decoration next to a heading that already says it. */
  decorative?: boolean;
  /** The author and licence line. Off only for small listing pictures; /credits lists them all. */
  credit?: boolean;
};

/**
 * A site photo, or a silent film that loops while it is on screen, filling its parent. The film is
 * not downloaded until it is near the screen, never plays for people who ask for reduced motion or
 * have data saver on, and always has a pause button.
 */
export function Film({ footage, sizes, priority = false, decorative = false, credit = true }: Props) {
  const ref = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<"off" | "playing" | "paused">("off");
  const paused = useRef(false);

  useEffect(() => {
    const video = ref.current;
    if (!video || !("IntersectionObserver" in window)) return;
    const saver = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    if (saver || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) video.pause();
        else if (!paused.current) video.play().then(() => setState("playing"), () => {});
      },
      { threshold: 0.2 },
    );
    observer.observe(video);
    return () => observer.disconnect();
  }, []);

  const toggle = () => {
    const video = ref.current;
    if (!video) return;
    paused.current = !video.paused;
    if (video.paused) video.play().then(() => setState("playing"), () => {});
    else {
      video.pause();
      setState("paused");
    }
  };

  return (
    <>
      <Image
        src={footage.image}
        alt={decorative ? "" : footage.alt}
        fill
        sizes={sizes}
        priority={priority}
        className="object-cover"
        style={{ objectPosition: footage.focus }}
      />
      {footage.video ? (
        <video
          ref={ref}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ${state === "off" ? "opacity-0" : "opacity-100"}`}
          style={{ objectPosition: footage.focus }}
          muted
          loop
          playsInline
          preload="none"
          aria-hidden="true"
          tabIndex={-1}
        >
          <source src={footage.video} type="video/mp4" />
        </video>
      ) : null}
      {credit || footage.video ? (
        <div className="absolute right-3 top-3 z-10 flex items-center gap-2 text-xs text-white">
          {credit ? (
            <a href={footage.source} rel="noopener noreferrer" target="_blank" className="film-credit">
              {footage.video ? "Film" : "Photo"}: {footage.author}, {footage.licence}
            </a>
          ) : null}
          {footage.video && state !== "off" ? (
            <button type="button" onClick={toggle} className="film-button" aria-label={state === "playing" ? "Pause film" : "Play film"}>
              <svg aria-hidden="true" viewBox="0 0 16 16" className="size-3.5" fill="currentColor">
                {state === "playing" ? <path d="M3 2h3.5v12H3zM9.5 2H13v12H9.5z" /> : <path d="M3.5 1.8v12.4L13.5 8z" />}
              </svg>
            </button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
