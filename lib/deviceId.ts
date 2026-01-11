import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "chitchat.deviceId.v1";

function genId() {
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export async function loadDeviceId(): Promise<string> {
  const existing = await AsyncStorage.getItem(KEY);
  if (existing) return existing;

  const id = genId();
  await AsyncStorage.setItem(KEY, id);
  return id;
}