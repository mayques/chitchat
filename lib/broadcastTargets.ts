import * as Network from "expo-network";

export async function getBroadcastTargets(): Promise<string[]> {
  const targets = new Set<string>(["255.255.255.255"]);

  try {
    const ip = await Network.getIpAddressAsync(); // e.g. 192.168.100.23
    const parts = ip.split(".");
    if (parts.length === 4) {
      parts[3] = "255";
      targets.add(parts.join(".")); // e.g. 192.168.100.255
    }
  } catch {
    // ignore: we still have 255.255.255.255
  }

  return Array.from(targets);
}