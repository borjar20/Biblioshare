import type { ReactNode } from "react";
import { RouteMessages } from "@/components/route-messages";

export default function CommunityMessagesLayout({ children }: { children: ReactNode }) {
  return <RouteMessages ns={["club", "community", "social"]}>{children}</RouteMessages>;
}
