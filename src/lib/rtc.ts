export class ConfigError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function getIceServers(code?: string): Promise<RTCIceServer[]> {
  const url = code ? `/api/config?code=${encodeURIComponent(code)}` : "/api/config";
  const res = await fetch(url);
  if (!res.ok) {
    let msg = "Could not load connection settings.";
    try {
      const body = await res.json();
      if (typeof body?.error === "string" && body.error) msg = body.error;
    } catch {}
    throw new ConfigError(res.status, msg);
  }
  const data = await res.json();
  return Array.isArray(data.iceServers) ? data.iceServers : [];
}

export type SignalPayload = {
  description?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
};

export function openSocket<T = Record<string, unknown>>(onMessage: (msg: T) => void, onClose: () => void) {
  const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`);
  ws.onmessage = (e) => onMessage(JSON.parse(e.data) as T);
  ws.onclose = onClose;
  const send = (msg: object) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(msg));
  return { ws, send };
}

/** Applies remote signals in order and holds ICE candidates until the description is set. */
export function signalQueue(pc: RTCPeerConnection, onOffer?: () => Promise<void>) {
  let chain = Promise.resolve();
  const pending: RTCIceCandidateInit[] = [];
  return (data: SignalPayload) => {
    chain = chain
      .then(async () => {
        if (data.description) {
          await pc.setRemoteDescription(data.description);
          for (const c of pending.splice(0)) await pc.addIceCandidate(c);
          if (data.description.type === "offer") await onOffer?.();
        } else if (data.candidate) {
          if (pc.remoteDescription) await pc.addIceCandidate(data.candidate);
          else pending.push(data.candidate);
        }
      })
      .catch((err) => console.error("signal failed", err));
  };
}
