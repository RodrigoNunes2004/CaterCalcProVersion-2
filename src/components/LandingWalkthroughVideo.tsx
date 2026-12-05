import React from "react";

type LandingWalkthroughVideoProps = {
  src: string;
  poster: string;
  captionsSrc?: string;
  title: string;
  /** Native controls only; no autoplay for approved marketing videos. */
  autoPlay?: boolean;
};

export default function LandingWalkthroughVideo({
  src,
  poster,
  captionsSrc,
  title,
  autoPlay = false,
}: LandingWalkthroughVideoProps) {
  return (
    <video
      key={src}
      src={src}
      poster={poster}
      controls
      playsInline
      preload="metadata"
      autoPlay={autoPlay}
      className="w-full h-full object-contain bg-black"
      aria-label={title}
    >
      {captionsSrc ? (
        <track
          kind="captions"
          src={captionsSrc}
          srcLang="en"
          label="English"
          default
        />
      ) : null}
    </video>
  );
}