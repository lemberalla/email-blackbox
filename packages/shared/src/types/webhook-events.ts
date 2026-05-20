/** SendGrid Event Webhook types */

export type SendGridEventType =
  | 'processed'
  | 'dropped'
  | 'delivered'
  | 'deferred'
  | 'bounce'
  | 'open'
  | 'click'
  | 'spamreport'
  | 'unsubscribe'
  | 'group_unsubscribe'
  | 'group_resubscribe';

export interface SendGridWebhookEvent {
  email: string;
  timestamp: number;
  event: SendGridEventType;
  sg_event_id: string;
  sg_message_id?: string;
  category?: string[];
  /** Our injected send ID for correlation */
  _ns_send_id?: string;
  // Bounce/drop fields
  reason?: string;
  type?: string;
  status?: string;
  // Click fields
  url?: string;
  url_offset?: { index: number; type: string };
  // Open fields
  useragent?: string;
  ip?: string;
  // ASM fields
  asm_group_id?: number;
  // Custom args passed through
  [key: string]: unknown;
}

export interface StoredWebhookEvent {
  id: string;
  sendId?: string;
  event: SendGridWebhookEvent;
  receivedAt: string;
}
