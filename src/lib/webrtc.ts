// Videochamada WebRTC ponto a ponto da sala de consulta (custo zero).
// A mídia vai direto de um navegador ao outro; pelo canal de sinalização
// (Supabase Realtime Broadcast no canal da consulta)
// passam só SDP, candidatos ICE, chat e avisos de entrada/saída.
// Nada é gravado e nenhum segredo trafega aqui.

export type CallRole = "patient" | "professional";

export type SignalMessage =
  | { type: "hello"; peerId: string; role: CallRole; name: string }
  | { type: "offer"; peerId: string; sdp: RTCSessionDescriptionInit }
  | { type: "answer"; peerId: string; sdp: RTCSessionDescriptionInit }
  | { type: "ice"; peerId: string; candidate: RTCIceCandidateInit }
  | { type: "chat"; peerId: string; id: string; name: string; text: string }
  | { type: "media"; peerId: string; cam: boolean; mic: boolean }
  | { type: "bye"; peerId: string }
  | { type: "end"; peerId: string; name: string };

/** Nome do canal de sinalização da consulta (id é UUID, não adivinhável). */
export function callChannelName(appointmentId: string): string {
  return `consulta:${appointmentId}`;
}

/**
 * Perfect negotiation: o paciente é sempre o lado "educado" (polite) e o
 * profissional o "impolite". Se os dois tiverem o mesmo papel (teste local
 * com duas abas), o desempate é pelo peerId, igual nos dois lados.
 */
export function isPolitePeer(myRole: CallRole, myPeerId: string, remoteRole?: CallRole, remotePeerId?: string): boolean {
  if (remoteRole && remoteRole !== myRole) return myRole === "patient";
  if (remotePeerId) return myPeerId < remotePeerId;
  return myRole === "patient";
}

/**
 * Servidores ICE: STUN público do Google por padrão. TURN é opcional e
 * configurável por variáveis NEXT_PUBLIC_TURN_* (sem credencial no código);
 * sem TURN, redes com NAT simétrico/CGNAT podem não conectar.
 */
export function iceServers(env: Record<string, string | undefined> = process.env): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
  ];
  const turnUrls = env.NEXT_PUBLIC_TURN_URLS?.split(",").map((u) => u.trim()).filter(Boolean);
  if (turnUrls?.length) {
    servers.push({
      urls: turnUrls,
      username: env.NEXT_PUBLIC_TURN_USERNAME || undefined,
      credential: env.NEXT_PUBLIC_TURN_CREDENTIAL || undefined,
    });
  }
  return servers;
}

/** Valida uma mensagem vinda do canal antes de usar (canal é externo). */
export function parseSignal(raw: unknown): SignalMessage | null {
  if (!raw || typeof raw !== "object") return null;
  const m = raw as Record<string, unknown>;
  if (typeof m.peerId !== "string" || !m.peerId) return null;
  switch (m.type) {
    case "hello":
      return (m.role === "patient" || m.role === "professional") && typeof m.name === "string"
        ? { type: "hello", peerId: m.peerId, role: m.role, name: m.name.slice(0, 80) }
        : null;
    case "offer":
    case "answer": {
      const sdp = m.sdp as Record<string, unknown> | undefined;
      return sdp && sdp.type === m.type && typeof sdp.sdp === "string"
        ? { type: m.type, peerId: m.peerId, sdp: { type: m.type, sdp: sdp.sdp } }
        : null;
    }
    case "ice": {
      const c = m.candidate as Record<string, unknown> | undefined;
      return c && typeof c.candidate === "string"
        ? { type: "ice", peerId: m.peerId, candidate: c as RTCIceCandidateInit }
        : null;
    }
    case "chat":
      return typeof m.id === "string" && typeof m.name === "string" && typeof m.text === "string" && m.text.trim()
        ? { type: "chat", peerId: m.peerId, id: m.id, name: m.name.slice(0, 80), text: m.text.slice(0, 2000) }
        : null;
    case "media":
      return { type: "media", peerId: m.peerId, cam: Boolean(m.cam), mic: Boolean(m.mic) };
    case "bye":
      return { type: "bye", peerId: m.peerId };
    case "end":
      return { type: "end", peerId: m.peerId, name: typeof m.name === "string" ? m.name.slice(0, 80) : "" };
    default:
      return null;
  }
}

/**
 * Fila de candidatos ICE que chegam antes da descrição remota.
 * Guarda até `flush` ser chamado com a função que aplica no peer.
 */
export class IceCandidateQueue {
  private queue: RTCIceCandidateInit[] = [];
  private ready = false;

  async add(candidate: RTCIceCandidateInit, apply: (c: RTCIceCandidateInit) => Promise<void>): Promise<void> {
    if (!this.ready) { this.queue.push(candidate); return; }
    await apply(candidate);
  }

  async flush(apply: (c: RTCIceCandidateInit) => Promise<void>): Promise<void> {
    this.ready = true;
    const pending = this.queue;
    this.queue = [];
    for (const c of pending) await apply(c);
  }

  reset(): void {
    this.queue = [];
    this.ready = false;
  }

  get size(): number { return this.queue.length; }
}

/** Rótulo curto do estado da chamada para a sala. */
export function callStatusLabel(status: "waiting" | "connecting" | "connected" | "ended"): string {
  switch (status) {
    case "waiting": return "Aguardando o outro participante entrar…";
    case "connecting": return "Conectando vídeo…";
    case "connected": return "Conectado";
    case "ended": return "Consulta encerrada";
  }
}
