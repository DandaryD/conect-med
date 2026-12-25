import { describe, expect, it } from "vitest";
import { callChannelName, iceServers, isPolitePeer, parseSignal, IceCandidateQueue } from "@/lib/webrtc";

// Sinalização da videochamada: papéis, validação e fila de ICE.
describe("webrtc", () => {
  it("canal por consulta", () => {
    expect(callChannelName("abc-123")).toBe("consulta:abc-123");
  });
  it("paciente é polite, profissional impolite (perfect negotiation)", () => {
    expect(isPolitePeer("patient", "p1", "professional", "p2")).toBe(true);
    expect(isPolitePeer("professional", "p2", "patient", "p1")).toBe(false);
  });
  it("mesmo papel desempata pelo peerId igual nos dois lados", () => {
    expect(isPolitePeer("patient", "aaa", "patient", "bbb")).toBe(true);
    expect(isPolitePeer("patient", "bbb", "patient", "aaa")).toBe(false);
  });
  it("STUN público por padrão e TURN só por variáveis", () => {
    expect(iceServers({})).toHaveLength(1);
    const withTurn = iceServers({ NEXT_PUBLIC_TURN_URLS: "turn:exemplo:3478, turns:exemplo:5349", NEXT_PUBLIC_TURN_USERNAME: "u", NEXT_PUBLIC_TURN_CREDENTIAL: "c" });
    expect(withTurn).toHaveLength(2);
    expect(withTurn[1].urls).toHaveLength(2);
  });
  it("valida mensagens do canal e rejeita lixo", () => {
    expect(parseSignal({ type: "hello", peerId: "a", role: "patient", name: "Ana" })?.type).toBe("hello");
    expect(parseSignal({ type: "offer", peerId: "a", sdp: { type: "offer", sdp: "v=0" } })?.type).toBe("offer");
    expect(parseSignal({ type: "offer", peerId: "a", sdp: { type: "answer", sdp: "v=0" } })).toBeNull();
    expect(parseSignal({ type: "chat", peerId: "a", id: "1", name: "Ana", text: "  " })).toBeNull();
    expect(parseSignal({ type: "end", peerId: "a", name: "Ana" })?.type).toBe("end");
    expect(parseSignal(null)).toBeNull();
    expect(parseSignal({ type: "hello", role: "patient" })).toBeNull();
  });
  it("ICE antes da descrição remota fica na fila e sai no flush", async () => {
    const q = new IceCandidateQueue();
    const applied: string[] = [];
    const apply = async (c: RTCIceCandidateInit) => { applied.push(c.candidate ?? ""); };
    await q.add({ candidate: "c1" }, apply);
    await q.add({ candidate: "c2" }, apply);
    expect(applied).toEqual([]);
    await q.flush(apply);
    expect(applied).toEqual(["c1", "c2"]);
    await q.add({ candidate: "c3" }, apply);
    expect(applied).toEqual(["c1", "c2", "c3"]);
  });
});
