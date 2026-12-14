"use client";

import Image from "next/image";
import { useState } from "react";

// El marco 2:3 lo reserva la vista. El título queda detrás de la imagen durante la carga.
export function HomeCover({ url, title, sizes }: { url: string | null; title: string; sizes: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  // El tamaño S de Open Library mide unos 40 px. El cargador elige M a partir de 121.
  const sourceSize = url?.startsWith("https://covers.openlibrary.org/") ? "160px" : sizes;
  return (
    <>
      <span className="home-cover-fallback" aria-hidden="true">
        <span>{title}</span>
      </span>
      {url && failed !== url && (
        <Image
          src={url}
          alt=""
          fill
          sizes={sourceSize}
          className="object-cover"
          onError={() => setFailed(url)}
          onLoad={({ currentTarget }) => {
            if (currentTarget.naturalWidth <= 1) setFailed(url);
          }}
        />
      )}
    </>
  );
}
