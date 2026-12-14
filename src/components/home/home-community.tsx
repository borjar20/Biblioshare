import { getTranslations } from "next-intl/server";
import { loadCommunity } from "@/lib/home/queries";
import { CommunityDesk } from "./community-desk";

export async function HomeCommunity({ userId }: { userId: string }) {
  const data = await loadCommunity(userId).catch((error) => {
    console.error("loadCommunity", error);
    return null;
  });
  if (!data) {
    const t = await getTranslations("homeLive");
    return <p role="status">{t("unavailable")}</p>;
  }
  return <CommunityDesk viewer={userId} data={data} />;
}
