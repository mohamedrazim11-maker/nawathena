from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.dependencies import require_owner
from app.database.connection import get_db
from app.models.user import User
from app.schemas.engagement import (
    SubscriptionCheckoutIntentResponse,
    SubscriptionRenewRequest,
    SubscriptionResponse,
    SubscriptionSummary,
)
from app.services.subscription_service import (
    cancel_owner_subscription,
    get_owner_subscription_summary,
    initiate_standard_renewal,
    list_owner_subscriptions,
    serialize_subscription,
)

router = APIRouter(prefix="/api/v1/subscriptions", tags=["Subscriptions"])


@router.get(
    "/mine",
    response_model=SubscriptionSummary,
    summary="Get subscription status summary for the authenticated property owner",
)
def read_my_subscription_summary(
    current_owner: User = Depends(require_owner),
    db: Session = Depends(get_db),
) -> SubscriptionSummary:
    """Return aggregated trial, active, expired, and pending payment counts."""
    return get_owner_subscription_summary(db, current_owner.id)


@router.get(
    "/history",
    response_model=list[SubscriptionResponse],
    summary="View per-property subscription history for the authenticated owner",
)
def read_my_subscription_history(
    current_owner: User = Depends(require_owner),
    db: Session = Depends(get_db),
) -> list[SubscriptionResponse]:
    """Return chronological subscription records across the owner's properties."""
    subs = list_owner_subscriptions(db, current_owner.id)
    return [serialize_subscription(sub) for sub in subs]


@router.post(
    "/renew",
    response_model=SubscriptionCheckoutIntentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Initiate standard LKR 200/month renewal for an owned property",
)
def renew_property_subscription(
    payload: SubscriptionRenewRequest,
    current_owner: User = Depends(require_owner),
    db: Session = Depends(get_db),
) -> SubscriptionCheckoutIntentResponse:
    """Create a pending-payment standard subscription ready for future gateway integration."""
    return initiate_standard_renewal(
        db,
        owner=current_owner,
        property_id=payload.property_id,
        months=payload.months,
        payment_provider=payload.payment_provider,
    )


@router.post(
    "/{subscription_id}/cancel",
    response_model=SubscriptionResponse,
    summary="Cancel a subscription owned by the authenticated owner",
)
def cancel_subscription(
    subscription_id: int,
    current_owner: User = Depends(require_owner),
    db: Session = Depends(get_db),
) -> SubscriptionResponse:
    """Cancel an active or pending-payment subscription."""
    sub = cancel_owner_subscription(
        db,
        owner=current_owner,
        subscription_id=subscription_id,
    )
    return serialize_subscription(sub)
