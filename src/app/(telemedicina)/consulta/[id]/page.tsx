"use client";
import Link from "next/link";
import Icon from "@/components/Icon";
import { use, useCallback, useEffect, useRef, useState } from "react";
import { specialtyById } from "@/lib/data";
import { useAppState } from "@/lib/store";
import { fetchAppointmentById } from "@/lib/appointments";
import { isPaymentCleared } from "@/lib/booking";
import { getSupabase } from "@/lib/supabase";
import { finishConsultation } from "@/lib/dispatch-client";
import PrescriptionPanel from "@/components/PrescriptionPanel";
import SoapNotesPanel from "@/components/SoapNotesPanel";
import PatientRoomPanel from "@/components/PatientRoomPanel";
import {
  callChannelName, callStatusLabel, iceServers, isPolitePeer, parseSignal,
  IceCandidateQueue, type CallRole, type SignalMessage,
} from "@/lib/webrtc";

// Sala de consulta por vídeo WebRTC ponto a ponto (paciente <-> profissional),
// com usuários reais autenticados e consulta real do banco.
// Sinalização: Supabase Realtime Broadcast no canal da consulta (privado,
// com RLS de participante quando a migration de realtime está aplicada;
// se o canal privado for recusado, cai para o canal pelo UUID da consulta).
// A mídia nunca passa pelo servidor e nada é gravado.
type CallStatus = "waiting" | "connecting" | "connected" | "ended";

export default function Consulta({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const state = useAppState();
  const [remoteApt, setRemoteApt] = useState<Awaited<ReturnType<typeof fetchAppointmentById>>>(null);
  const [remoteLoading, setRemoteLoading] = useState(true);
  const apt = remoteApt ?? undefined;
  const profName: string = (apt && "professionalName" in apt ? (apt.professionalName as string | undefined) : undefined) ?? "Profissional";
  const myRole: CallRole = state.user?.role === "professional" ? "professional" : "patient";
  const myName = state.user?.name ?? (myRole === "professional" ? profName : apt?.patientName ?? "Paciente");
  const remoteName = myRole === "professional" ? (apt?.patientName ?? "Paciente") : profName;
  const canEnter = Boolean(apt) && isPaymentCleared(apt!.paymentStatus) && !(apt!.kind === "urgent" && apt!.status === "waiting");

  const [cam, setCam] = useState(false);
  const [mic, setMic] = useState(true);
  const [mediaError, setMediaError] = useState("");
  const [ended, setEnded] = useState(false);
  const [status, setStatus] = useState<CallStatus>("waiting");
  const [remoteCam, setRemoteCam] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [messages, setMessages] = useState<{ from: string; text: string; mine?: boolean }[]>([
    { from: "Connect Med", text: "Sala da consulta. Câmera e microfone ligam ao entrar; o vídeo conecta quando o outro participante entrar." },
  ]);
  const [draft, setDraft] = useState("");
  const [chatOpen, setChatOpen] = useState(true);
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("connectmed:doctor-chat-open");
      if (saved === "0") setChatOpen(false);
    } catch {}
  }, []);
  const toggleChat = (next: boolean) => {
    setChatOpen(next);
    try { window.localStorage.setItem("connectmed:doctor-chat-open", next ? "1" : "0"); } catch {}
  };
  const [rttMs, setRttMs] = useState<number | null>(null);
  const [devices, setDevices] = useState<{ cameras: MediaDeviceInfo[]; mics: MediaDeviceInfo[] }>({ cameras: [], mics: [] });

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const sendRef = useRef<((msg: SignalMessage) => void) | null>(null);
  const peerIdRef = useRef("");
  const remotePeerRef = useRef<{ peerId: string; role: CallRole } | null>(null);
  const iceQueueRef = useRef(new IceCandidateQueue());
  const makingOfferRef = useRef(false);
  const ignoreOfferRef = useRef(false);
  const endedRef = useRef(false);
  const chatIdsRef = useRef(new Set<string>());
  const camRef = useRef(false);
  const micRef = useRef(true);

  if (!peerIdRef.current && typeof crypto !== "undefined") peerIdRef.current = crypto.randomUUID();

  // Libera de verdade câmera e microfone deste aparelho: para TODAS as
  // tracks (readyState "ended"), limpa os vídeos e fecha a conexão.
  // É o que apaga o indicador de câmera/mic do sistema.
  const teardownMedia = useCallback(() => {
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    pcRef.current?.close();
    pcRef.current = null;
    iceQueueRef.current.reset();
    remotePeerRef.current = null;
    camRef.current = false;
    setCam(false);
    setRemoteCam(false);
  }, []);

  const finishLocally = useCallback(() => {
    if (endedRef.current) return;
    endedRef.current = true;
    teardownMedia();
    setStatus("ended");
    setEnded(true);
  }, [teardownMedia]);

  // Carrega a consulta real e acompanha mudanças (aceite, status).
  useEffect(() => {
    let active = true;
    const load = () => fetchAppointmentById(id)
      .then((row) => { if (active) { setRemoteApt(row); setRemoteLoading(false); } })
      .catch(() => { if (active) setRemoteLoading(false); });
    load();
    const t = setInterval(load, 10000);
    return () => { active = false; clearInterval(t); };
  }, [id]);

  useEffect(() => {
    if (ended) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [ended]);

  // Qualidade da conexão (RTT do par ICE selecionado) e aparelhos, para o
  // rodapé do painel do paciente. Sem peer conectado, RTT fica nulo.
  useEffect(() => {
    if (ended) return;
    const t = setInterval(async () => {
      const pc = pcRef.current;
      if (!pc || pc.connectionState !== "connected") { setRttMs(null); return; }
      try {
        const stats = await pc.getStats();
        let rtt: number | null = null;
        stats.forEach((r) => {
          const rep = r as RTCIceCandidatePairStats;
          if (rep.type === "candidate-pair" && rep.state === "succeeded" && typeof rep.currentRoundTripTime === "number") {
            rtt = rep.currentRoundTripTime * 1000;
          }
        });
        setRttMs(rtt);
      } catch { setRttMs(null); }
    }, 4000);
    return () => clearInterval(t);
  }, [ended]);

  useEffect(() => {
    navigator.mediaDevices?.enumerateDevices()
      .then((list) => setDevices({
        cameras: list.filter((d) => d.kind === "videoinput"),
        mics: list.filter((d) => d.kind === "audioinput"),
      })).catch(() => {});
  }, [cam]);

  // Chamada: mídia local + sinalização + peer connection.
  useEffect(() => {
    if (!canEnter || endedRef.current) return;
    let disposed = false;
    const peerId = peerIdRef.current;
    let cleanupChannel: (() => void) | null = null;

    const send = (msg: SignalMessage) => sendRef.current?.(msg);

    function ensurePeer(): RTCPeerConnection {
      if (pcRef.current && pcRef.current.connectionState !== "closed") return pcRef.current;
      const pc = new RTCPeerConnection({ iceServers: iceServers() });
      pcRef.current = pc;
      iceQueueRef.current.reset();
      // Trilhas locais (ou transceivers vazios, para receber mesmo sem câmera).
      const stream = streamRef.current;
      const videoTrack = stream?.getVideoTracks()[0];
      const audioTrack = stream?.getAudioTracks()[0];
      if (videoTrack) pc.addTrack(videoTrack, stream!);
      else pc.addTransceiver("video", { direction: "sendrecv" });
      if (audioTrack) pc.addTrack(audioTrack, stream!);
      else pc.addTransceiver("audio", { direction: "sendrecv" });

      pc.ontrack = (event) => {
        const [remoteStream] = event.streams;
        if (remoteVideoRef.current && remoteStream) {
          remoteVideoRef.current.srcObject = remoteStream;
          remoteVideoRef.current.play().catch(() => { /* autoplay: o clique em qualquer botão retoma */ });
        }
        if (event.track.kind === "video") {
          setRemoteCam(!event.track.muted);
          event.track.onunmute = () => setRemoteCam(true);
          event.track.onmute = () => setRemoteCam(false);
          event.track.onended = () => setRemoteCam(false);
        }
      };
      pc.onicecandidate = (event) => {
        if (event.candidate) send({ type: "ice", peerId, candidate: event.candidate.toJSON() });
      };
      pc.onnegotiationneeded = async () => {
        try {
          makingOfferRef.current = true;
          await pc.setLocalDescription();
          if (pc.localDescription) send({ type: "offer", peerId, sdp: pc.localDescription.toJSON() });
        } catch { /* renegociação seguinte tenta de novo */ } finally {
          makingOfferRef.current = false;
        }
      };
      pc.onconnectionstatechange = () => {
        if (disposed || endedRef.current) return;
        if (pc.connectionState === "connected") setStatus("connected");
        else if (pc.connectionState === "connecting") setStatus("connecting");
        else if (pc.connectionState === "disconnected" || pc.connectionState === "failed") {
          setStatus("connecting");
          // Reconexão: só o lado impolite reinicia o ICE, para não colidir.
          const polite = isPolitePeer(myRole, peerId, remotePeerRef.current?.role, remotePeerRef.current?.peerId);
          if (!polite) setTimeout(() => { if (pcRef.current === pc && pc.connectionState !== "connected" && pc.connectionState !== "closed") pc.restartIce(); }, 2500);
        }
      };
      return pc;
    }

    async function handleSignal(raw: unknown) {
      const msg = parseSignal(raw);
      if (!msg || msg.peerId === peerId || disposed || endedRef.current) return;
      if (msg.type === "chat") {
        if (chatIdsRef.current.has(msg.id)) return;
        chatIdsRef.current.add(msg.id);
        setMessages((m) => [...m, { from: msg.name, text: msg.text }]);
        return;
      }
      if (msg.type === "end") {
        // O outro encerrou: libera câmera/mic daqui também.
        setMessages((m) => [...m, { from: "Connect Med", text: `${msg.name || remoteName} encerrou a consulta.` }]);
        finishLocally();
        return;
      }
      if (msg.type === "bye") {
        if (remotePeerRef.current?.peerId === msg.peerId) {
          remotePeerRef.current = null;
          pcRef.current?.close();
          pcRef.current = null;
          if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
          setRemoteCam(false);
          setStatus("waiting");
        }
        return;
      }
      if (msg.type === "media") { setRemoteCam(msg.cam); return; }
      if (msg.type === "hello") {
        const isNewPeer = remotePeerRef.current?.peerId !== msg.peerId;
        remotePeerRef.current = { peerId: msg.peerId, role: msg.role };
        if (isNewPeer && pcRef.current) {
          // O outro recarregou a página: fecha o peer antigo e renegocia.
          pcRef.current.close();
          pcRef.current = null;
          if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
        }
        setStatus((s) => (s === "connected" ? s : "connecting"));
        ensurePeer();
        // Responde o hello só ao recém-chegado (senão vira loop de hellos).
        if (isNewPeer) send({ type: "hello", peerId, role: myRole, name: myName });
        send({ type: "media", peerId, cam: camRef.current, mic: micRef.current });
        return;
      }
      const pc = ensurePeer();
      const polite = isPolitePeer(myRole, peerId, remotePeerRef.current?.role, remotePeerRef.current?.peerId);
      try {
        if (msg.type === "offer") {
          const collision = makingOfferRef.current || pc.signalingState !== "stable";
          ignoreOfferRef.current = !polite && collision;
          if (ignoreOfferRef.current) return;
          await pc.setRemoteDescription(msg.sdp);
          await iceQueueRef.current.flush((c) => pc.addIceCandidate(c).catch(() => {}));
          await pc.setLocalDescription();
          if (pc.localDescription) send({ type: "answer", peerId, sdp: pc.localDescription.toJSON() });
        } else if (msg.type === "answer") {
          if (pc.signalingState === "have-local-offer") {
            await pc.setRemoteDescription(msg.sdp);
            await iceQueueRef.current.flush((c) => pc.addIceCandidate(c).catch(() => {}));
          }
        } else if (msg.type === "ice") {
          await iceQueueRef.current.add(msg.candidate, (c) => pc.addIceCandidate(c).catch(() => {}));
        }
      } catch { /* sinal fora de ordem: a próxima negociação corrige */ }
    }

    async function startMedia() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        if (disposed || endedRef.current) { stream.getTracks().forEach((tr) => tr.stop()); return; }
        streamRef.current = stream;
        camRef.current = true;
        micRef.current = true;
        setCam(true);
        setMic(true);
        setMediaError("");
        if (localVideoRef.current) localVideoRef.current.srcObject = stream;
      } catch {
        if (!disposed) setMediaError("Câmera/microfone não autorizados. Você ainda vê e ouve o outro participante; use “Ligar câmera” para tentar de novo.");
      }
    }

    async function connectSupabase() {
      const sb = getSupabase();
      if (!sb) { setMediaError("Configuração do servidor incompleta. Recarregue a página."); return; }
      // Canal privado exige o token da sessão no Realtime (RLS de participante).
      const { data } = await sb.auth.getSession();
      if (data.session?.access_token) sb.realtime.setAuth(data.session.access_token);
      const open = (isPrivate: boolean) => new Promise<boolean>((resolve) => {
        const channel = sb.channel(callChannelName(id), {
          config: { private: isPrivate, broadcast: { self: false }, presence: { key: peerId } },
        });
        let settled = false;
        channel
          .on("broadcast", { event: "signal" }, ({ payload }) => { void handleSignal(payload); })
          .on("presence", { event: "join" }, () => {
            send({ type: "hello", peerId, role: myRole, name: myName });
          })
          .subscribe((channelStatus) => {
            if (channelStatus === "SUBSCRIBED") {
              sendRef.current = (msg) => { void channel.send({ type: "broadcast", event: "signal", payload: msg }); };
              cleanupChannel = () => { sendRef.current = null; void sb.removeChannel(channel); };
              void channel.track({ role: myRole, name: myName });
              send({ type: "hello", peerId, role: myRole, name: myName });
              if (!settled) { settled = true; resolve(true); }
            } else if (channelStatus === "CHANNEL_ERROR" || channelStatus === "TIMED_OUT") {
              void sb.removeChannel(channel);
              if (!settled) { settled = true; resolve(false); }
            }
          });
        setTimeout(() => { if (!settled) { settled = true; resolve(false); } }, 8000);
      });
      const okPrivate = await open(true);
      if (!okPrivate && !disposed) {
        // Migration de canal privado ainda não aplicada: canal pelo UUID da
        // consulta (não adivinhável), só com sinalização e chat.
        const okPublic = await open(false);
        if (!okPublic && !disposed) setMediaError("Não foi possível conectar à sala. Recarregue a página para tentar de novo.");
      }
    }

    void (async () => {
      await startMedia();
      if (disposed) return;
      await connectSupabase();
    })();

    const onPageHide = () => {
      // Fechar a aba/navegar: avisa o outro e libera câmera/mic na hora.
      try { send({ type: "bye", peerId }); } catch { /* página fechando */ }
      teardownMedia();
    };
    window.addEventListener("pagehide", onPageHide);

    return () => {
      disposed = true;
      window.removeEventListener("pagehide", onPageHide);
      try { send({ type: "bye", peerId }); } catch { /* canal já fechado */ }
      cleanupChannel?.();
      teardownMedia();
    };
    // A chamada nasce uma vez por consulta liberada; papel/nome são estáveis.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEnter, id]);

  async function toggleCam() {
    const stream = streamRef.current;
    const videoTrack = stream?.getVideoTracks()[0];
    if (videoTrack) {
      videoTrack.enabled = !videoTrack.enabled;
      camRef.current = videoTrack.enabled;
      setCam(videoTrack.enabled);
      sendRef.current?.({ type: "media", peerId: peerIdRef.current, cam: videoTrack.enabled, mic: micRef.current });
      return;
    }
    try {
      const fresh = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      streamRef.current = fresh;
      camRef.current = true;
      micRef.current = true;
      setCam(true);
      setMic(true);
      setMediaError("");
      if (localVideoRef.current) localVideoRef.current.srcObject = fresh;
      const pc = pcRef.current;
      if (pc) {
        for (const track of fresh.getTracks()) {
          const sender = pc.getSenders().find((s) => !s.track && s.track === null && pc.getTransceivers().some((t) => t.sender === s && t.receiver.track?.kind === track.kind));
          if (sender) await sender.replaceTrack(track);
          else pc.addTrack(track, fresh);
        }
      }
      sendRef.current?.({ type: "media", peerId: peerIdRef.current, cam: true, mic: true });
    } catch {
      setMediaError("Câmera/microfone não autorizados. Verifique a permissão do navegador e tente de novo.");
    }
  }

  function toggleMic() {
    const audioTrack = streamRef.current?.getAudioTracks()[0];
    const next = audioTrack ? !audioTrack.enabled : !mic;
    if (audioTrack) audioTrack.enabled = next;
    micRef.current = next;
    setMic(next);
    sendRef.current?.({ type: "media", peerId: peerIdRef.current, cam: camRef.current, mic: next });
  }

  function sendChat() {
    const text = draft.trim();
    if (!text) return;
    const msgId = crypto.randomUUID();
    chatIdsRef.current.add(msgId);
    setMessages((m) => [...m, { from: "Você", text, mine: true }]);
    setDraft("");
    sendRef.current?.({ type: "chat", peerId: peerIdRef.current, id: msgId, name: myName, text });
  }

  function reconnect() {
    const pc = pcRef.current;
    if (pc && pc.connectionState !== "closed") {
      setStatus("connecting");
      pc.restartIce();
    }
    sendRef.current?.({ type: "hello", peerId: peerIdRef.current, role: myRole, name: myName });
  }

  async function selectDevice(kind: "video" | "audio", deviceId: string) {
    try {
      const fresh = await navigator.mediaDevices.getUserMedia(
        kind === "video" ? { video: { deviceId: { exact: deviceId } }, audio: false }
          : { video: false, audio: { deviceId: { exact: deviceId } } });
      const track = fresh.getTracks()[0];
      const old = streamRef.current;
      const oldTrack = kind === "video" ? old?.getVideoTracks()[0] : old?.getAudioTracks()[0];
      if (old && oldTrack) { old.removeTrack(oldTrack); oldTrack.stop(); old.addTrack(track); }
      else if (old) old.addTrack(track);
      else streamRef.current = fresh;
      const sender = pcRef.current?.getSenders().find((sd) => sd.track?.kind === kind);
      if (sender) await sender.replaceTrack(track);
      if (kind === "video") {
        camRef.current = true; setCam(true);
        if (localVideoRef.current && streamRef.current) localVideoRef.current.srcObject = streamRef.current;
      } else { micRef.current = true; setMic(true); }
      setMediaError("");
    } catch {
      setMediaError("Não foi possível trocar o aparelho. Verifique a permissão do navegador.");
    }
  }

  function end() {
    // Avisa o outro lado antes de sair; ele também libera câmera/mic.
    sendRef.current?.({ type: "end", peerId: peerIdRef.current, name: myName });
    if (apt) {
      // Só o médico responsável finaliza no banco; paciente apenas sai.
      finishConsultation(apt.id).catch(() => {});
    }
    // Pequena espera para o aviso sair antes de fechar o canal.
    setTimeout(finishLocally, 350);
  }

  if (remoteLoading) return <p className="py-16 text-center text-slate-500">Carregando sua consulta…</p>;
  if (!apt) return <p className="py-16 text-center text-slate-500">Consulta não encontrada ou sem acesso. <Link className="text-brand font-semibold" href={state.user?.role === "professional" ? "/profissional" : "/paciente"}>Voltar ao painel</Link></p>;
  if (!isPaymentCleared(apt.paymentStatus)) return (
    <p className="py-16 text-center text-slate-500">Consulta aguardando pagamento. <Link className="text-brand font-semibold" href="/paciente">Minhas consultas</Link></p>
  );
  if (apt.kind === "urgent" && apt.status === "waiting") return (
    <p className="py-16 text-center text-slate-500">Aguardando o médico aceitar sua consulta. <Link className="text-brand font-semibold" href={`/sala-de-espera?consulta=${apt.id}`}>Voltar à sala de espera</Link></p>
  );
  if (ended) return (
    <div className="max-w-lg mx-auto py-16 text-center"><div className="card !p-10">
      <p className="text-brand"><Icon name="heart" className="size-16" /></p>
      <h1 className="text-2xl font-extrabold mt-4">Consulta encerrada</h1>
      <p className="text-slate-600 mt-2">Câmera e microfone foram desligados neste aparelho. Obrigado por usar o Connect Med.</p>
      <div className="flex gap-3 justify-center mt-7">
        <Link href={myRole === "professional" ? "/profissional" : "/paciente"} className="btn">Voltar ao painel</Link>
        <Link href="/agendar" className="btn-ghost">Agendar retorno</Link>
      </div>
    </div></div>
  );

  const initials = remoteName.replace(/^(Dra?\.?|)\s*/i, "").split(" ").map((w) => w[0]).slice(0, 2).join("");
  const videoBox = (
    <div className="relative rounded-3xl overflow-hidden bg-[#041e42] aspect-video grid place-items-center">
      {/* Outro participante (vídeo remoto real) */}
      <video ref={remoteVideoRef} autoPlay playsInline
        className={`absolute inset-0 size-full object-cover ${remoteCam ? "" : "hidden"}`} />
      {!remoteCam && (
        <div className="text-center text-white px-4 pb-8 sm:pb-0">
          <span className="grid place-items-center size-20 sm:size-24 mx-auto rounded-full bg-brand text-2xl sm:text-3xl font-display font-extrabold">{initials}</span>
          <p className="font-semibold mt-3">{remoteName}</p>
          <p className="text-xs sm:text-sm text-pink-200">{status === "connected" ? "Câmera do outro participante desligada" : callStatusLabel(status)}</p>
        </div>
      )}
      {/* Sua câmera (picture-in-picture) */}
      <div className="absolute bottom-3 right-3 sm:bottom-4 sm:right-4 w-24 sm:w-36 md:w-44 aspect-video rounded-2xl overflow-hidden bg-[#041e42] border-2 border-white/30 grid place-items-center shadow-lg">
        <video ref={localVideoRef} autoPlay muted playsInline className={`size-full object-cover ${cam ? "" : "hidden"}`} />
        {!cam && <span className="text-white"><Icon name="user" className="size-6 sm:size-8" /></span>}
      </div>
      <span className="absolute top-3 left-3 sm:top-4 sm:left-4 chip !bg-emerald-500 !text-white"><span aria-hidden className="mr-1.5 inline-block size-2 rounded-full bg-current align-middle" />Ao vivo</span>
    </div>
  );

  const callControls = (
    <div className="flex flex-wrap justify-center gap-2.5 sm:gap-3">
      <button className="btn-ghost !py-2.5 !px-4 sm:!px-6 text-sm" onClick={toggleMic}>{mic ? "Mudo" : "Ligar microfone"}</button>
      <button className="btn-ghost !py-2.5 !px-4 sm:!px-6 text-sm" onClick={toggleCam}>{cam ? "Desligar câmera" : "Ligar câmera"}</button>
      <button className="btn !py-2.5 !px-4 sm:!px-6 text-sm !bg-red-600 hover:!bg-red-700" onClick={end}>Encerrar consulta</button>
    </div>
  );

  return (
    <div className="py-2 sm:py-3 lg:w-[min(calc(100vw-3rem),1680px)] lg:relative lg:left-1/2 lg:-translate-x-1/2">
      <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
        <h1 className="text-lg md:text-xl font-extrabold">
          {myRole === "professional"
            ? specialtyById(apt.specialtyId)?.name
            : `${specialtyById(apt.specialtyId)?.name} · ${profName}`}
        </h1>
        <span className="chip"><span aria-hidden className="mr-1.5 inline-block size-2 rounded-full bg-current align-middle" />{String(Math.floor(seconds / 60)).padStart(2, "0")}:{String(seconds % 60).padStart(2, "0")}</span>
        <span className="chip !bg-white border border-[#fbd4da]">Conexão segura</span>
        <span className="chip !bg-white border border-[#fbd4da]">{callStatusLabel(status)}</span>
      </div>
      {mediaError && <p className="mt-2.5 text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-2xl px-4 py-2.5">{mediaError}</p>}

      {myRole === "professional" ? (
        <div className="grid lg:grid-cols-12 gap-4 xl:gap-6 mt-2.5 items-start">
          {/* Esquerda: vídeo fixo no topo + controles + chat logo abaixo */}
          <div className="lg:col-span-7 xl:col-span-8 lg:sticky lg:top-4 flex flex-col gap-3 sm:gap-4 min-w-0">
            <div className="max-lg:sticky max-lg:top-2 max-lg:z-30 rounded-3xl max-lg:shadow-xl">
              {videoBox}
            </div>
            {callControls}
            <p className="text-xs text-slate-500 text-center -mt-1">
              Motivo informado: {apt.reason}. A gravação só ocorre com consentimento, conforme a LGPD.
            </p>
            {chatOpen ? (
              <aside className="card !p-3.5 sm:!p-4 !bg-white border border-[#e5e7eb] flex flex-col h-60 sm:h-64">
                <div className="flex items-center justify-between mb-2 shrink-0">
                  <strong className="text-sm flex items-center gap-1.5"><Icon name="chat" className="size-4 text-brand" /> Chat da consulta</strong>
                  <button
                    type="button"
                    onClick={() => toggleChat(false)}
                    className="inline-flex items-center gap-1 rounded-full bg-slate-100 hover:bg-[#fff2f5] text-slate-700 px-2.5 py-1 text-xs font-semibold transition"
                    aria-label="Fechar chat"
                  >
                    <Icon name="x" className="size-3.5" />
                    Fechar chat
                  </button>
                </div>
                <div className="flex-1 overflow-auto grid gap-2.5 content-start pr-1">
                  {messages.map((m, i) => (
                    <div key={i} className={`rounded-2xl px-3.5 py-2.5 text-sm max-w-[85%] ${m.mine ? "bg-brand text-white justify-self-end" : "bg-brand-soft"}`}>
                      <strong className="block text-xs opacity-80">{m.from}</strong>{m.text}
                    </div>
                  ))}
                </div>
                <div className="flex gap-2 mt-2.5 shrink-0">
                  <input className="input !py-2" value={draft} onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && sendChat()} placeholder="Escreva uma mensagem ao paciente…" />
                  <button className="btn !px-4 !py-2" onClick={sendChat} aria-label="Enviar"><Icon name="send" className="size-4" /></button>
                </div>
              </aside>
            ) : (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => toggleChat(true)}
                  className="btn-ghost !bg-white border border-[#e5e7eb] !py-2.5 !px-5 text-sm inline-flex items-center gap-2 shadow-sm"
                >
                  <Icon name="chat" className="size-4 text-brand" />
                  Abrir chat
                </button>
              </div>
            )}
          </div>

          {/* Direita: prontuário SOAP com IA + prescrição e exames ao lado do vídeo */}
          <section className="lg:col-span-5 xl:col-span-4 card !p-4 sm:!p-5 !bg-white border border-[#e5e7eb] lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2.5rem)] lg:overflow-y-auto min-w-0">
            <SoapNotesPanel
              appointmentId={apt.id}
              patientId={"patientId" in apt ? (apt.patientId as string | undefined) : undefined}
              specialtyName={specialtyById(apt.specialtyId)?.name}
              reason={apt.reason}
              authorName={myName}
            />
            <PrescriptionPanel
              appointmentId={apt.id}
              appointmentStatus={apt.status}
              embedded
              onSigned={(signed) => {
                const label = signed.recipeType === "exam_request" ? "Solicitação de exames" : "Receita médica";
                const text = `${label} emitida! Abra a aba Documentos ou seu painel em "Receitas e documentos" para baixar o PDF.`;
                const msgId = crypto.randomUUID();
                chatIdsRef.current.add(msgId);
                setMessages((m) => [...m, { from: "Connect Med", text }]);
                sendRef.current?.({ type: "chat", peerId: peerIdRef.current, id: msgId, name: "Connect Med", text });
              }}
            />
          </section>
        </div>
      ) : (
        <>
          <div className="grid lg:grid-cols-3 gap-4 mt-5">
            <div className="lg:col-span-2 max-lg:sticky max-lg:top-2 max-lg:z-30 rounded-3xl max-lg:shadow-xl">{videoBox}</div>
            <PatientRoomPanel
              appointmentId={apt.id}
              professionalName={profName}
              professionalCouncil={"professionalCouncil" in apt ? (apt.professionalCouncil as string | undefined) : undefined}
              specialtyName={specialtyById(apt.specialtyId)?.name}
              reason={apt.reason}
              seconds={seconds}
              callStatus={status}
              rttMs={rttMs}
              messages={messages}
              draft={draft}
              onDraft={setDraft}
              onSendChat={sendChat}
              cam={cam}
              mic={mic}
              onToggleCam={toggleCam}
              onToggleMic={toggleMic}
              onReconnect={reconnect}
              devices={devices}
              onSelectDevice={selectDevice}
            />
          </div>
          <div className="mt-5">{callControls}</div>
          <p className="text-xs text-slate-400 text-center mt-3">Motivo informado: {apt.reason}. A gravação só ocorre com consentimento, conforme a LGPD.</p>
        </>
      )}
    </div>
  );
}
