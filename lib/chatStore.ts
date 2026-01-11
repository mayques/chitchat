import AsyncStorage from "@react-native-async-storage/async-storage";

export type ChatMeta = {
  id: string;          // peer id
  title: string;       // peer name
  lastMsg: string;     // preview
  lastTs: number;      // timestamp
  lastHost?: string;   // last known IP
};

const KEY = "chitchat.chats.v2";

export async function loadChats(): Promise<ChatMeta[]> {
  const raw = await AsyncStorage.getItem(KEY);
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw) as ChatMeta[];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export async function saveChats(chats: ChatMeta[]) {
  await AsyncStorage.setItem(KEY, JSON.stringify(chats));
}

export async function upsertChat(meta: {
  id: string;
  title?: string;
  lastHost?: string;
}) {
  const chats = await loadChats();
  const i = chats.findIndex((c) => c.id === meta.id);

  const base: ChatMeta =
    i >= 0
      ? chats[i]
      : { id: meta.id, title: meta.title ?? meta.id, lastMsg: "", lastTs: 0 };

  const next: ChatMeta = {
    ...base,
    title: meta.title ?? base.title,
    lastHost: meta.lastHost ?? base.lastHost,
  };

  if (i >= 0) chats[i] = next;
  else chats.unshift(next);

  await saveChats(chats);
  return next;
}

export async function setLastMessage(chatId: string, text: string, opts?: { title?: string; host?: string }) {
  const chats = await loadChats();
  const i = chats.findIndex((c) => c.id === chatId);

  const now = Date.now();
  const base: ChatMeta =
    i >= 0
      ? chats[i]
      : { id: chatId, title: opts?.title ?? chatId, lastMsg: "", lastTs: 0 };

  const next: ChatMeta = {
    ...base,
    title: opts?.title ?? base.title,
    lastHost: opts?.host ?? base.lastHost,
    lastMsg: text,
    lastTs: now,
  };

  if (i >= 0) chats.splice(i, 1);
  chats.unshift(next);

  await saveChats(chats);
  return next;
}