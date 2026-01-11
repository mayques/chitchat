// lib/profileStore.ts
import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "profile:name";

export async function saveName(name: string) {
  await AsyncStorage.setItem(KEY, name);
}

export async function loadName(): Promise<string | null> {
  return AsyncStorage.getItem(KEY);
}