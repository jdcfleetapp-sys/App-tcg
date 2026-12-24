-- El entitlement en RevenueCat se llama `kardexia_pro`, no `pro`.

alter table public.subscriptions alter column entitlement_id set default 'kardexia_pro';

update public.subscriptions set entitlement_id = 'kardexia_pro' where entitlement_id = 'pro';
