import AsyncStorage from "@react-native-async-storage/async-storage";

export type Msg = { id: string; text: string; fromMe: boolean };

const MSG_KEY_PREFIX = "chitchat.msgs.v1."; // + chatId

export async function loadMsgs(chatId: string): Promise<Msg[]> {
  const raw = await AsyncStorage.getItem(MSG_KEY_PREFIX + chatId);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as Msg[];
  } catch {
    return [];
  }
}

export async function saveMsgs(chatId: string, msgs: Msg[]) {
  await AsyncStorage.setItem(MSG_KEY_PREFIX + chatId, JSON.stringify(msgs));
}

export async function appendMsg(chatId: string, msg: Msg): Promise<Msg[]> {
  const prev = await loadMsgs(chatId);
  const next = [...prev, msg];
  await saveMsgs(chatId, next);
  return next;
}

export async function appendMsgUnique(chatId: string, msg: Msg): Promise<boolean> {
  const prev = await loadMsgs(chatId);
  if (prev.some((m) => m.id === msg.id)) return false;
  const next = [...prev, msg];
  await saveMsgs(chatId, next);
  return true;
}
