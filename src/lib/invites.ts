import { createHash, randomBytes } from "node:crypto";
import { appUrl } from "@/lib/stripe";

// The raw token only exists in the link; the database stores its SHA-256 hash.
export function newInviteToken() {
  const token = randomBytes(32).toString("base64url");
  const hash = createHash("sha256").update(token).digest("hex");
  return { token, hash, link: `${appUrl()}/join/${token}` };
}
