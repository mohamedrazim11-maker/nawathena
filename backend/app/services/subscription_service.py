from abc import ABC, abstractmethod
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models.property import Property
from app.models.subscription import (
    Subscription,
    SubscriptionPlan,
    SubscriptionStatus,
)
from app.models.user import User
from app.schemas.engagement import (
    SubscriptionCheckoutIntentResponse,
    SubscriptionResponse,
    SubscriptionSummary,
)
from app.services.property_service import ensure_property_ownership, get_property_or_404

FREE_TRIAL_MONTHS = 3
FREE_TRIAL_DAYS = 90
STANDARD_MONTHLY_PRICE_LKR = Decimal("200.00")
DAYS_PER_BILLING_MONTH = 30


class PaymentGatewayAdapter(ABC):
    """Abstract payment gateway contract for future PayHere / Stripe integration."""

    @abstractmethod
    def create_checkout_intent(
        self,
        subscription: Subscription,
        owner: User,
    ) -> tuple[bool, str | None, str]:
        """Return (gateway_ready, checkout_url, human_message)."""


class DeferredPaymentGatewayAdapter(PaymentGatewayAdapter):
    """Placeholder adapter used until live payment gateway credentials are configured."""

    def create_checkout_intent(
        self,
        subscription: Subscription,
        owner: User,
    ) -> tuple[bool, str | None, str]:
        return (
            False,
            None,
            (
                f"Renewal recorded as pending payment (LKR {subscription.amount_lkr:.2f}) "
                f"for {owner.email}. Payment gateway integration is deferred until "
                "provider credentials are configured; an administrator can confirm "
                "activation once payment is received."
            ),
        )


def resolve_display_status(sub: Subscription) -> str:
    """Map internal plan + status to UI-facing status: trial, active, expired, pending_payment, or cancelled."""
    now = datetime.now(timezone.utc)
    ends_at = sub.ends_at
    if ends_at.tzinfo is None:
        ends_at = ends_at.replace(tzinfo=timezone.utc)

    if sub.status == SubscriptionStatus.ACTIVE and ends_at < now:
        return SubscriptionStatus.EXPIRED.value
    if (
        sub.status == SubscriptionStatus.ACTIVE
        and sub.plan_type == SubscriptionPlan.FREE_TRIAL
    ):
        return "trial"
    return sub.status.value


def serialize_subscription(sub: Subscription) -> SubscriptionResponse:
    """Serialize a Subscription ORM instance with computed display_status."""
    return SubscriptionResponse(
        id=sub.id,
        owner_id=sub.owner_id,
        property_id=sub.property_id,
        plan_type=sub.plan_type,
        status=sub.status,
        display_status=resolve_display_status(sub),  # type: ignore[arg-type]
        amount_lkr=sub.amount_lkr,
        payment_provider=sub.payment_provider,
        payment_reference=sub.payment_reference,
        starts_at=sub.starts_at,
        ends_at=sub.ends_at,
        created_at=sub.created_at,
        updated_at=sub.updated_at,
        property=sub.property,
        owner=sub.owner,
    )


def sync_expired_subscriptions(db: Session) -> int:
    """Mark any active subscriptions past their expiry date as expired."""
    now = datetime.now(timezone.utc)
    expired_rows = (
        db.execute(
            select(Subscription).where(
                Subscription.status == SubscriptionStatus.ACTIVE,
                Subscription.ends_at < now,
            )
        )
        .scalars()
        .all()
    )
    if not expired_rows:
        return 0
    for row in expired_rows:
        row.status = SubscriptionStatus.EXPIRED
        db.add(row)
    db.commit()
    return len(expired_rows)


def create_initial_trial_subscription(
    db: Session,
    *,
    owner_id: int,
    property_id: int,
) -> Subscription:
    """Grant a 3-month (90-day) free trial subscription for each newly listed property."""
    now = datetime.now(timezone.utc)
    sub = Subscription(
        owner_id=owner_id,
        property_id=property_id,
        plan_type=SubscriptionPlan.FREE_TRIAL,
        status=SubscriptionStatus.ACTIVE,
        amount_lkr=Decimal("0.00"),
        payment_provider="nawathena_free_trial",
        starts_at=now,
        ends_at=now + timedelta(days=FREE_TRIAL_DAYS),
    )
    db.add(sub)
    db.commit()
    db.refresh(sub)
    return sub


def list_owner_subscriptions(
    db: Session,
    owner_id: int,
) -> list[Subscription]:
    """Return all subscriptions (newest first) for a property owner."""
    sync_expired_subscriptions(db)
    stmt = (
        select(Subscription)
        .options(selectinload(Subscription.property), selectinload(Subscription.owner))
        .where(Subscription.owner_id == owner_id)
        .order_by(Subscription.created_at.desc(), Subscription.id.desc())
    )
    return list(db.execute(stmt).scalars().all())


def get_owner_subscription_summary(
    db: Session,
    owner_id: int,
) -> SubscriptionSummary:
    """Compute per-property subscription status counts for an owner."""
    subs = list_owner_subscriptions(db, owner_id)

    # Track the latest subscription per property for current status summary
    latest_by_property: dict[int, Subscription] = {}
    for sub in subs:
        if sub.property_id not in latest_by_property:
            latest_by_property[sub.property_id] = sub

    summary = SubscriptionSummary(
        standard_monthly_price_lkr=STANDARD_MONTHLY_PRICE_LKR,
        free_trial_months=FREE_TRIAL_MONTHS,
    )
    for sub in latest_by_property.values():
        ds = resolve_display_status(sub)
        if ds == "trial":
            summary.trial += 1
        elif ds == "active":
            summary.active += 1
        elif ds == "expired":
            summary.expired += 1
        elif ds == "pending_payment":
            summary.pending_payment += 1
        elif ds == "cancelled":
            summary.cancelled += 1
    return summary


def initiate_standard_renewal(
    db: Session,
    *,
    owner: User,
    property_id: int,
    months: int = 1,
    payment_provider: str = "manual_pending",
    gateway: PaymentGatewayAdapter | None = None,
) -> SubscriptionCheckoutIntentResponse:
    """Create a pending-payment LKR 200/month standard subscription for an owned property."""
    prop: Property = get_property_or_404(db, property_id)
    ensure_property_ownership(prop, owner)
    sync_expired_subscriptions(db)

    now = datetime.now(timezone.utc)
    active_sub = db.execute(
        select(Subscription)
        .where(
            Subscription.property_id == property_id,
            Subscription.status == SubscriptionStatus.ACTIVE,
            Subscription.ends_at >= now,
        )
        .order_by(Subscription.ends_at.desc())
    ).scalars().first()

    starts_at = active_sub.ends_at if active_sub else now
    if starts_at.tzinfo is None:
        starts_at = starts_at.replace(tzinfo=timezone.utc)
    ends_at = starts_at + timedelta(days=DAYS_PER_BILLING_MONTH * months)
    total_amount = STANDARD_MONTHLY_PRICE_LKR * Decimal(months)

    sub = Subscription(
        owner_id=owner.id,
        property_id=property_id,
        plan_type=SubscriptionPlan.STANDARD,
        status=SubscriptionStatus.PENDING_PAYMENT,
        amount_lkr=total_amount,
        payment_provider=payment_provider,
        starts_at=starts_at,
        ends_at=ends_at,
    )
    db.add(sub)
    db.commit()

    loaded = (
        db.execute(
            select(Subscription)
            .options(
                selectinload(Subscription.property),
                selectinload(Subscription.owner),
            )
            .where(Subscription.id == sub.id)
        )
        .scalars()
        .one()
    )

    adapter = gateway or DeferredPaymentGatewayAdapter()
    gateway_ready, checkout_url, message = adapter.create_checkout_intent(loaded, owner)

    return SubscriptionCheckoutIntentResponse(
        subscription=serialize_subscription(loaded),
        monthly_price_lkr=STANDARD_MONTHLY_PRICE_LKR,
        total_amount_lkr=total_amount,
        currency="LKR",
        payment_gateway_ready=gateway_ready,
        checkout_url=checkout_url,
        message=message,
    )


def cancel_owner_subscription(
    db: Session,
    *,
    owner: User,
    subscription_id: int,
) -> Subscription:
    """Cancel a pending or active subscription owned by the authenticated property owner."""
    sub = (
        db.execute(
            select(Subscription)
            .options(
                selectinload(Subscription.property),
                selectinload(Subscription.owner),
            )
            .where(Subscription.id == subscription_id)
        )
        .scalars()
        .one_or_none()
    )
    if sub is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Subscription {subscription_id} was not found.",
        )
    if sub.owner_id != owner.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only manage subscriptions for your own properties.",
        )
    if sub.status == SubscriptionStatus.EXPIRED:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Expired subscriptions cannot be cancelled.",
        )

    sub.status = SubscriptionStatus.CANCELLED
    db.add(sub)
    db.commit()
    db.refresh(sub)
    return sub


def list_all_subscriptions(
    db: Session,
    *,
    status_filter: SubscriptionStatus | None = None,
) -> list[Subscription]:
    """Admin view of all platform property subscriptions."""
    sync_expired_subscriptions(db)
    filters = []
    if status_filter is not None:
        filters.append(Subscription.status == status_filter)
    stmt = (
        select(Subscription)
        .options(selectinload(Subscription.property), selectinload(Subscription.owner))
        .where(*filters)
        .order_by(Subscription.created_at.desc(), Subscription.id.desc())
    )
    return list(db.execute(stmt).scalars().all())


def admin_update_subscription_status(
    db: Session,
    *,
    subscription_id: int,
    new_status: SubscriptionStatus,
    payment_reference: str | None = None,
) -> Subscription:
    """Admin action to activate a pending payment or expire/cancel a subscription."""
    sub = (
        db.execute(
            select(Subscription)
            .options(
                selectinload(Subscription.property),
                selectinload(Subscription.owner),
            )
            .where(Subscription.id == subscription_id)
        )
        .scalars()
        .one_or_none()
    )
    if sub is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Subscription {subscription_id} was not found.",
        )
    sub.status = new_status
    if payment_reference is not None:
        sub.payment_reference = payment_reference.strip() or None
    db.add(sub)
    db.commit()
    db.refresh(sub)
    return sub
