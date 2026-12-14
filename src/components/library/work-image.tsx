"use client";
import Image from "next/image";
import { useState } from "react";
export function WorkImage({
  item,
  sizes,
}: {
  item: { title: string; coverUrl: string | null };
  sizes: string;
}) {
  const [failed, fail] = useState("");
  const src = item.coverUrl;
  return src && failed !== src ? (
    <Image alt="" src={src} fill sizes={sizes} className="object-cover" onError={() => fail(src)} />
  ) : (
    <span>{item.title}</span>
  );
}
