/** SendGrid v3 /mail/send request types */

export interface SendGridEmailAddress {
  email: string;
  name?: string;
}

export interface SendGridPersonalization {
  to: SendGridEmailAddress[];
  cc?: SendGridEmailAddress[];
  bcc?: SendGridEmailAddress[];
  subject?: string;
  headers?: Record<string, string>;
  substitutions?: Record<string, string>;
  dynamic_template_data?: Record<string, unknown>;
  custom_args?: Record<string, string>;
  send_at?: number;
}

export interface SendGridContent {
  type: string;
  value: string;
}

export interface SendGridAttachment {
  content: string;
  type?: string;
  filename: string;
  disposition?: 'attachment' | 'inline';
  content_id?: string;
}

export interface SendGridASM {
  group_id: number;
  groups_to_display?: number[];
}

export interface SendGridMailSettings {
  bypass_list_management?: { enable?: boolean };
  bypass_spam_management?: { enable?: boolean };
  bypass_bounce_management?: { enable?: boolean };
  bypass_unsubscribe_management?: { enable?: boolean };
  footer?: { enable?: boolean; text?: string; html?: string };
  sandbox_mode?: { enable?: boolean };
}

export interface SendGridTrackingSettings {
  click_tracking?: { enable?: boolean; enable_text?: boolean };
  open_tracking?: { enable?: boolean; substitution_tag?: string };
  subscription_tracking?: {
    enable?: boolean;
    text?: string;
    html?: string;
    substitution_tag?: string;
  };
  ganalytics?: {
    enable?: boolean;
    utm_source?: string;
    utm_medium?: string;
    utm_campaign?: string;
    utm_term?: string;
    utm_content?: string;
  };
}

export interface SendGridMailSendRequest {
  personalizations: SendGridPersonalization[];
  from: SendGridEmailAddress;
  reply_to?: SendGridEmailAddress;
  reply_to_list?: SendGridEmailAddress[];
  subject?: string;
  content?: SendGridContent[];
  attachments?: SendGridAttachment[];
  template_id?: string;
  headers?: Record<string, string>;
  categories?: string[];
  custom_args?: Record<string, string>;
  send_at?: number;
  batch_id?: string;
  asm?: SendGridASM;
  ip_pool_name?: string;
  mail_settings?: SendGridMailSettings;
  tracking_settings?: SendGridTrackingSettings;
}

/** SendGrid API response for /mail/send — 202 with empty body on success */
export interface SendGridMailSendResponse {
  statusCode: number;
  headers?: Record<string, string>;
  messageId?: string;
}

export interface SendGridErrorResponse {
  errors: Array<{
    message: string;
    field?: string;
    help?: string;
  }>;
}
