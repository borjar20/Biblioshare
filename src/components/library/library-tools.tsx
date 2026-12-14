import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PullSpineIcon, NoteIcon, TargetIcon, TiersIcon } from "@/components/ui/icons";
import { DRAW_HREF } from "@/lib/rincon/draw-href";

const TOOLS = [
  { href: "/notas", key: "notebook", icon: NoteIcon },
  { href: "/coleccion/rincon", key: "goalsAndChallenges", icon: TargetIcon },
  // El Sorteo vive en el Rincón, pero «Retos y objetivos» no lo nombra.
  { href: DRAW_HREF, key: "drawTool", icon: PullSpineIcon },
  { href: "/estadisticas", key: "statistics", icon: TiersIcon },
] as const;

export async function LibraryTools() {
  const t = await getTranslations("collection");
  return (
    <nav aria-label={t("toolsLabel")} className="library-tools grid grid-cols-4 md:flex md:flex-wrap">
      {TOOLS.map(({ href, key, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          className="flex min-h-11 flex-col items-center justify-start gap-1 px-1 text-center text-[11px] font-medium text-muted-foreground hover:text-accent md:flex-row md:gap-2 md:px-2 md:text-xs"
        >
          <Icon aria-hidden className="size-5 shrink-0 text-accent md:size-4" />
          {t(key)}
        </Link>
      ))}
    </nav>
  );
}
