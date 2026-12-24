// A friend's calls. The proof is the httpOnly cookie from joining; the key itself travels only in these two bodies.
import type { GroupInvitation, GroupLineOperation, JoinedGroup, PublicMenuResponse } from "@maple/contracts";
import { apiCall } from "../api/index.ts";

export const groupApi = {
  look: (id: string, key: string) => apiCall<GroupInvitation>("POST", `/v1/groups/${id}/look`, { key }),
  join: (id: string, key: string, name: string) => apiCall<JoinedGroup>("POST", `/v1/groups/${id}/join`, { key, name }),
  read: (id: string) => apiCall<JoinedGroup>("GET", `/v1/groups/${id}`),
  change: (id: string, operations: readonly GroupLineOperation[], key: string) => apiCall<JoinedGroup>("PATCH", `/v1/groups/${id}/lines`, { operations }, { "Idempotency-Key": key }),
  done: (id: string, done: boolean) => apiCall<JoinedGroup>("PUT", `/v1/groups/${id}/done`, { done }),
  menu: (slug: string) => apiCall<PublicMenuResponse>("GET", `/v1/stores/${slug}/menu`),
};
