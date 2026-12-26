-- Commerce, errand, delivery, settlement and rating notification templates
-- (EP-04-043; G0-05/D-04-12 payload minimisation, D-04-09 rating semantics,
-- D-04-06 state-neutral cancellation/refund wording, retain-and-hold interim).
--
-- Additive only: extends the notification event_type constraint and seeds
-- immutable v1 templates for every EP-04 notification event key/channel, adds
-- two worker-only security-definer read helpers (pinned template version and
-- existing notification lookup) used to preserve pinned-version rendering on
-- replay (EP-03 L-09 carry-over), and adds one narrow finance helper for
-- refund-request notification party derivation. Existing tables, forced RLS,
-- policies, grants and retention triggers are unchanged; new template rows
-- inherit the existing forced RLS and retention rules. No PII is stored in
-- template copy.

set local lock_timeout = '5s';

alter table messaging.notifications
  drop constraint notifications_event_type_check;

alter table messaging.notifications
  add constraint notifications_event_type_check check (event_type in (
    'job.application_submitted',
    'application.decided',
    'engagement.created',
    'milestone.submitted',
    'milestone.decided',
    'escrow.funded',
    'escrow.released',
    'escrow.refunded',
    'review.submitted',
    'review.revealed',
    'review.response_posted',
    'review.moderated',
    'dispute.opened',
    'dispute.updated',
    'message.received',
    'appointment.reminder',
    'market.order_placed',
    'market.order_paid',
    'market.order_accepted',
    'market.order_ready_for_dispatch',
    'market.order_dispatched',
    'market.order_delivered',
    'market.order_completed',
    'market.order_cancelled',
    'market.invoice_issued',
    'errand.draft_created',
    'errand.draft_updated',
    'errand.submitted',
    'errand.assigned',
    'errand.progressed',
    'errand.delivered',
    'errand.cancelled',
    'errand.completed',
    'logistics.dispatch_offered',
    'logistics.assignment_accepted',
    'logistics.assignment_started',
    'logistics.assignment_completed',
    'logistics.assignment_cancelled',
    'logistics.assignment_expired',
    'logistics.delivery_progressed',
    'logistics.delivery_completed',
    'escrow.split_funded',
    'escrow.split_released',
    'escrow.split_funding_denied',
    'escrow.split_release_denied',
    'escrow.split_refund_requested',
    'escrow.split_refund_rejected',
    'escrow.split_refunded',
    'escrow.split_reversed',
    'commerce.rating_submitted',
    'commerce.rating_revealed',
    'commerce.rating_response_posted',
    'commerce.rating_moderated'
  ));

comment on column messaging.notifications.event_type is
  'Outbox event type that produced this notification; covers EP-03 service events and EP-04 commerce, errand, logistics, settlement and rating events.';

insert into messaging.notification_templates (key, version, channel, subject, body_template)
values
  ('market.order_placed', 1, 'in_app', 'Order placed',
   'Your order has been placed and is awaiting payment. Open Hivorr to view the order.'),
  ('market.order_placed', 1, 'email', 'Your Hivorr order has been placed',
   E'Hello,

Your order has been placed and is awaiting payment on Hivorr.

Sign in to view the order and payment details.

- The Hivorr team'),
  ('market.order_placed', 1, 'sms', null,
   'Hivorr: your order has been placed. Open the app to view it.'),
  ('market.order_paid', 1, 'in_app', 'Order payment received',
   'Payment for your order has been received under the Hivorr order flow. Open Hivorr to view the status.'),
  ('market.order_paid', 1, 'email', 'Payment received for your Hivorr order',
   E'Hello,

Payment for your order has been received on Hivorr.

Sign in to view the order status.

- The Hivorr team'),
  ('market.order_paid', 1, 'sms', null,
   'Hivorr: payment for your order has been received. Open the app to view the status.'),
  ('market.order_accepted', 1, 'in_app', 'Order accepted',
   'The seller has accepted your order. Open Hivorr to view the fulfilment status.'),
  ('market.order_accepted', 1, 'email', 'Your Hivorr order was accepted',
   E'Hello,

The seller has accepted your order on Hivorr.

Sign in to view the fulfilment status.

- The Hivorr team'),
  ('market.order_accepted', 1, 'sms', null,
   'Hivorr: the seller accepted your order. Open the app to view the status.'),
  ('market.order_ready_for_dispatch', 1, 'in_app', 'Order ready for dispatch',
   'Your order is ready for dispatch. Open Hivorr to view the next steps.'),
  ('market.order_ready_for_dispatch', 1, 'email', 'Your Hivorr order is ready for dispatch',
   E'Hello,

Your order is ready for dispatch on Hivorr.

Sign in to view the next steps.

- The Hivorr team'),
  ('market.order_ready_for_dispatch', 1, 'sms', null,
   'Hivorr: your order is ready for dispatch. Open the app to view the next steps.'),
  ('market.order_dispatched', 1, 'in_app', 'Order dispatched',
   'A rider has been assigned and your order is on the way. Open Hivorr to track the status.'),
  ('market.order_dispatched', 1, 'email', 'Your Hivorr order has been dispatched',
   E'Hello,

A rider has been assigned and your order is on the way on Hivorr.

Sign in to track the delivery status.

- The Hivorr team'),
  ('market.order_dispatched', 1, 'sms', null,
   'Hivorr: your order has been dispatched. Open the app to track it.'),
  ('market.order_delivered', 1, 'in_app', 'Order delivered',
   'Your order has been marked delivered. Open Hivorr to view the order and confirmation options.'),
  ('market.order_delivered', 1, 'email', 'Your Hivorr order was delivered',
   E'Hello,

Your order has been marked delivered on Hivorr.

Sign in to view the order and confirmation options.

- The Hivorr team'),
  ('market.order_delivered', 1, 'sms', null,
   'Hivorr: your order was marked delivered. Open the app to view it.'),
  ('market.order_completed', 1, 'in_app', 'Order completed',
   'Your order is complete. Open Hivorr to view the order details.'),
  ('market.order_completed', 1, 'email', 'Your Hivorr order is complete',
   E'Hello,

Your order is complete on Hivorr.

Sign in to view the order details.

- The Hivorr team'),
  ('market.order_completed', 1, 'sms', null,
   'Hivorr: your order is complete. Open the app to view the details.'),
  ('market.order_cancelled', 1, 'in_app', 'Order cancelled',
   'Your order was cancelled. Open Hivorr to view the order status and any refund details recorded so far.'),
  ('market.order_cancelled', 1, 'email', 'Your Hivorr order was cancelled',
   E'Hello,

Your order was cancelled on Hivorr.

Sign in to view the current order status and any refund details recorded so far.

- The Hivorr team'),
  ('market.order_cancelled', 1, 'sms', null,
   'Hivorr: your order was cancelled. Open the app to view the status.'),
  ('market.invoice_issued', 1, 'in_app', 'Invoice issued',
   'An invoice has been issued for your order. Open Hivorr to view the invoice.'),
  ('market.invoice_issued', 1, 'email', 'An invoice was issued for your Hivorr order',
   E'Hello,

An invoice has been issued for your order on Hivorr.

Sign in to view the invoice.

- The Hivorr team'),
  ('market.invoice_issued', 1, 'sms', null,
   'Hivorr: an invoice was issued for your order. Open the app to view it.'),
  ('errand.draft_created', 1, 'in_app', 'Errand draft saved',
   'Your errand draft has been saved. Open Hivorr to continue when you are ready.'),
  ('errand.draft_created', 1, 'email', 'Your errand draft was saved',
   E'Hello,

Your errand draft has been saved on Hivorr.

Sign in to continue when you are ready.

- The Hivorr team'),
  ('errand.draft_created', 1, 'sms', null,
   'Hivorr: your errand draft was saved. Open the app to continue.'),
  ('errand.draft_updated', 1, 'in_app', 'Errand draft updated',
   'Your errand draft has been updated. Open Hivorr to review or submit it.'),
  ('errand.draft_updated', 1, 'email', 'Your errand draft was updated',
   E'Hello,

Your errand draft has been updated on Hivorr.

Sign in to review or submit it.

- The Hivorr team'),
  ('errand.draft_updated', 1, 'sms', null,
   'Hivorr: your errand draft was updated. Open the app to review it.'),
  ('errand.submitted', 1, 'in_app', 'Errand submitted',
   'Your errand request has been submitted. Open Hivorr to view its status.'),
  ('errand.submitted', 1, 'email', 'Your errand request was submitted',
   E'Hello,

Your errand request has been submitted on Hivorr.

Sign in to view its status.

- The Hivorr team'),
  ('errand.submitted', 1, 'sms', null,
   'Hivorr: your errand request was submitted. Open the app to view its status.'),
  ('errand.assigned', 1, 'in_app', 'Errand matched',
   'A provider has been assigned to this errand. Open Hivorr to view the details.'),
  ('errand.assigned', 1, 'email', 'A provider was assigned to the errand',
   E'Hello,

A provider has been assigned to this errand on Hivorr.

Sign in to view the details.

- The Hivorr team'),
  ('errand.assigned', 1, 'sms', null,
   'Hivorr: a provider was assigned to the errand. Open the app to view the details.'),
  ('errand.progressed', 1, 'in_app', 'Errand in progress',
   'The errand has progressed. Open Hivorr to view the latest status.'),
  ('errand.progressed', 1, 'email', 'The errand has a status update',
   E'Hello,

The errand has progressed on Hivorr.

Sign in to view the latest status.

- The Hivorr team'),
  ('errand.progressed', 1, 'sms', null,
   'Hivorr: the errand has a status update. Open the app to view it.'),
  ('errand.delivered', 1, 'in_app', 'Errand delivered',
   'The errand has been marked delivered. Open Hivorr to view the status and confirmation options.'),
  ('errand.delivered', 1, 'email', 'The errand was delivered',
   E'Hello,

The errand has been marked delivered on Hivorr.

Sign in to view the status and confirmation options.

- The Hivorr team'),
  ('errand.delivered', 1, 'sms', null,
   'Hivorr: the errand was marked delivered. Open the app to view it.'),
  ('errand.cancelled', 1, 'in_app', 'Errand cancelled',
   'Your errand was cancelled. Open Hivorr to view the status and any refund details recorded so far.'),
  ('errand.cancelled', 1, 'email', 'Your errand was cancelled',
   E'Hello,

Your errand was cancelled on Hivorr.

Sign in to view the current status and any refund details recorded so far.

- The Hivorr team'),
  ('errand.cancelled', 1, 'sms', null,
   'Hivorr: your errand was cancelled. Open the app to view the status.'),
  ('errand.completed', 1, 'in_app', 'Errand completed',
   'The errand is complete. Open Hivorr to view the details.'),
  ('errand.completed', 1, 'email', 'The errand is complete',
   E'Hello,

The errand is complete on Hivorr.

Sign in to view the details.

- The Hivorr team'),
  ('errand.completed', 1, 'sms', null,
   'Hivorr: the errand is complete. Open the app to view the details.'),
  ('logistics.dispatch_offered', 1, 'in_app', 'New delivery offer',
   'A delivery request matching your provider profile is available. Open Hivorr to review the offer before it expires.'),
  ('logistics.dispatch_offered', 1, 'email', 'A new delivery offer is available',
   E'Hello,

A delivery request matching your provider profile is available on Hivorr.

Sign in to review the offer before it expires.

- The Hivorr team'),
  ('logistics.dispatch_offered', 1, 'sms', null,
   'Hivorr: a new delivery offer is available. Open the app to review it.'),
  ('logistics.assignment_accepted', 1, 'in_app', 'Delivery assignment accepted',
   'A provider has accepted the delivery assignment. Open Hivorr to view the delivery status.'),
  ('logistics.assignment_accepted', 1, 'email', 'A delivery assignment was accepted',
   E'Hello,

A provider has accepted the delivery assignment on Hivorr.

Sign in to view the delivery status.

- The Hivorr team'),
  ('logistics.assignment_accepted', 1, 'sms', null,
   'Hivorr: a delivery assignment was accepted. Open the app to view the status.'),
  ('logistics.assignment_started', 1, 'in_app', 'Delivery started',
   'The delivery has started. Open Hivorr to view the current status.'),
  ('logistics.assignment_started', 1, 'email', 'Your delivery has started',
   E'Hello,

The delivery has started on Hivorr.

Sign in to view the current status.

- The Hivorr team'),
  ('logistics.assignment_started', 1, 'sms', null,
   'Hivorr: the delivery has started. Open the app to view the status.'),
  ('logistics.assignment_completed', 1, 'in_app', 'Delivery assignment completed',
   'The delivery assignment has been completed. Open Hivorr to view the delivery record.'),
  ('logistics.assignment_completed', 1, 'email', 'The delivery assignment was completed',
   E'Hello,

The delivery assignment has been completed on Hivorr.

Sign in to view the delivery record.

- The Hivorr team'),
  ('logistics.assignment_completed', 1, 'sms', null,
   'Hivorr: the delivery assignment was completed. Open the app to view the record.'),
  ('logistics.assignment_cancelled', 1, 'in_app', 'Dispatch offer cancelled',
   'A dispatch offer is no longer available. Open Hivorr to view other requests.'),
  ('logistics.assignment_cancelled', 1, 'email', 'A dispatch offer is no longer available',
   E'Hello,

A dispatch offer is no longer available on Hivorr.

Sign in to view other requests.

- The Hivorr team'),
  ('logistics.assignment_cancelled', 1, 'sms', null,
   'Hivorr: a dispatch offer is no longer available. Open the app to view other requests.'),
  ('logistics.assignment_expired', 1, 'in_app', 'Dispatch offer expired',
   'A dispatch offer expired before it was accepted. Open Hivorr to view other requests.'),
  ('logistics.assignment_expired', 1, 'email', 'A dispatch offer has expired',
   E'Hello,

A dispatch offer expired before it was accepted on Hivorr.

Sign in to view other requests.

- The Hivorr team'),
  ('logistics.assignment_expired', 1, 'sms', null,
   'Hivorr: a dispatch offer expired. Open the app to view other requests.'),
  ('logistics.delivery_progressed', 1, 'in_app', 'Delivery status updated',
   'There is a delivery status update. Open Hivorr to view the latest progress.'),
  ('logistics.delivery_progressed', 1, 'email', 'There is an update on your delivery',
   E'Hello,

There is a delivery status update on Hivorr.

Sign in to view the latest progress.

- The Hivorr team'),
  ('logistics.delivery_progressed', 1, 'sms', null,
   'Hivorr: there is a delivery status update. Open the app to view it.'),
  ('logistics.delivery_completed', 1, 'in_app', 'Delivery completed',
   'The delivery has been completed. Open Hivorr to view the details.'),
  ('logistics.delivery_completed', 1, 'email', 'The delivery has been completed',
   E'Hello,

The delivery has been completed on Hivorr.

Sign in to view the details.

- The Hivorr team'),
  ('logistics.delivery_completed', 1, 'sms', null,
   'Hivorr: the delivery has been completed. Open the app to view the details.'),
  ('escrow.split_funded', 1, 'in_app', 'Payment secured',
   'Payment for this order or errand has been received and held under the Hivorr flow. Open Hivorr to view the details.'),
  ('escrow.split_funded', 1, 'email', 'Payment secured on Hivorr',
   E'Hello,

Payment for this order or errand has been received and held under the Hivorr flow.

Sign in to view the details.

- The Hivorr team'),
  ('escrow.split_funded', 1, 'sms', null,
   'Hivorr: payment for this order or errand has been secured. Open the app to view the details.'),
  ('escrow.split_released', 1, 'in_app', 'Payment settled',
   'The recorded payment split for this order or errand has been settled. Open Hivorr to view the details.'),
  ('escrow.split_released', 1, 'email', 'Payment settled on Hivorr',
   E'Hello,

The recorded payment split for this order or errand has been settled on Hivorr.

Sign in to view the details.

- The Hivorr team'),
  ('escrow.split_released', 1, 'sms', null,
   'Hivorr: the recorded payment split has been settled. Open the app to view the details.'),
  ('escrow.split_funding_denied', 1, 'in_app', 'Payment could not be completed',
   'A payment hold for this order or errand could not be completed. Open Hivorr to view the current status.'),
  ('escrow.split_funding_denied', 1, 'email', 'Payment could not be completed on Hivorr',
   E'Hello,

A payment hold for this order or errand could not be completed on Hivorr.

Sign in to view the current status.

- The Hivorr team'),
  ('escrow.split_funding_denied', 1, 'sms', null,
   'Hivorr: a payment hold could not be completed. Open the app to view the status.'),
  ('escrow.split_release_denied', 1, 'in_app', 'Payment release not completed',
   'A payment release for this order or errand could not be completed at this time. Open Hivorr to view the current status.'),
  ('escrow.split_release_denied', 1, 'email', 'Payment release could not be completed on Hivorr',
   E'Hello,

A payment release for this order or errand could not be completed at this time on Hivorr.

Sign in to view the current status.

- The Hivorr team'),
  ('escrow.split_release_denied', 1, 'sms', null,
   'Hivorr: a payment release could not be completed. Open the app to view the status.'),
  ('escrow.split_refund_requested', 1, 'in_app', 'Refund request recorded',
   'A refund request for this order or errand has been recorded and is awaiting review. Open Hivorr to view the status.'),
  ('escrow.split_refund_requested', 1, 'email', 'A refund request was recorded on Hivorr',
   E'Hello,

A refund request for this order or errand has been recorded and is awaiting review on Hivorr.

Sign in to view the status.

- The Hivorr team'),
  ('escrow.split_refund_requested', 1, 'sms', null,
   'Hivorr: a refund request was recorded and is awaiting review. Open the app to view the status.'),
  ('escrow.split_refund_rejected', 1, 'in_app', 'Refund request update',
   'A refund request for this order or errand was rejected. Open Hivorr to view the current status.'),
  ('escrow.split_refund_rejected', 1, 'email', 'A refund request was rejected on Hivorr',
   E'Hello,

A refund request for this order or errand was rejected on Hivorr.

Sign in to view the current status.

- The Hivorr team'),
  ('escrow.split_refund_rejected', 1, 'sms', null,
   'Hivorr: a refund request was rejected. Open the app to view the status.'),
  ('escrow.split_refunded', 1, 'in_app', 'Refund recorded',
   'A refund for this order or errand has been recorded. Open Hivorr to view the details.'),
  ('escrow.split_refunded', 1, 'email', 'A refund was recorded on Hivorr',
   E'Hello,

A refund for this order or errand has been recorded on Hivorr.

Sign in to view the details.

- The Hivorr team'),
  ('escrow.split_refunded', 1, 'sms', null,
   'Hivorr: a refund has been recorded. Open the app to view the details.'),
  ('escrow.split_reversed', 1, 'in_app', 'Payment reversal recorded',
   'A reversal has been recorded for this order or errand. Open Hivorr to view the details.'),
  ('escrow.split_reversed', 1, 'email', 'A payment reversal was recorded on Hivorr',
   E'Hello,

A reversal has been recorded for this order or errand on Hivorr.

Sign in to view the details.

- The Hivorr team'),
  ('escrow.split_reversed', 1, 'sms', null,
   'Hivorr: a payment reversal has been recorded. Open the app to view the details.'),
  ('commerce.rating_submitted', 1, 'in_app', 'Rating submitted',
   'Your rating has been submitted. Ratings are revealed when the Hivorr rating window allows.'),
  ('commerce.rating_submitted', 1, 'email', 'Your rating was submitted',
   E'Hello,

Your rating has been submitted on Hivorr. Ratings are revealed when the Hivorr rating window allows.

Sign in to view your ratings.

- The Hivorr team'),
  ('commerce.rating_submitted', 1, 'sms', null,
   'Hivorr: your rating has been submitted.'),
  ('commerce.rating_revealed', 1, 'in_app', 'Rating revealed',
   'Ratings for this completed transaction are now revealed. Open Hivorr to view them.'),
  ('commerce.rating_revealed', 1, 'email', 'Ratings are now revealed',
   E'Hello,

Ratings for this completed transaction are now revealed on Hivorr.

Sign in to view them.

- The Hivorr team'),
  ('commerce.rating_revealed', 1, 'sms', null,
   'Hivorr: ratings for your completed transaction are now revealed. Open the app to view them.'),
  ('commerce.rating_response_posted', 1, 'in_app', 'Rating response posted',
   'A response has been posted to your rating. Open Hivorr to view it.'),
  ('commerce.rating_response_posted', 1, 'email', 'A response was posted to your rating',
   E'Hello,

A response has been posted to your rating on Hivorr.

Sign in to view it.

- The Hivorr team'),
  ('commerce.rating_response_posted', 1, 'sms', null,
   'Hivorr: a response was posted to your rating. Open the app to view it.'),
  ('commerce.rating_moderated', 1, 'in_app', 'Rating moderation update',
   'A rating on this completed transaction was moderated. Open Hivorr to view the current status.'),
  ('commerce.rating_moderated', 1, 'email', 'A rating was moderated on Hivorr',
   E'Hello,

A rating on this completed transaction was moderated on Hivorr.

Sign in to view the current status.

- The Hivorr team'),
  ('commerce.rating_moderated', 1, 'sms', null,
   'Hivorr: a rating was moderated. Open the app to view the status.');

create function messaging.notification_by_event_recipient(
  p_event_id uuid,
  p_recipient_account_id uuid
)
returns table (
  id uuid,
  event_id uuid,
  event_type text,
  recipient_account_id uuid,
  template_key text,
  template_version integer,
  title text,
  body text,
  read_at timestamptz,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select n.id, n.event_id, n.event_type, n.recipient_account_id, n.template_key,
         n.template_version, n.title, n.body, n.read_at, n.created_at
    from messaging.notifications n
   where n.event_id = p_event_id
     and n.recipient_account_id = p_recipient_account_id
   limit 1
$$;

comment on function messaging.notification_by_event_recipient(uuid, uuid) is
  'Returns the existing notification for one outbox event and recipient so replay can keep its pinned template version without re-rendering latest copy. Worker-only.';

revoke all on function messaging.notification_by_event_recipient(uuid, uuid) from public;
grant execute on function messaging.notification_by_event_recipient(uuid, uuid) to hivorr_worker;

create function messaging.notification_template_version(
  p_key text,
  p_version integer,
  p_channel text
)
returns table (
  key text,
  version integer,
  channel text,
  subject text,
  body_template text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select t.key, t.version, t.channel, t.subject, t.body_template, t.created_at
    from messaging.notification_templates t
   where t.key = p_key
     and t.version = p_version
     and t.channel = p_channel
   limit 1
$$;

comment on function messaging.notification_template_version(text, integer, text) is
  'Returns the exact pinned template version for one key and channel; replay rendering never falls forward to a newer version. Worker-only.';

revoke all on function messaging.notification_template_version(text, integer, text) from public;
grant execute on function messaging.notification_template_version(text, integer, text) to hivorr_worker;

create function finance.split_settlement_notification_parties(
  p_settlement_id uuid
)
returns table (
  buyer_account_id uuid,
  seller_account_id uuid,
  rider_account_id uuid
)
language sql
stable
security definer
set search_path = ''
as $$
  select ss.buyer_account_id, ss.seller_account_id, ss.rider_account_id
    from finance.split_settlements ss
   where ss.id = p_settlement_id
     and (
       ss.buyer_account_id = platform.current_account_id()
       or ss.seller_account_id = platform.current_account_id()
       or ss.rider_account_id = platform.current_account_id()
       or (
         platform.current_user_id() is not null
         and admin.actor_holds_platform_permission(
           platform.current_user_id(),
           'admin.dispute.resolve'
         )
       )
     )
   limit 1
$$;

comment on function finance.split_settlement_notification_parties(uuid) is
  'Narrow security-definer lookup of the buyer, seller and rider account ids recorded on one split settlement for notification recipient derivation. Visible only to a recorded settlement party or an actor holding admin.dispute.resolve.';

revoke all on function finance.split_settlement_notification_parties(uuid) from public;
grant execute on function finance.split_settlement_notification_parties(uuid) to hivorr_api;
