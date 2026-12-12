<?php

namespace App\Enums;

enum NotificationType: string
{
    //
    case MESSAGE = 'message';
    case RESERVATION_BOOKED_AND_PAID = 'reservation_booked_and_paid';
    case RESERVATION_CONFIRMED = 'reservation_confirmed';
    case RESERVATION_CANCELED = 'reservation_canceled';
    case RESERVATION_EXPIRED = 'reservation_expired';
    case STORE_CREATED = 'store_created';
    case STORE_REPORTED = 'store_reported';
    case STORE_APPROVED = 'store_approved';
    case STORE_REJECTED = 'store_rejected';
    case STORE_RESUBMITTED = 'store_resubmitted';
    case STORE_PERMIT_REPLACED = 'store_permit_replaced';
    case STORE_EDITED = 'store_edited';
    case ACCOUNT_BLOCKED = 'account_blocked';
    case ACCOUNT_REACTIVATED = 'account_reactivated';
    case ORGANIZATION_INVITATION = 'organization_invitation';
    case ORGANIZATION_INVITATION_ACCEPTED = 'organization_invitation_accepted';
    case ORGANIZATION_INVITATION_REJECTED = 'organization_invitation_rejected';
    case ORGANIZATION_MEMBER_REMOVED = 'organization_member_removed';
    case STORE_ROOM_INQUIRY = 'store_room_inquiry';
    case RATING_RECEIVED = 'rating_received';
    case REPORT_ANSWERED = 'report_answered';
}
