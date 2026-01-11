import { Stack } from "expo-router";
import { useEffect } from "react";
import { StyleSheet } from "react-native";
import { startMessageReceiver, stopMessageReceiver } from "../lib/messageReceiver";


export default function Layout() {
  useEffect(() => {
    void startMessageReceiver();
    return () => stopMessageReceiver();
  }, []);

  return (
    <Stack
      screenOptions={{
        contentStyle: { backgroundColor: "#f8f3e8" }, // cream background
        headerStyle: { backgroundColor: "#d8f0ff" },
      }}
    >
      <Stack.Screen name="index" options={{ title: "Home" }} />
      <Stack.Screen name="chat/[id]" options={{ title: "Messages" }} />
    </Stack>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f8f3e8", // cream background
  },
});
