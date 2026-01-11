import { Buffer } from "buffer";
import dgram from "react-native-udp";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { appendMsgUnique, Msg } from "./chatMessages";
import { setLastMessage } from "./chatStore";
import { loadDeviceId } from "./deviceId";

const CHAT_PORT = 42425;
const OUTBOX_KEY = "chitchat.outbox.v1";
const RESEND_MS = 1500;

type PendingMsg = {
  id: string;
  chatId: string;
  text: string;
  toHost: string;
  fromName: string;
  createdAt: number;
  lastSentAt?: number;
};

type IncomingMeta = {
  chatId: string;
  fromName: string;
  host?: string;
};

type Listener = (msg: Msg, meta: IncomingMeta) => void;

let sock: any = null;
let started = false;
let myId = "";
const listeners = new Set<Listener>();
let outbox: PendingMsg[] = [];
let resendTimer: any = null;
let outboxLoaded = false;

function notify(msg: Msg, meta: IncomingMeta) {
  for (const fn of listeners) fn(msg, meta);
}

async function loadOutbox() {
  if (outboxLoaded) return;
  outboxLoaded = true;
  const raw = await AsyncStorage.getItem(OUTBOX_KEY);
  if (!raw) return;
  try {
    const data = JSON.parse(raw) as PendingMsg[];
    if (Array.isArray(data)) outbox = data;
  } catch {}
}

async function saveOutbox() {
  await AsyncStorage.setItem(OUTBOX_KEY, JSON.stringify(outbox));
}

export async function enqueueOutbox(msg: PendingMsg) {
  await loadOutbox();
  outbox.push(msg);
  await saveOutbox();
}

async function ackOutbox(msgId: string) {
  await loadOutbox();
  const next = outbox.filter((m) => m.id !== msgId);
  if (next.length === outbox.length) return;
  outbox = next;
  await saveOutbox();
}

async function sendPending() {
  if (!sock) return;
  await loadOutbox();
  const now = Date.now();
  let dirty = false;
  for (const m of outbox) {
    if (!m.toHost) continue;
    if (m.lastSentAt && now - m.lastSentAt < RESEND_MS) continue;
    const payload = JSON.stringify({
      app: "chitchat-msg",
      msgId: m.id,
      fromId: myId,
      fromName: m.fromName,
      toId: m.toHost,
      text: m.text,
      t: m.createdAt,
    });
    const buf = Buffer.from(payload, "utf8");
    try {
      sock.send(buf, 0, buf.length, CHAT_PORT, m.toHost);
      m.lastSentAt = now;
      dirty = true;
    } catch {}
  }
  if (dirty) await saveOutbox();
}

export function subscribeMessages(fn: Listener) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export async function startMessageReceiver() {
  if (started) return;
  started = true;

  myId = await loadDeviceId();
  await loadOutbox();
  sock = dgram.createSocket({ type: "udp4", reuseAddr: true });

  sock.on("message", (msg: Buffer, rinfo: { address?: string }) => {
    void (async () => {
      try {
        const data = JSON.parse(msg.toString("utf8"));
        if (!data) return;
        if (data.app === "chitchat-ack") {
          const msgId = String(data.msgId ?? "");
          if (msgId) await ackOutbox(msgId);
          return;
        }
        if (data.app !== "chitchat-msg") return;
        if (!myId) return;
        if (String(data.fromId) === myId) return;

        const msgId = String(
          data.msgId ?? Date.now() + Math.random().toString(16).slice(2)
        );
        const incoming: Msg = {
          id: msgId,
          text: String(data.text ?? ""),
          fromMe: false,
        };

        const host = rinfo?.address;
        const chatId = String(host ?? data.fromId ?? "peer");
        const fromName = String(data.fromName ?? chatId);

        const appended = await appendMsgUnique(chatId, incoming);
        await setLastMessage(chatId, incoming.text, {
          title: fromName,
          host: host || undefined,
        });

        if (host) {
          const ack = Buffer.from(
            JSON.stringify({
              app: "chitchat-ack",
              msgId,
              fromId: myId,
            }),
            "utf8"
          );
          try {
            sock.send(ack, 0, ack.length, CHAT_PORT, host);
          } catch {}
        }

        if (appended) notify(incoming, { chatId, fromName, host });
      } catch {}
    })();
  });

  sock.bind(CHAT_PORT, "0.0.0.0");
  resendTimer = setInterval(() => {
    void sendPending();
  }, 500);
}

export function stopMessageReceiver() {
  if (!started) return;
  started = false;
  clearInterval(resendTimer);
  resendTimer = null;
  try {
    sock?.close?.();
  } catch {}
  sock = null;
}
