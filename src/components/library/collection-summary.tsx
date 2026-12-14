import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { LibrarySummary } from "@/lib/library/get-library-summary";
import type { MediaStatus } from "@/lib/library/types";
import type { ItemType } from "@/lib/catalog/types";
import { MEDIA_ACCENT } from "@/lib/catalog/media-accent";

const STATUSES: MediaStatus[] = ["in_progress", "planned", "completed", "dropped"];
const TYPES: ItemType[] = ["book", "movie", "series"];

const STATUS_BG: Record<MediaStatus, string> = {
  planned: "bg-status-planned",
  in_progress: "bg-status-in-progress",
  completed: "bg-status-completed",
  dropped: "bg-status-dropped",
};

// Resumen de la colección: total, barra apilada por estado y recuento por tipo.
export async function CollectionSummary({ summary }: { summary: LibrarySummary }) {
  const t = await getTranslations();

  if (summary.total === 0) return null;

  const present = STATUSES.filter((s) => summary.byStatus[s] > 0);

  return (
    <div className="library-numbers" aria-label={t("collection.summary.heading")}>
      <strong>
        {summary.total} <small>{t("library.display.works")}</small>
      </strong>
      <div className="summary-bar">
        {present.map((s) => (
          <span
            key={s}
            className={STATUS_BG[s]}
            style={{ width: (summary.byStatus[s] / summary.total) * 100 + "%" }}
          />
        ))}
      </div>
      {STATUSES.map((s) => (
        <Link key={s} href={"/coleccion?status=" + s}>
          <span>
            <i className={STATUS_BG[s]} />
            {summary.byStatus[s]}
          </span>
          {t("library.status." + s)}
        </Link>
      ))}
      <div className="type-counts">
        {TYPES.map((type) => (
          <Link key={type} href={"/coleccion?type=" + type}>
            {t("search.types." + type)} <b className={MEDIA_ACCENT[type].text}>{summary.byType[type]}</b>
          </Link>
        ))}
      </div>
    </div>
  );
}
