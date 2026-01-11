import { Buffer } from "buffer";
import dgram from "react-native-udp";
import { loadName } from "./profileStore";

const PORT = 41234;
const BCAST = "255.255.255.255";

let sock: any = null;
let timer: any = null;

export async function startLanPresence(myId: string, onPeer: (p: { id: string; name: string; ip: string }) => void) {
  const name = (await loadName()) ?? "Anonymous";

  sock = dgram.createSocket({ type: "udp4", reuseAddr: true });

  sock.on("message", (msg: Buffer, rinfo: any) => {
    try {
      const p = JSON.parse(msg.toString("utf8"));
      if (!p?.id || p.id === myId) return;
      onPeer({ id: p.id, name: p.name ?? "Anonymous", ip: rinfo.address });
    } catch {}
  });

  sock.bind(PORT, () => {
    sock.setBroadcast(true);
  });

  timer = setInterval(() => {
    const payload = JSON.stringify({ app: "chitchat", id: myId, name });
    sock.send(Buffer.from(payload, "utf8"), 0, payload.length, PORT, BCAST);
  }, 1000);
}

export function stopLanPresence() {
  if (timer) clearInterval(timer);
  timer = null;
  if (sock) sock.close();
  sock = null;
}