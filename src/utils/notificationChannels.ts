/**
 * INTERFACE DE CANAUX DE NOTIFICATION EXTERNES (SECTION 9.4)
 * ----------------------------------------------------------------------
 * Email / SMS optionnels derrière une interface dédiée, désactivés par défaut.
 * Les notifications principales passent par le bandeau in-app, la liste des notifications
 * et le rapport quotidien de réapprovisionnement.
 */

import type { PosNotification } from '../types/pos';

export interface NotificationChannelAdapter {
  readonly channelName: 'email' | 'sms';
  readonly enabled: boolean;
  send(notification: PosNotification, recipients: string[]): Promise<{ sent: boolean; reason?: string }>;
}

export class DisabledEmailNotificationChannel implements NotificationChannelAdapter {
  public readonly channelName = 'email' as const;
  public readonly enabled = false;

  public async send(
    _notification: PosNotification,
    _recipients: string[]
  ): Promise<{ sent: boolean; reason?: string }> {
    return { sent: false, reason: 'Canal Email désactivé par défaut (Section 9.4).' };
  }
}

export class DisabledSmsNotificationChannel implements NotificationChannelAdapter {
  public readonly channelName = 'sms' as const;
  public readonly enabled = false;

  public async send(
    _notification: PosNotification,
    _recipients: string[]
  ): Promise<{ sent: boolean; reason?: string }> {
    return { sent: false, reason: 'Canal SMS désactivé par défaut (Section 9.4).' };
  }
}

export class NotificationChannelDispatcher {
  private readonly channels: NotificationChannelAdapter[];

  constructor(
    channels: NotificationChannelAdapter[] = [
      new DisabledEmailNotificationChannel(),
      new DisabledSmsNotificationChannel(),
    ]
  ) {
    this.channels = channels;
  }

  public getStatus(): Array<{ channel: 'email' | 'sms'; enabled: boolean }> {
    return this.channels.map((ch) => ({
      channel: ch.channelName,
      enabled: ch.enabled,
    }));
  }

  public async dispatchOptionalExternal(
    notification: PosNotification,
    recipients: string[] = []
  ): Promise<void> {
    for (const channel of this.channels) {
      if (!channel.enabled) continue;
      try {
        await channel.send(notification, recipients);
      } catch (err) {
        console.error(`[NotificationChannel:${channel.channelName}] Erreur non-bloquante:`, err);
      }
    }
  }
}

export const defaultNotificationChannelDispatcher = new NotificationChannelDispatcher();
