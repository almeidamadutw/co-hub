import "server-only";
import { createHash } from "node:crypto";
import { isTicketId } from "@/utils/centralSuporte";

export const ticketCookie = "__Host-central-hub";
export const hubEntryOrigin = "https://cc-one-hub-git-work-ceo-hub-access-20261203-cczone.vercel.app";
export const ticketCredential = /^[A-Za-z0-9_-]{43}$/;

export function hashTicketCredential(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function isTicketActor(value: unknown): value is { userId: string; role: "support" | "approver" | "requester" } {
  if (!value || typeof value !== "object") return false;
  return "userId" in value && isTicketId(value.userId) &&
    "role" in value && (value.role === "support" || value.role === "approver" || value.role === "requester");
}
