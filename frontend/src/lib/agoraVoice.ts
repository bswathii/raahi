import AgoraRTC, {
  type IAgoraRTCClient,
  type IAgoraRTCRemoteUser,
  type IMicrophoneAudioTrack,
} from 'agora-rtc-sdk-ng';

export type LiveVoiceConnection = 'disconnected' | 'connecting' | 'connected';

export interface LiveVoiceCallbacks {
  onConnectionChange: (state: LiveVoiceConnection) => void;
  onAgentPresentChange: (present: boolean) => void;
  onError: (message: string) => void;
}

export class WebVoiceSession {
  private client: IAgoraRTCClient | null = null;
  private localTrack: IMicrophoneAudioTrack | null = null;
  private agentUid: number | null = null;

  async join(
    params: { appId: string; channel: string; token: string; uid: number; agentUid: number },
    callbacks: LiveVoiceCallbacks,
  ): Promise<void> {
    await this.leave();
    callbacks.onConnectionChange('connecting');
    this.agentUid = params.agentUid;

    const client = AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' });
    this.client = client;

    client.on('user-published', async (user: IAgoraRTCRemoteUser, mediaType) => {
      if (mediaType !== 'audio') return;
      await client.subscribe(user, mediaType);
      user.audioTrack?.play();
      if (Number(user.uid) === this.agentUid) {
        callbacks.onAgentPresentChange(true);
      }
    });

    client.on('user-unpublished', (user: IAgoraRTCRemoteUser, mediaType) => {
      if (mediaType === 'audio' && Number(user.uid) === this.agentUid) {
        callbacks.onAgentPresentChange(false);
      }
    });

    client.on('user-left', (user: IAgoraRTCRemoteUser) => {
      if (Number(user.uid) === this.agentUid) {
        callbacks.onAgentPresentChange(false);
      }
    });

    client.on('connection-state-change', (curState) => {
      if (curState === 'CONNECTED') callbacks.onConnectionChange('connected');
      else if (curState === 'DISCONNECTED') callbacks.onConnectionChange('disconnected');
    });

    try {
      await client.join(params.appId, params.channel, params.token, params.uid);
      const micTrack = await AgoraRTC.createMicrophoneAudioTrack({
        AEC: true,
        ANS: true,
        AGC: true,
      });
      this.localTrack = micTrack;
      await client.publish([micTrack]);
      callbacks.onConnectionChange('connected');
    } catch (err) {
      await this.leave();
      const msg = err instanceof Error ? err.message : 'Unable to start live two-way voice.';
      callbacks.onError(msg);
      throw err;
    }
  }

  async setMuted(muted: boolean): Promise<void> {
    if (this.localTrack) {
      await this.localTrack.setMuted(muted);
    }
  }

  async leave(): Promise<void> {
    if (this.localTrack) {
      this.localTrack.stop();
      this.localTrack.close();
      this.localTrack = null;
    }
    if (this.client) {
      try {
        await this.client.leave();
      } catch {
        // Ignore leave errors during teardown
      }
      this.client.removeAllListeners();
      this.client = null;
    }
    this.agentUid = null;
  }
}
