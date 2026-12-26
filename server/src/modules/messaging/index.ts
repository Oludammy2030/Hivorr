/**
 * Messaging module public interface.
 *
 * Owns the `messaging` schema: context-scoped threads, participants, messages,
 * read state, private attachments, notifications, versioned templates and
 * delivery attempts.
 */
export {
  MESSAGING_AUDIT_ACTIONS,
  MESSAGING_ENCRYPTION_POSITION,
  MESSAGE_ATTACHMENT_READ_TTL_SECONDS,
  MESSAGE_ATTACHMENT_UPLOAD_TTL_SECONDS,
  MESSAGE_SEND_IDEMPOTENCY_SCOPE,
  MessagingService,
} from "./messaging.service"
export type {
  BeginAttachmentUploadInput,
  CreateThreadInput,
  MarkThreadReadInput,
  MessageInput,
  MessagingActor,
  MessagingContext,
  ReadAttachmentInput,
  SendMessageInput,
  ThreadInput,
} from "./messaging.service"
export {
  ATTACHMENT_FILE_NAME_MAX_LENGTH,
  MESSAGE_BODY_MIN_LENGTH,
  MessagingValidationError,
  attachmentContentDisposition,
  isCommerceMessageContext,
  isMessageContext,
  normaliseAttachmentFileName,
  normaliseMessageBody,
  validateAttachmentFile,
} from "./domain"
export type { AttachmentFileInput, NormalisedAttachmentFile } from "./domain"
export { resolveCommerceMessagingContextInTransaction } from "./commerce-context"
export type { CommerceMessagingContext } from "./commerce-context"
export { mapMessagingError } from "./errors"
export { NOTIFICATION_AUDIT_ACTIONS, NotificationsService } from "./notifications.service"
export type {
  ListNotificationsInput,
  MarkNotificationReadInput,
  NotificationsActor,
  NotificationsContext,
} from "./notifications.service"
export {
  COMMERCE_NOTIFICATION_RECIPIENT_ARRAY_FIELDS,
  COMMERCE_NOTIFICATION_RECIPIENT_FIELDS,
  INTERNAL_LOGISTICS_OUTBOX_EVENT_TYPES,
  MAXIMUM_NOTIFICATION_ARRAY_RECIPIENTS,
} from "./commerce-notifications"
export {
  NOTIFICATION_RECIPIENT_ARRAY_FIELDS,
  NOTIFICATION_RECIPIENT_FIELDS,
  NOTIFICATION_TEMPLATE_VARIABLES,
  NotificationDomainError,
  renderNotificationTemplate,
  resolveNotificationRecipients,
  templateVariablesFromPayload,
} from "./notifications"
export type {
  CommerceNotificationEventType,
  Ep03NotificationEventType,
  NotificationTemplateVariable,
} from "./notifications"
