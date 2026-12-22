-- Build and populate the replacement FK graph before dropping children, then parents.
CREATE TABLE `__new_billing_customers` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`provider` text NOT NULL,
	`provider_customer_id` text NOT NULL,
	`email_snapshot` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE cascade ON DELETE restrict,
	CONSTRAINT "billing_customers_provider_check" CHECK("__new_billing_customers"."provider" in ('creem', 'stripe'))
);
--> statement-breakpoint
INSERT INTO `__new_billing_customers` (id, user_id, provider, provider_customer_id, email_snapshot, created_at, updated_at) SELECT id, user_id, provider, provider_customer_id, email_snapshot, created_at, updated_at FROM `billing_customers`;
--> statement-breakpoint
CREATE TABLE `__new_billing_prices` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`code` text NOT NULL,
	`billing_type` text NOT NULL,
	`billing_interval` text,
	`interval_count` integer,
	`amount` integer NOT NULL,
	`currency` text NOT NULL,
	`provider` text NOT NULL,
	`provider_product_id` text,
	`provider_price_id` text,
	`active` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `billing_products`(`id`) ON UPDATE cascade ON DELETE restrict,
	CONSTRAINT "billing_prices_billing_type_check" CHECK("__new_billing_prices"."billing_type" in ('one_time', 'recurring')),
	CONSTRAINT "billing_prices_interval_check" CHECK((
        ("__new_billing_prices"."billing_type" = 'one_time'
          and "__new_billing_prices"."billing_interval" is null
          and "__new_billing_prices"."interval_count" is null)
        or ("__new_billing_prices"."billing_type" = 'recurring'
          and "__new_billing_prices"."billing_interval" in ('month', 'year')
          and "__new_billing_prices"."interval_count" >= 1)
      )),
	CONSTRAINT "billing_prices_amount_check" CHECK("__new_billing_prices"."amount" > 0),
	CONSTRAINT "billing_prices_currency_check" CHECK(length("__new_billing_prices"."currency") = 3 and "__new_billing_prices"."currency" = upper("__new_billing_prices"."currency")),
	CONSTRAINT "billing_prices_provider_check" CHECK("__new_billing_prices"."provider" in ('creem', 'stripe'))
);
--> statement-breakpoint
INSERT INTO `__new_billing_prices` (id, product_id, code, billing_type, billing_interval, interval_count, amount, currency, provider, provider_product_id, provider_price_id, active, created_at, updated_at) SELECT id, product_id, code, billing_type, billing_interval, interval_count, amount, currency, provider, provider_product_id, provider_price_id, active, created_at, updated_at FROM `billing_prices`;
--> statement-breakpoint
CREATE TABLE `__new_billing_subscriptions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`product_id` text NOT NULL,
	`price_id` text NOT NULL,
	`customer_id` text NOT NULL,
	`status` text NOT NULL,
	`provider` text NOT NULL,
	`provider_subscription_id` text,
	`current_period_start` integer,
	`current_period_end` integer,
	`billing_interval` text NOT NULL,
	`interval_count` integer NOT NULL,
	`entitlement_snapshot` text NOT NULL,
	`cancel_at_period_end` integer DEFAULT false NOT NULL,
	`canceled_at` integer,
	`ended_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE cascade ON DELETE restrict,
	FOREIGN KEY (`product_id`) REFERENCES `billing_products`(`id`) ON UPDATE cascade ON DELETE restrict,
	FOREIGN KEY (`price_id`) REFERENCES `__new_billing_prices`(`id`) ON UPDATE cascade ON DELETE restrict,
	FOREIGN KEY (`customer_id`) REFERENCES `__new_billing_customers`(`id`) ON UPDATE cascade ON DELETE restrict,
	CONSTRAINT "billing_subscriptions_status_check" CHECK("__new_billing_subscriptions"."status" in ('pending', 'trialing', 'active', 'past_due', 'paused', 'canceled', 'expired')),
	CONSTRAINT "billing_subscriptions_provider_check" CHECK("__new_billing_subscriptions"."provider" in ('creem', 'stripe')),
	CONSTRAINT "billing_subscriptions_interval_check" CHECK("__new_billing_subscriptions"."billing_interval" in ('month', 'year') and "__new_billing_subscriptions"."interval_count" >= 1),
	CONSTRAINT "billing_subscriptions_period_check" CHECK((
        "__new_billing_subscriptions"."current_period_start" is null
        or "__new_billing_subscriptions"."current_period_end" is null
        or "__new_billing_subscriptions"."current_period_end" > "__new_billing_subscriptions"."current_period_start"
      ))
);
--> statement-breakpoint
INSERT INTO `__new_billing_subscriptions` (id, user_id, product_id, price_id, customer_id, status, provider, provider_subscription_id, current_period_start, current_period_end, billing_interval, interval_count, entitlement_snapshot, cancel_at_period_end, canceled_at, ended_at, created_at, updated_at) SELECT id, user_id, product_id, price_id, customer_id, status, provider, provider_subscription_id, current_period_start, current_period_end, billing_interval, interval_count, entitlement_snapshot, cancel_at_period_end, canceled_at, ended_at, created_at, updated_at FROM `billing_subscriptions`;
--> statement-breakpoint
CREATE TABLE `__new_billing_orders` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`product_id` text NOT NULL,
	`price_id` text NOT NULL,
	`customer_id` text,
	`subscription_id` text,
	`status` text NOT NULL,
	`amount` integer NOT NULL,
	`currency` text NOT NULL,
	`provider_paid_amount` integer,
	`refund_version` integer DEFAULT 0 NOT NULL,
	`product_name_snapshot` text NOT NULL,
	`price_code_snapshot` text NOT NULL,
	`entitlement_snapshot` text NOT NULL,
	`provider` text NOT NULL,
	`provider_checkout_id` text,
	`provider_checkout_url` text,
	`provider_order_id` text,
	`checkout_idempotency_key` text,
	`failure_code` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`paid_at` integer,
	`failed_at` integer,
	`expired_at` integer,
	`refunded_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE cascade ON DELETE restrict,
	FOREIGN KEY (`product_id`) REFERENCES `billing_products`(`id`) ON UPDATE cascade ON DELETE restrict,
	FOREIGN KEY (`price_id`) REFERENCES `__new_billing_prices`(`id`) ON UPDATE cascade ON DELETE restrict,
	FOREIGN KEY (`customer_id`) REFERENCES `__new_billing_customers`(`id`) ON UPDATE cascade ON DELETE restrict,
	FOREIGN KEY (`subscription_id`) REFERENCES `__new_billing_subscriptions`(`id`) ON UPDATE cascade ON DELETE restrict,
	CONSTRAINT "billing_orders_status_check" CHECK("__new_billing_orders"."status" in ('pending', 'paid', 'failed', 'expired', 'refunded', 'partially_refunded')),
	CONSTRAINT "billing_orders_amount_check" CHECK("__new_billing_orders"."amount" > 0),
	CONSTRAINT "billing_orders_provider_paid_amount_check" CHECK("__new_billing_orders"."provider_paid_amount" is null or "__new_billing_orders"."provider_paid_amount" > 0),
	CONSTRAINT "billing_orders_refund_version_check" CHECK("__new_billing_orders"."refund_version" >= 0),
	CONSTRAINT "billing_orders_currency_check" CHECK(length("__new_billing_orders"."currency") = 3 and "__new_billing_orders"."currency" = upper("__new_billing_orders"."currency")),
	CONSTRAINT "billing_orders_provider_check" CHECK("__new_billing_orders"."provider" in ('creem', 'stripe'))
);
--> statement-breakpoint
INSERT INTO `__new_billing_orders` (id, user_id, product_id, price_id, customer_id, subscription_id, status, amount, currency, provider_paid_amount, refund_version, product_name_snapshot, price_code_snapshot, entitlement_snapshot, provider, provider_checkout_id, provider_checkout_url, provider_order_id, checkout_idempotency_key, failure_code, created_at, updated_at, paid_at, failed_at, expired_at, refunded_at) SELECT id, user_id, product_id, price_id, customer_id, subscription_id, status, amount, currency, provider_paid_amount, refund_version, product_name_snapshot, price_code_snapshot, entitlement_snapshot, provider, provider_checkout_id, provider_checkout_url, provider_order_id, checkout_idempotency_key, failure_code, created_at, updated_at, paid_at, failed_at, expired_at, refunded_at FROM `billing_orders`;
--> statement-breakpoint
CREATE TABLE `__new_billing_disputes` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`provider` text NOT NULL,
	`provider_dispute_id` text NOT NULL,
	`provider_transaction_id` text,
	`status` text NOT NULL,
	`amount` integer,
	`currency` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `__new_billing_orders`(`id`) ON UPDATE cascade ON DELETE restrict,
	CONSTRAINT "billing_disputes_status_check" CHECK("__new_billing_disputes"."status" in ('opened')),
	CONSTRAINT "billing_disputes_provider_check" CHECK("__new_billing_disputes"."provider" in ('creem', 'stripe')),
	CONSTRAINT "billing_disputes_amount_check" CHECK("__new_billing_disputes"."amount" is null or "__new_billing_disputes"."amount" > 0),
	CONSTRAINT "billing_disputes_currency_check" CHECK("__new_billing_disputes"."currency" is null
        or (length("__new_billing_disputes"."currency") = 3 and "__new_billing_disputes"."currency" = upper("__new_billing_disputes"."currency")))
);
--> statement-breakpoint
INSERT INTO `__new_billing_disputes` (id, order_id, provider, provider_dispute_id, provider_transaction_id, status, amount, currency, created_at, updated_at) SELECT id, order_id, provider, provider_dispute_id, provider_transaction_id, status, amount, currency, created_at, updated_at FROM `billing_disputes`;
--> statement-breakpoint
CREATE TABLE `__new_billing_refunds` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`provider` text NOT NULL,
	`provider_refund_id` text,
	`status` text NOT NULL,
	`amount` integer NOT NULL,
	`currency` text NOT NULL,
	`reason_code` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`succeeded_at` integer,
	`failed_at` integer,
	FOREIGN KEY (`order_id`) REFERENCES `__new_billing_orders`(`id`) ON UPDATE cascade ON DELETE restrict,
	CONSTRAINT "billing_refunds_status_check" CHECK("__new_billing_refunds"."status" in ('pending', 'succeeded', 'failed', 'canceled')),
	CONSTRAINT "billing_refunds_amount_check" CHECK("__new_billing_refunds"."amount" > 0),
	CONSTRAINT "billing_refunds_currency_check" CHECK(length("__new_billing_refunds"."currency") = 3 and "__new_billing_refunds"."currency" = upper("__new_billing_refunds"."currency")),
	CONSTRAINT "billing_refunds_provider_check" CHECK("__new_billing_refunds"."provider" in ('creem', 'stripe'))
);
--> statement-breakpoint
INSERT INTO `__new_billing_refunds` (id, order_id, provider, provider_refund_id, status, amount, currency, reason_code, created_at, updated_at, succeeded_at, failed_at) SELECT id, order_id, provider, provider_refund_id, status, amount, currency, reason_code, created_at, updated_at, succeeded_at, failed_at FROM `billing_refunds`;
--> statement-breakpoint
CREATE TABLE `__new_billing_refund_credit_adjustments` (
	`id` text PRIMARY KEY NOT NULL,
	`refund_id` text NOT NULL,
	`grant_id` text NOT NULL,
	`target_quantity` integer NOT NULL,
	`applied_quantity` integer NOT NULL,
	`shortfall_quantity` integer NOT NULL,
	`entitlement_transaction_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`refund_id`) REFERENCES `__new_billing_refunds`(`id`) ON UPDATE cascade ON DELETE restrict,
	FOREIGN KEY (`grant_id`) REFERENCES `entitlement_grants`(`id`) ON UPDATE cascade ON DELETE restrict,
	FOREIGN KEY (`entitlement_transaction_id`) REFERENCES `entitlement_transactions`(`id`) ON UPDATE cascade ON DELETE restrict,
	CONSTRAINT "billing_refund_credit_adjustments_quantity_check" CHECK("__new_billing_refund_credit_adjustments"."target_quantity" >= 0
        and "__new_billing_refund_credit_adjustments"."applied_quantity" >= 0
        and "__new_billing_refund_credit_adjustments"."shortfall_quantity" >= 0
        and "__new_billing_refund_credit_adjustments"."target_quantity" = "__new_billing_refund_credit_adjustments"."applied_quantity" + "__new_billing_refund_credit_adjustments"."shortfall_quantity")
);
--> statement-breakpoint
INSERT INTO `__new_billing_refund_credit_adjustments` (id, refund_id, grant_id, target_quantity, applied_quantity, shortfall_quantity, entitlement_transaction_id, created_at, updated_at) SELECT id, refund_id, grant_id, target_quantity, applied_quantity, shortfall_quantity, entitlement_transaction_id, created_at, updated_at FROM `billing_refund_credit_adjustments`;
--> statement-breakpoint
CREATE TABLE `__new_billing_webhook_events` (
	`id` text PRIMARY KEY NOT NULL,
	`provider` text NOT NULL,
	`provider_event_id` text NOT NULL,
	`event_type` text NOT NULL,
	`status` text NOT NULL,
	`payload_hash` text NOT NULL,
	`attempt_count` integer DEFAULT 0 NOT NULL,
	`error_code` text,
	`created_at` integer NOT NULL,
	`processed_at` integer,
	`updated_at` integer NOT NULL,
	CONSTRAINT "billing_webhook_events_provider_check" CHECK("__new_billing_webhook_events"."provider" in ('creem', 'stripe')),
	CONSTRAINT "billing_webhook_events_status_check" CHECK("__new_billing_webhook_events"."status" in ('received', 'processing', 'processed', 'failed')),
	CONSTRAINT "billing_webhook_events_attempt_count_check" CHECK("__new_billing_webhook_events"."attempt_count" >= 0)
);
--> statement-breakpoint
INSERT INTO `__new_billing_webhook_events` (id, provider, provider_event_id, event_type, status, payload_hash, attempt_count, error_code, created_at, processed_at, updated_at) SELECT id, provider, provider_event_id, event_type, status, payload_hash, attempt_count, error_code, created_at, processed_at, updated_at FROM `billing_webhook_events`;
--> statement-breakpoint
DROP TABLE `billing_webhook_events`;
--> statement-breakpoint
DROP TABLE `billing_refund_credit_adjustments`;
--> statement-breakpoint
DROP TABLE `billing_refunds`;
--> statement-breakpoint
DROP TABLE `billing_disputes`;
--> statement-breakpoint
DROP TABLE `billing_orders`;
--> statement-breakpoint
DROP TABLE `billing_subscriptions`;
--> statement-breakpoint
DROP TABLE `billing_prices`;
--> statement-breakpoint
DROP TABLE `billing_customers`;
--> statement-breakpoint
ALTER TABLE `__new_billing_customers` RENAME TO `billing_customers`;
--> statement-breakpoint
ALTER TABLE `__new_billing_prices` RENAME TO `billing_prices`;
--> statement-breakpoint
ALTER TABLE `__new_billing_subscriptions` RENAME TO `billing_subscriptions`;
--> statement-breakpoint
ALTER TABLE `__new_billing_orders` RENAME TO `billing_orders`;
--> statement-breakpoint
ALTER TABLE `__new_billing_disputes` RENAME TO `billing_disputes`;
--> statement-breakpoint
ALTER TABLE `__new_billing_refunds` RENAME TO `billing_refunds`;
--> statement-breakpoint
ALTER TABLE `__new_billing_refund_credit_adjustments` RENAME TO `billing_refund_credit_adjustments`;
--> statement-breakpoint
ALTER TABLE `__new_billing_webhook_events` RENAME TO `billing_webhook_events`;
--> statement-breakpoint
CREATE UNIQUE INDEX `billing_customers_user_provider_unique` ON `billing_customers` (`user_id`,`provider`);
--> statement-breakpoint
CREATE UNIQUE INDEX `billing_customers_provider_customer_id_unique` ON `billing_customers` (`provider`,`provider_customer_id`);
--> statement-breakpoint
CREATE INDEX `billing_customers_user_id_idx` ON `billing_customers` (`user_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `billing_prices_code_unique` ON `billing_prices` (`code`);
--> statement-breakpoint
CREATE UNIQUE INDEX `billing_prices_provider_price_id_unique` ON `billing_prices` (`provider`,`provider_price_id`) WHERE "billing_prices"."provider_price_id" is not null;
--> statement-breakpoint
CREATE INDEX `billing_prices_product_id_idx` ON `billing_prices` (`product_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `billing_subscriptions_provider_subscription_id_unique` ON `billing_subscriptions` (`provider`,`provider_subscription_id`) WHERE "billing_subscriptions"."provider_subscription_id" is not null;
--> statement-breakpoint
CREATE INDEX `billing_subscriptions_user_id_idx` ON `billing_subscriptions` (`user_id`);
--> statement-breakpoint
CREATE INDEX `billing_subscriptions_product_id_idx` ON `billing_subscriptions` (`product_id`);
--> statement-breakpoint
CREATE INDEX `billing_subscriptions_price_id_idx` ON `billing_subscriptions` (`price_id`);
--> statement-breakpoint
CREATE INDEX `billing_subscriptions_customer_id_idx` ON `billing_subscriptions` (`customer_id`);
--> statement-breakpoint
CREATE INDEX `billing_subscriptions_status_idx` ON `billing_subscriptions` (`status`);
--> statement-breakpoint
CREATE UNIQUE INDEX `billing_orders_provider_checkout_id_unique` ON `billing_orders` (`provider`,`provider_checkout_id`) WHERE "billing_orders"."provider_checkout_id" is not null;
--> statement-breakpoint
CREATE UNIQUE INDEX `billing_orders_provider_order_id_unique` ON `billing_orders` (`provider`,`provider_order_id`) WHERE "billing_orders"."provider_order_id" is not null;
--> statement-breakpoint
CREATE UNIQUE INDEX `billing_orders_user_checkout_idempotency_key_unique` ON `billing_orders` (`user_id`,`checkout_idempotency_key`) WHERE "billing_orders"."checkout_idempotency_key" is not null;
--> statement-breakpoint
CREATE INDEX `billing_orders_user_id_idx` ON `billing_orders` (`user_id`);
--> statement-breakpoint
CREATE INDEX `billing_orders_product_id_idx` ON `billing_orders` (`product_id`);
--> statement-breakpoint
CREATE INDEX `billing_orders_price_id_idx` ON `billing_orders` (`price_id`);
--> statement-breakpoint
CREATE INDEX `billing_orders_customer_id_idx` ON `billing_orders` (`customer_id`);
--> statement-breakpoint
CREATE INDEX `billing_orders_subscription_id_idx` ON `billing_orders` (`subscription_id`);
--> statement-breakpoint
CREATE INDEX `billing_orders_status_idx` ON `billing_orders` (`status`);
--> statement-breakpoint
CREATE UNIQUE INDEX `billing_disputes_provider_dispute_id_unique` ON `billing_disputes` (`provider`,`provider_dispute_id`);
--> statement-breakpoint
CREATE INDEX `billing_disputes_order_id_idx` ON `billing_disputes` (`order_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `billing_refunds_provider_refund_id_unique` ON `billing_refunds` (`provider`,`provider_refund_id`) WHERE "billing_refunds"."provider_refund_id" is not null;
--> statement-breakpoint
CREATE INDEX `billing_refunds_order_id_idx` ON `billing_refunds` (`order_id`);
--> statement-breakpoint
CREATE INDEX `billing_refunds_status_idx` ON `billing_refunds` (`status`);
--> statement-breakpoint
CREATE UNIQUE INDEX `billing_refund_credit_adjustments_refund_grant_unique` ON `billing_refund_credit_adjustments` (`refund_id`,`grant_id`);
--> statement-breakpoint
CREATE INDEX `billing_refund_credit_adjustments_refund_id_idx` ON `billing_refund_credit_adjustments` (`refund_id`);
--> statement-breakpoint
CREATE INDEX `billing_refund_credit_adjustments_grant_id_idx` ON `billing_refund_credit_adjustments` (`grant_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `billing_webhook_events_provider_event_id_unique` ON `billing_webhook_events` (`provider`,`provider_event_id`);
--> statement-breakpoint
CREATE INDEX `billing_webhook_events_status_idx` ON `billing_webhook_events` (`status`);
