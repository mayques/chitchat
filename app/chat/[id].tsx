import { useFocusEffect } from "@react-navigation/native";
import { Buffer } from "buffer";
import { Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import dgram from "react-native-udp";
import { loadMsgs, Msg, saveMsgs } from "../../lib/chatMessages";
import { setLastMessage, upsertChat } from "../../lib/chatStore";
import { loadDeviceId } from "../../lib/deviceId";
import { enqueueOutbox, subscribeMessages } from "../../lib/messageReceiver";
import { loadName } from "../../lib/profileStore";

const CHAT_PORT = 42425;

export default function ChatScreen() {
  const { id, host, name } = useLocalSearchParams<{
    id: string;
    host?: string;
    name?: string;
  }>();

  const chatId = String(id ?? "peer");
  const peerHost = host ? decodeURIComponent(host) : "";
  const peerName = name ? decodeURIComponent(name) : chatId;

  const insets = useSafeAreaInsets();

  const [myId, setMyId] = useState("");
  const [myName, setMyName] = useState("Anonymous");
  const [peerTitle, setPeerTitle] = useState(peerName);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [draft, setDraft] = useState("");

  const mountedRef = useRef(true);
  const sockRef = useRef<any>(null);

  // load stable device id + profile name + stored chat history + ensure chat exists
  useEffect(() => {
    let alive = true;

    (async () => {
      const did = await loadDeviceId();
      const n = (await loadName()) ?? "Anonymous";
      const stored = await loadMsgs(chatId);

      await upsertChat({
        id: chatId,
        title: peerName,
        lastHost: peerHost || undefined,
      });

      if (!alive) return;
      setMyId(did);
      setMyName(n);
      setPeerTitle(peerName);
      setMsgs(stored);
    })();

    return () => {
      alive = false;
    };
  }, [chatId, peerName, peerHost]);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      (async () => {
        const n = (await loadName()) ?? "Anonymous";
        if (!alive) return;
        setMyName(n);
      })();
      return () => {
        alive = false;
      };
    }, [])
  );

  useEffect(() => {
    const sock = dgram.createSocket({ type: "udp4" });
    sockRef.current = sock;
    try {
      sock.bind(0, "0.0.0.0");
    } catch {}
    return () => {
      try {
        sock.close();
      } catch {}
      sockRef.current = null;
    };
  }, []);

  // Live updates from background receiver
  useEffect(() => {
    mountedRef.current = true;
    const unsub = subscribeMessages((msg, meta) => {
      if (!mountedRef.current) return;
      if (meta.chatId !== chatId) return;
      if (meta.fromName) setPeerTitle(meta.fromName);
      setMsgs((prev) => [...prev, msg]);
    });
    return () => {
      mountedRef.current = false;
      unsub();
    };
  }, [chatId]);

  function send(text: string) {
    const t = text.trim();
    if (!t || !peerHost || !myId) return;

    const msgId = String(Date.now()) + Math.random().toString(16).slice(2);
    const outgoing: Msg = { id: msgId, text: t, fromMe: true };

    setMsgs((prev) => {
      const next = [...prev, outgoing];
      saveMsgs(chatId, next);
      return next;
    });
    setDraft("");

    setLastMessage(chatId, t, { title: peerTitle, host: peerHost || undefined });

    const payload = JSON.stringify({
      app: "chitchat-msg",
      msgId,
      fromId: myId,
      fromName: myName,
      toId: peerHost || chatId,
      text: t,
      t: Date.now(),
    });

    const buf = Buffer.from(payload, "utf8");
    try {
      sockRef.current?.send(buf, 0, buf.length, CHAT_PORT, peerHost);
    } catch {}

    void enqueueOutbox({
      id: msgId,
      chatId,
      text: t,
      toHost: peerHost,
      fromName: myName,
      createdAt: Date.now(),
    });
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.safe}
        behavior="padding"
        keyboardVerticalOffset={Platform.OS === "ios" ? insets.top + 10 : 40}
      >
        <View style={styles.container}>
          <Stack.Screen options={{ title: `Messages: ${peerTitle}` }} />
          <FlatList
            style={styles.list}
            data={msgs}
            keyExtractor={(m) => m.id}
            renderItem={({ item }) => (
              <View style={[styles.bubble, item.fromMe ? styles.me : styles.them]}>
                <Text
                  style={[
                    styles.bubbleText,
                    item.fromMe ? styles.meText : styles.themText,
                  ]}
                >
                  {item.text}
                </Text>
              </View>
            )}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: 12 + insets.bottom + 60 }}
          />

          <View style={[styles.inputRow, { paddingBottom: 10 + insets.bottom }]}>
            <TextInput
              style={styles.input}
              value={draft}
              onChangeText={setDraft}
              placeholder="Type…"
            />
            <Pressable style={styles.send} onPress={() => send(draft)}>
              <Text style={{ color: "white" }}>Send</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "transparent" },
  container: { flex: 1, paddingHorizontal: 10, paddingTop: 10 },
  list: { flex: 1 },

  bubble: {
    padding: 10,
    borderRadius: 12,
    marginBottom: 10,
    maxWidth: "80%",
  },
  me: { alignSelf: "flex-end", backgroundColor: "#bfe6ff" },
  them: { alignSelf: "flex-start", backgroundColor: "#1e4ed8" },

  bubbleText: { fontSize: 16 },
  meText: { color: "black" },
  themText: { color: "white" },

  inputRow: { flexDirection: "row", gap: 8, paddingTop: 10 },
  input: {
    flex: 1,
    backgroundColor: "white",
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 44,
  },
  send: {
    width: 80,
    height: 44,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#1e90ff",
  },
});
