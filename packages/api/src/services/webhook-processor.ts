import type { SendGridWebhookEvent, StoredWebhookEvent, INotificationStore } from '@notification-service/shared';
import { CUSTOM_ARG_SEND_ID } from '@notification-service/shared';
import { generateEventId } from '../utils/id-generator.js';

export class WebhookProcessor {
  constructor(private store: INotificationStore) {}

  async processEvents(events: SendGridWebhookEvent[]): Promise<void> {
    for (const event of events) {
      const sendId = event[CUSTOM_ARG_SEND_ID] as string | undefined;

      const stored: StoredWebhookEvent = {
        id: generateEventId(),
        sendId,
        event,
        receivedAt: new Date().toISOString(),
      };

      await this.store.logEvent(stored);
    }
  }
}
