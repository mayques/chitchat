import { useFocusEffect } from "@react-navigation/native";
import { Buffer } from "buffer";
import * as Network from "expo-network";
import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import dgram from "react-native-udp";
import { ChatMeta, loadChats, upsertChat } from "../lib/chatStore";
import { loadDeviceId } from "../lib/deviceId";
import { subscribeMessages } from "../lib/messageReceiver";
import { loadName } from "../lib/profileStore";

type Peer = { id: string; name: string; lastSeen: number; host: string };

const PORT = 42424;
const TX_INTERVAL_MS = 1000;
const PEER_TTL_MS = 6000;

function subnetBroadcast(ip: string) {
  const p = ip.split(".");
  if (p.length !== 4) return null;
  p[3] = "255";
  return p.join(".");
}

export default function Index() {
  const [myId, setMyId] = useState<string>("");
  const [myName, setMyName] = useState("Anonymous");
  const nameRef = useRef("Anonymous");
  nameRef.current = myName;

  const [peers, setPeers] = useState<Record<string, Peer>>({});
  const [chats, setChats] = useState<ChatMeta[]>([]);

  const sockRef = useRef<any>(null);
  const txTimer = useRef<any>(null);
  const gcTimer = useRef<any>(null);

  async function refreshChats() {
    setChats(await loadChats());
  }

  useEffect(() => {
    refreshChats();
  }, []);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      (async () => {
        const n = (await loadName()) ?? "Anonymous";
        if (!alive) return;
        setMyName(n);
        nameRef.current = n;
      })();
      return () => {
        alive = false;
      };
    }, [])
  );

  useEffect(() => {
    const unsub = subscribeMessages(() => {
      refreshChats();
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    let alive = true;

    (async () => {
      const did = await loadDeviceId();
      if (!alive) return;
      setMyId(did);

      const n = (await loadName()) ?? "Anonymous";
      if (!alive) return;
      setMyName(n);

      const ip = await Network.getIpAddressAsync();
      const targets = new Set<string>(["255.255.255.255"]);
      const sb = subnetBroadcast(ip);
      if (sb) targets.add(sb);

      const sock = dgram.createSocket({ type: "udp4", reuseAddr: true });
      sockRef.current = sock;

      sock.on("error", () => {});

      sock.on("message", (msg: Buffer, rinfo: { address: string }) => {
        try {
          const data = JSON.parse(msg.toString("utf8"));
          if (!data || data.app !== "chitchat") return;
          if (String(data.id) === did) return;

          const now = Date.now();
          const pid = String(rinfo.address);
          const pname = String(data.name ?? "Anonymous");

          setPeers((prev) => ({
            ...prev,
            [pid]: { id: pid, name: pname, lastSeen: now, host: rinfo.address },
          }));

          // ensure chat row exists persistently (no duplicates because pid is stable now)
          upsertChat({ id: pid, title: pname, lastHost: rinfo.address }).then(
            refreshChats
          );

          // unicast ACK (forces symmetry)
          if (data.type !== "ack") {
            const ack = Buffer.from(
              JSON.stringify({
                app: "chitchat",
                type: "ack",
                id: did,
                name: nameRef.current,
              }),
              "utf8"
            );
            sock.send(ack, 0, ack.length, PORT, rinfo.address);
          }
        } catch {}
      });

      sock.bind(PORT, "0.0.0.0", () => {
        try {
          sock.setBroadcast(true);
        } catch (e: any) {
        }

        txTimer.current = setInterval(() => {
          const payload = Buffer.from(
            JSON.stringify({
              app: "chitchat",
              type: "hello",
              id: did,
              name: nameRef.current,
              t: Date.now(),
            }),
            "utf8"
          );

          for (const host of targets) {
            sock.send(payload, 0, payload.length, PORT, host);
          }
        }, TX_INTERVAL_MS);

        gcTimer.current = setInterval(() => {
          const now = Date.now();
          setPeers((p) =>
            Object.fromEntries(
              Object.entries(p).filter(([, v]) => now - v.lastSeen < PEER_TTL_MS)
            )
          );
        }, 1000);
      });
    })();

    return () => {
      alive = false;
      clearInterval(txTimer.current);
      clearInterval(gcTimer.current);
      try {
        sockRef.current?.close?.();
      } catch {}
      sockRef.current = null;
    };
  }, []);

  // saved chats (always) + overlay online status
  const rows = chats.map((c) => {
    const live = peers[c.id];
    return {
      id: c.id,
      title: live?.name ?? c.title,
      host: live?.host ?? c.lastHost ?? "",
      online: !!live,
      lastMsg: c.lastMsg,
      lastTs: c.lastTs,
    };
  });

  return (
    <View style={styles.container}>
      <View style={styles.hero}>
        <Text style={styles.heroTitle}>ChitChat Home</Text>
        <Text style={styles.heroSubtitle}>The app to chat at home</Text>
        <Text style={styles.heroNote}>
          Make sure you are connected to the same wifi as the person you want to
          chat with, connect and chat away !
        </Text>
        <Text style={styles.heroNote}>(You may edit your name in Profile)</Text>
      </View>

      <View style={styles.header}>
        <Text style={styles.title}>Conversations</Text>
        <Pressable onPress={() => router.push("/profile")}>
          <Text style={styles.profileBtn}>Profile</Text>
        </Pressable>
      </View>

      {rows.length === 0 ? (
        <Text style={styles.hint}>No chats yet. Find a peer and send a message.</Text>
      ) : (
        rows.map((r) => (
          <Pressable
            key={r.id}
            style={[styles.peer, r.online ? styles.peerOnline : styles.peerOffline]}
            onPress={() =>
              router.push(
                `/chat/${encodeURIComponent(r.id)}?host=${encodeURIComponent(
                  r.host
                )}&name=${encodeURIComponent(r.title)}`
              )
            }
          >
            <View style={styles.rowTop}>
              <Text style={styles.peerName}>{r.title}</Text>
              <Text style={styles.badge}>{r.online ? "ONLINE" : "OFFLINE"}</Text>
            </View>
            {/* <Text style={styles.peerSub}>{r.host ? r.host : "No IP saved"}</Text> */}
            {!!r.lastMsg && <Text style={styles.preview}>{r.lastMsg}</Text>}
          </Pressable>
        ))
      )}

      <View />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16, backgroundColor: "#a4dcfaff" },
  hero: { alignItems: "center", marginTop: 10, marginBottom: 16 },
  heroTitle: { fontSize: 26, fontWeight: "800", textAlign: "center" },
  heroSubtitle: { marginTop: 6, opacity: 0.8, textAlign: "center", fontSize: 18 },
  heroNote: { marginTop: 4, opacity: 0.7, textAlign: "center" },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  title: { fontSize: 28, fontWeight: "800" },
  profileBtn: { fontSize: 16, color: "#1e90ff" },

  hint: { opacity: 0.75, marginVertical: 12 },

  peer: {
    padding: 14,
    borderRadius: 12,
    marginBottom: 10,
  },
  peerOnline: { backgroundColor: "#1e90ff" },
  peerOffline: { backgroundColor: "rgba(30,144,255,0.45)" },

  rowTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  peerName: { color: "white", fontWeight: "700" },
  badge: { color: "white", opacity: 0.9, fontSize: 12 },

  peerSub: { color: "white", opacity: 0.85, marginTop: 4 },
  preview: { color: "white", opacity: 0.95, marginTop: 6 },

});
