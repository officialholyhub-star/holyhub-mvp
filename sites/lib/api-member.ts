import { getChatGPTUser } from "@/app/chatgpt-auth";
import { isAdmin, one, type Member } from "./data";

export async function apiMember(administrator = false) {
  const identity = await getChatGPTUser();
  if (!identity) return null;
  const user = await one<Member>("SELECT * FROM hh_members WHERE id=? AND suspended=0", identity.userId);
  return user && (!administrator || isAdmin(identity.email)) ? user : null;
}
export const privateHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
