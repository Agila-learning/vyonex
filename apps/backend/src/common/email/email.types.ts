export interface EmailRecipient {
  email: string;
  name?: string;
}

export interface SendEmailPayload {
  to: EmailRecipient;
  subject: string;
  htmlContent: string;
  textContent?: string;
  tags?: string[];
  idempotencyKey?: string;
  timeoutMs?: number;
}

export interface EmailDeliveryResult {
  delivered: boolean;
  provider: 'brevo' | 'noop';
  messageId?: string;
  skipped?: boolean;
  reason?: string;
}

export interface IEmailProvider {
  readonly providerName: 'brevo' | 'noop';
  sendEmail(payload: SendEmailPayload): Promise<EmailDeliveryResult>;
}
