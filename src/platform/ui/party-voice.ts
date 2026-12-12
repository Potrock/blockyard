import type { VoiceState } from '../community';
import { h } from './dom';

interface Peer {
  connection: RTCPeerConnection;
  audio: HTMLAudioElement;
}
type Request = <T>(action: string, fields?: object) => Promise<T>;

/** Direct audio between consenting friends. Signaling expires unless both sides poll. */
export class PartyVoice {
  private iceServers?: RTCIceServer[];
  private peers = new Map<string, Peer>();
  private stream?: MediaStream;
  private timer?: number;
  private badge = h('div.party-mic');
  private status = h('span');
  private generation = 0;
  get active() {
    return !!this.stream;
  }
  constructor(
    private request: Request,
    private id: string,
    private changed: (issue?: string) => void,
  ) {
    window.addEventListener('pagehide', () => this.stop());
  }
  async start() {
    if (this.active) return;
    if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection)
      throw Error('Voice requires a secure browser with microphone support.');
    const generation = ++this.generation;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
    if (generation !== this.generation) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    this.stream = stream;
    const track = stream.getAudioTracks()[0];
    track.onended = () => this.stop();
    const mute = h(
      'button',
      {
        onclick: () => {
          track.enabled = !track.enabled;
          mute.textContent = track.enabled ? 'Mute' : 'Unmute';
        },
      },
      'Mute',
    );
    this.status.textContent = 'Connecting';
    this.badge.replaceChildren(this.status, mute, h('button', { onclick: () => this.stop() }, 'Leave voice'));
    document.body.append(this.badge);
    this.changed();
    void this.poll(generation);
  }
  stop(message?: string) {
    this.generation++;
    if (!this.stream) return;
    clearTimeout(this.timer);
    this.stream.getTracks().forEach((t) => t.stop());
    this.stream = undefined;
    this.iceServers = undefined;
    for (const id of this.peers.keys()) this.drop(id);
    this.badge.remove();
    void this.request('hangup').catch(() => {});
    this.changed(message);
  }
  private drop(id: string) {
    const peer = this.peers.get(id);
    if (peer) {
      peer.connection.close();
      peer.audio.pause();
      peer.audio.srcObject = null;
      peer.audio.remove();
    }
    this.peers.delete(id);
  }
  private peer(id: string) {
    const connection = new RTCPeerConnection({ iceServers: this.iceServers });
    connection.onconnectionstatechange = () => {
      if (connection.connectionState === 'failed' && this.peers.get(id)?.connection === connection) {
        this.drop(id);
        this.status.textContent = 'Could not connect · retrying';
      }
    };
    const audio = h<'audio'>('audio', { autoplay: true });
    connection.ontrack = (e) => {
      audio.srcObject = e.streams[0];
      void audio.play().catch(() => {
        this.status.textContent = 'Enable audio playback';
      });
    };
    for (const t of this.stream!.getAudioTracks()) connection.addTrack(t, this.stream!);
    this.peers.set(id, { connection, audio });
    return connection;
  }
  private async send(id: string, pc: RTCPeerConnection) {
    await pc.setLocalDescription();
    if (pc.iceGatheringState !== 'complete')
      await new Promise<void>((done) => {
        const timer = setTimeout(done, 3000);
        pc.onicegatheringstatechange = () => {
          if (pc.iceGatheringState === 'complete') {
            clearTimeout(timer);
            done();
          }
        };
      });
    if (this.peers.get(id)?.connection === pc) await this.request('signal', { target: id, description: pc.localDescription?.toJSON() });
  }
  private async poll(generation: number) {
    try {
      const { peers, iceServers, messages } = await this.request<VoiceState>('voice', { enabled: !this.iceServers });
      if (generation !== this.generation) return;
      if (iceServers) this.iceServers = iceServers;
      for (const id of this.peers.keys()) if (!peers.some((p) => p.id === id)) this.drop(id);
      for (const { id } of peers) {
        if (generation !== this.generation) return;
        if (this.id < id && !this.peers.has(id)) await this.send(id, this.peer(id));
      }
      for (const { from, description } of messages) {
        if (generation !== this.generation) return;
        if (description.type === 'offer' && this.id > from) {
          this.drop(from);
          const pc = this.peer(from);
          await pc.setRemoteDescription(description);
          await this.send(from, pc);
        } else if (description.type === 'answer') {
          const peer = this.peers.get(from)?.connection;
          if (peer?.signalingState === 'have-local-offer') await peer.setRemoteDescription(description);
        }
      }
      if (generation !== this.generation) return;
      const connected = [...this.peers.values()].filter((p) => p.connection.connectionState === 'connected').length;
      this.status.textContent = peers.length ? 'Voice · ' + connected + ' / ' + peers.length : 'Voice · waiting for friends';
      this.timer = window.setTimeout(() => void this.poll(generation), 1800);
    } catch {
      if (generation === this.generation) this.stop('Voice session ended. Rejoin to try again.');
    }
  }
}
