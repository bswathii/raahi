// Voice token helper for Agora RTC and RTM
// Uses environment variables AGORA_APP_ID and AGORA_CERTIFICATE (backend only)
import pkg from 'agora-access-token';
const { RtcTokenBuilder, RtcRole, RtmTokenBuilder } = pkg;

/**
 * Generate an Agora RTC token (publisher role) for the given channel and uid.
 * Token is valid for 1 hour.
 */
export function generateRtcToken(channel, uid) {
  const appId = process.env.AGORA_APP_ID;
  const appCertificate = process.env.AGORA_CERTIFICATE;
  if (!appId || !appCertificate) {
    throw new Error('AGORA_APP_ID and AGORA_CERTIFICATE must be set in the backend environment');
  }
  const expireTimestamp = Math.floor(Date.now() / 1000) + 3600; // 1 hour
  return RtcTokenBuilder.buildTokenWithUid(appId, appCertificate, channel, uid, RtcRole.PUBLISHER, expireTimestamp);
}

/**
 * Generate an Agora RTM token for the given uid.
 * Token is valid for 1 hour.
 */
export function generateRtmToken(uid) {
  const appId = process.env.AGORA_APP_ID;
  const appCertificate = process.env.AGORA_CERTIFICATE;
  if (!appId || !appCertificate) {
    throw new Error('AGORA_APP_ID and AGORA_CERTIFICATE must be set in the backend environment');
  }
  const expireTimestamp = Math.floor(Date.now() / 1000) + 3600; // 1 hour
  return RtmTokenBuilder.buildToken(appId, appCertificate, String(uid), expireTimestamp);
}
