from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.core.dependencies import require_admin
from app.database.connection import get_db
from app.models.inquiry import Inquiry
from app.models.property import Property, PropertyStatus
from app.models.report import PropertyReport, ReportStatus
from app.models.subscription import Subscription, SubscriptionStatus
from app.models.user import User, UserRole
from app.schemas.engagement import (
    AdminDashboardStats,
    AdminUserUpdateRequest,
    PropertyModerationRequest,
    PropertyReportResponse,
    PropertyReportUpdateRequest,
    SubscriptionResponse,
    SubscriptionStatusUpdateRequest,
)
from app.schemas.property import PropertyResponse
from app.schemas.property import PropertyAvailabilityUpdateRequest
from app.schemas.user import AdminUserCreateRequest, UserResponse
from app.services.auth_service import create_user_by_admin
from app.services.property_service import get_property_or_404
from app.services.subscription_service import (
    admin_update_subscription_status,
    list_all_subscriptions,
    resolve_display_status,
    serialize_subscription,
    sync_expired_subscriptions,
)

router = APIRouter(prefix="/api/v1/admin", tags=["Admin"])


@router.get(
    "/overview",
    summary="Administrator role verification endpoint",
)
def admin_overview(
    current_admin: User = Depends(require_admin),
) -> dict[str, str]:
    """Verify administrator role access."""
    return {
        "message": f"Admin console ready for {current_admin.full_name}.",
        "role": current_admin.role.value,
    }


@router.get(
    "/stats",
    response_model=AdminDashboardStats,
    summary="Platform-wide statistics for Administrator Dashboard",
)
def read_admin_stats(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminDashboardStats:
    """Return user, property, report, inquiry, and subscription counts."""
    sync_expired_subscriptions(db)

    total_users = int(db.execute(select(func.count(User.id))).scalar_one())
    total_customers = int(
        db.execute(
            select(func.count(User.id)).where(User.role == UserRole.CUSTOMER)
        ).scalar_one()
    )
    total_owners = int(
        db.execute(
            select(func.count(User.id)).where(User.role == UserRole.OWNER)
        ).scalar_one()
    )
    total_admins = int(
        db.execute(
            select(func.count(User.id)).where(User.role == UserRole.ADMIN)
        ).scalar_one()
    )

    total_properties = int(db.execute(select(func.count(Property.id))).scalar_one())
    pending_properties = int(
        db.execute(
            select(func.count(Property.id)).where(
                Property.status == PropertyStatus.PENDING
            )
        ).scalar_one()
    )
    approved_properties = int(
        db.execute(
            select(func.count(Property.id)).where(
                Property.status == PropertyStatus.APPROVED
            )
        ).scalar_one()
    )
    rejected_properties = int(
        db.execute(
            select(func.count(Property.id)).where(
                Property.status == PropertyStatus.REJECTED
            )
        ).scalar_one()
    )

    open_reports = int(
        db.execute(
            select(func.count(PropertyReport.id)).where(
                PropertyReport.status == ReportStatus.OPEN
            )
        ).scalar_one()
    )
    total_inquiries = int(db.execute(select(func.count(Inquiry.id))).scalar_one())

    all_subs = list(db.execute(select(Subscription)).scalars().all())
    trial_count = 0
    active_count = 0
    expired_count = 0
    pending_pay_count = 0
    revenue_lkr = Decimal("0.00")

    for sub in all_subs:
        ds = resolve_display_status(sub)
        if ds == "trial":
            trial_count += 1
        elif ds == "active":
            active_count += 1
            revenue_lkr += sub.amount_lkr
        elif ds == "expired":
            expired_count += 1
        elif ds == "pending_payment":
            pending_pay_count += 1

    return AdminDashboardStats(
        total_users=total_users,
        total_customers=total_customers,
        total_owners=total_owners,
        total_admins=total_admins,
        total_properties=total_properties,
        pending_properties=pending_properties,
        approved_properties=approved_properties,
        rejected_properties=rejected_properties,
        open_reports=open_reports,
        total_inquiries=total_inquiries,
        trial_subscriptions=trial_count,
        active_subscriptions=active_count,
        expired_subscriptions=expired_count,
        pending_payment_subscriptions=pending_pay_count,
        total_subscription_revenue_lkr=revenue_lkr,
    )


@router.get(
    "/users",
    response_model=list[UserResponse],
    summary="List platform users (Admin only)",
)
def list_users(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> list[User]:
    """Return all registered users ordered by newest first."""
    return list(db.execute(select(User).order_by(User.id.desc())).scalars().all())


@router.post(
    "/users",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a user with any role (Admin only)",
)
def admin_create_user(
    payload: AdminUserCreateRequest,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> User:
    """Allow an administrator to provision a customer, owner, or admin account."""
    return create_user_by_admin(db, payload)


@router.patch(
    "/users/{user_id}",
    response_model=UserResponse,
    summary="Update user active status, verification, or role (Admin only)",
)
def admin_update_user(
    user_id: int,
    payload: AdminUserUpdateRequest,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> User:
    """Manage user accounts from the administrator dashboard."""
    target = db.execute(select(User).where(User.id == user_id)).scalar_one_or_none()
    if target is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"User {user_id} was not found.",
        )

    if target.id == current_admin.id and payload.is_active is False:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot deactivate your own administrator account.",
        )

    update_data = payload.model_dump(exclude_unset=True)
    if (
        target.id == current_admin.id
        and update_data.get("role", target.role) != UserRole.ADMIN
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot change your own administrator role.",
        )
    next_role = update_data.get("role", target.role)
    next_phone = update_data.get("phone", target.phone)
    next_whatsapp = update_data.get("whatsapp_phone", target.whatsapp_phone)
    if next_role == UserRole.OWNER and not next_phone:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Property owners must provide a mobile number.",
        )
    if next_whatsapp and not next_phone:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="A WhatsApp number can only be provided with a mobile number.",
        )

    next_active = update_data.get("is_active", target.is_active)
    if target.role == UserRole.ADMIN and (
        next_role != UserRole.ADMIN or not next_active
    ):
        active_admins = int(
            db.execute(
                select(func.count(User.id)).where(
                    User.role == UserRole.ADMIN,
                    User.is_active.is_(True),
                )
            ).scalar_one()
        )
        if active_admins <= 1:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="The last active administrator cannot be deactivated or demoted.",
            )

    next_email = update_data.get("email")
    if next_email is not None:
        existing = db.execute(
            select(User.id).where(User.email == next_email, User.id != target.id)
        ).scalar_one_or_none()
        if existing is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An account with this email address already exists.",
            )

    for field_name, value in update_data.items():
        setattr(target, field_name, value)
    db.add(target)
    db.commit()
    db.refresh(target)
    return target


@router.get(
    "/properties",
    response_model=list[PropertyResponse],
    summary="List all properties for admin moderation",
)
def admin_list_properties(
    status_filter: PropertyStatus | None = Query(default=None, alias="status"),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> list[Property]:
    """Return all property listings, optionally filtered by moderation status."""
    filters = []
    if status_filter is not None:
        filters.append(Property.status == status_filter)
    stmt = (
        select(Property)
        .options(selectinload(Property.owner), selectinload(Property.images))
        .where(*filters)
        .order_by(Property.created_at.desc(), Property.id.desc())
    )
    return list(db.execute(stmt).scalars().all())


@router.patch(
    "/properties/{property_id}/moderate",
    response_model=PropertyResponse,
    summary="Approve, reject, or archive a property listing (Admin only)",
)
def moderate_property(
    property_id: int,
    payload: PropertyModerationRequest,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Property:
    """Update moderation status of a property listing."""
    prop = get_property_or_404(db, property_id)
    prop.status = payload.status
    db.add(prop)
    db.commit()
    return get_property_or_404(db, prop.id)


@router.patch(
    "/properties/{property_id}/availability",
    response_model=PropertyResponse,
    summary="Set property listing availability (Admin only)",
)
def admin_set_property_availability(
    property_id: int,
    payload: PropertyAvailabilityUpdateRequest,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Property:
    """Allow an administrator to pause or restore a listing's availability."""
    prop = get_property_or_404(db, property_id)
    prop.is_available = payload.is_available
    db.add(prop)
    db.commit()
    return get_property_or_404(db, prop.id)


@router.get(
    "/reports",
    response_model=list[PropertyReportResponse],
    summary="List reported property listings (Admin only)",
)
def admin_list_reports(
    status_filter: ReportStatus | None = Query(default=None, alias="status"),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> list[PropertyReport]:
    """Return user-submitted property reports."""
    filters = []
    if status_filter is not None:
        filters.append(PropertyReport.status == status_filter)
    stmt = (
        select(PropertyReport)
        .options(
            selectinload(PropertyReport.property),
            selectinload(PropertyReport.reporter),
        )
        .where(*filters)
        .order_by(PropertyReport.created_at.desc(), PropertyReport.id.desc())
    )
    return list(db.execute(stmt).scalars().all())


@router.patch(
    "/reports/{report_id}",
    response_model=PropertyReportResponse,
    summary="Resolve or dismiss a property report (Admin only)",
)
def admin_update_report(
    report_id: int,
    payload: PropertyReportUpdateRequest,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> PropertyReport:
    """Update report status and optionally moderate the reported property."""
    report = db.execute(
        select(PropertyReport)
        .options(
            selectinload(PropertyReport.property),
            selectinload(PropertyReport.reporter),
        )
        .where(PropertyReport.id == report_id)
    ).scalar_one_or_none()
    if report is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Report {report_id} was not found.",
        )

    report.status = payload.status
    if payload.admin_notes is not None:
        report.admin_notes = payload.admin_notes.strip() or None
    if payload.property_status is not None and report.property is not None:
        report.property.status = payload.property_status
        db.add(report.property)

    db.add(report)
    db.commit()
    db.refresh(report)
    return report


@router.get(
    "/subscriptions",
    response_model=list[SubscriptionResponse],
    summary="Monitor all property subscriptions (Admin only)",
)
def admin_list_subscriptions(
    status_filter: SubscriptionStatus | None = Query(default=None, alias="status"),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> list[SubscriptionResponse]:
    """Return all subscriptions across the platform for monitoring."""
    subs = list_all_subscriptions(db, status_filter=status_filter)
    return [serialize_subscription(sub) for sub in subs]


@router.patch(
    "/subscriptions/{subscription_id}/status",
    response_model=SubscriptionResponse,
    summary="Update subscription status (Admin only)",
)
def admin_change_subscription_status(
    subscription_id: int,
    payload: SubscriptionStatusUpdateRequest,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> SubscriptionResponse:
    """Confirm pending payment or update subscription status."""
    sub = admin_update_subscription_status(
        db,
        subscription_id=subscription_id,
        new_status=payload.status,
        payment_reference=payload.payment_reference,
    )
    return serialize_subscription(sub)
