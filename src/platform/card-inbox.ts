// Local card inbox (change card-transfer, design 2.1). Desktop: the Rust commands card_inbox_take, card_inbox_finish
// and local_hostname. Browser: an empty inbox.
import { invoke, isTauri } from "@tauri-apps/api/core";
import type { CardInboxPlatform, InboxFile } from "@/domain/card-transfer";

export const cardInbox: CardInboxPlatform = isTauri()
  ? {
      take: () => invoke<InboxFile[]>("card_inbox_take"),
      finish: (name, ok) => invoke<void>("card_inbox_finish", { name, ok }),
      hostname: () => invoke<string>("local_hostname"),
    }
  : {
      take: async () => [],
      finish: async () => undefined,
      hostname: async () => "this computer",
    };
