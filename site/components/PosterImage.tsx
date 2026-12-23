import type { ImgHTMLAttributes } from "react";

type PosterImageProps = ImgHTMLAttributes<HTMLImageElement> & {
  avifSrcSet?: string;
  webpSrcSet?: string;
  sizes?: string;
};

export const isPosterless = (src: unknown): boolean => typeof src !== "string" || !src || src.includes("_fallback");

export function PosterImage({
  avifSrcSet,
  webpSrcSet,
  sizes = "(max-width: 640px) 342px, 500px",
  ...imgProps
}: PosterImageProps) {
  // No picture on file: the title itself is the poster. It is hidden from screen readers because
  // every caller prints the same title as text beside it.
  if (isPosterless(imgProps.src)) {
    return (
      <span className="type-poster" aria-hidden="true">
        <span className="type-poster__title">{(imgProps.alt ?? "").replace(/\s+(key art|poster)$/i, "") || "BollyAI"}</span>
        <span className="type-poster__mark">BollyAI</span>
      </span>
    );
  }

  // avif variants are pruned from deploy to stay under CF Pages' 20k-file ceiling; webp
  // (~96% support) is the modern path, jpg the universal fallback. avifSrcSet is accepted
  // for API compatibility but intentionally not emitted as a <source> (its files are gone).
  if (!webpSrcSet) {
    return <img {...imgProps} />;
  }

  return (
    <picture>
      <source type="image/webp" srcSet={webpSrcSet} sizes={sizes} />
      <img {...imgProps} />
    </picture>
  );
}
