import { createFileRoute } from "@tanstack/react-router";
import { downloadCanvaPdf } from "../../../../../server/canva";

export const Route = createFileRoute("/api/adventurer-honors/$id/canva/pdf")({
  server: {
    handlers: {
      GET: ({ params, request }) => downloadCanvaPdf(params.id, "admin", request),
    },
  },
});