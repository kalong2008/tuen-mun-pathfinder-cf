import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { HonorsPending } from "../components/route-pending";
import { settle, useDeferred } from "../deferred";
import { AdventurerHonorsClient } from "../honors/components/AdventurerHonorsClient";
import type { HonorHandbooks } from "../honors/lib/data/types";
import { sortAdventurerHonors } from "../honors/lib/display/sort";
import { Shell } from "../components/shell";
import { isCanvaConnected } from "../server/canva";
import { loadHonorHandbooks, loadPublishedHonors } from "../server/load-adventurer-honors";
import { isCurrentUserAdmin } from "../server/require-admin";

const emptyHandbooks: HonorHandbooks = { zh: false, en: false };

const getHonorsPage = createServerFn({ method: "GET" }).handler(async () => {
  const [honors, canvaConnected, isAdmin] = await Promise.all([
    loadPublishedHonors(),
    isCanvaConnected().catch(() => false),
    isCurrentUserAdmin(),
  ]);
  return {
    honors: sortAdventurerHonors(honors),
    canvaConnected,
    isAdmin,
  };
});

const getHonorHandbooks = createServerFn({ method: "GET" }).handler(async () => {
  return loadHonorHandbooks();
});

export const Route = createFileRoute("/adventurer-honors")({
  loader: async () => {
    const handbooks = settle(getHonorHandbooks());
    const page = await getHonorsPage();
    if (import.meta.env.SSR) return { ...page, handbooks: await handbooks };
    return { ...page, handbooks };
  },
  pendingComponent: HonorsPending,
  head: () => ({
    meta: [
      { title: "幼鋒會榮譽證 | 屯門前鋒會 幼鋒會" },
      { name: "description", content: "搜尋幼鋒會榮譽證的中文要求、答案整理和來源連結。" },
    ],
  }),
  component: AdventurerHonorsPage,
});

function AdventurerHonorsPage() {
  const data = Route.useLoaderData();
  const handbooks = useDeferred(data.handbooks, emptyHandbooks) ?? emptyHandbooks;

  return (
    <Shell>
      <AdventurerHonorsClient
        honors={data.honors}
        handbooks={handbooks}
        canvaConnected={data.canvaConnected}
        isAdmin={data.isAdmin}
      />
    </Shell>
  );
}
