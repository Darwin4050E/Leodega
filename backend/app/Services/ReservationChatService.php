<?php

namespace App\Services;

use App\Models\Conversation;
use App\Models\Reservations;
use App\Models\StoreRooms;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * HUC-06 / HUG-03: the chat of a reservation, between the manager of the
 * warehouse and the client side of the booking. On a personal reservation the
 * client side is the tenant who booked; on an organization reservation it is
 * every CURRENT member of that organization (HUE-05 S2), so a removed member
 * loses access even if they were in the thread before.
 */
class ReservationChatService
{
    // ERS HUC-06 S2 (client) and HUG-03 S3 (manager).
    public const CLOSED_FOR_CLIENT = 'El chat solo está disponible durante el período activo de la reserva';

    public const CLOSED_FOR_MANAGER = 'Este chat no está disponible porque el período de alquiler ha finalizado.';

    public function canAccess(User $user, Reservations $reservation): bool
    {
        if ($this->managerUserId($reservation) === $user->id) {
            return true;
        }

        if ($reservation->organization_id !== null) {
            return $user->roleInOrganization($reservation->organization_id) !== null;
        }

        return $this->creatorUserId($reservation) === $user->id;
    }

    /**
     * Writing is allowed while the reservation is confirmed and its end date
     * has not passed (an upcoming confirmed booking can coordinate the move-in).
     * Pending, canceled or finished reservations keep a read-only history.
     */
    public function isOpen(Reservations $reservation): bool
    {
        return $reservation->status === 'confirmed'
            && Carbon::parse($reservation->end_date)->startOfDay()->gte(today());
    }

    /** The read-only notice for this viewer, or null while the chat is open. */
    public function closedMessageFor(User $user, Reservations $reservation): ?string
    {
        if ($this->isOpen($reservation)) {
            return null;
        }

        return $this->managerUserId($reservation) === $user->id
            ? self::CLOSED_FOR_MANAGER
            : self::CLOSED_FOR_CLIENT;
    }

    /**
     * Finds or opens the reservation thread and makes sure the caller, the
     * manager and the client side are participants, so the thread shows up in
     * everyone's inbox and its messages notify them. The caller must already
     * have passed canAccess().
     */
    public function open(User $user, Reservations $reservation): Conversation
    {
        return DB::transaction(function () use ($user, $reservation) {
            $conversation = Conversation::where('reservation_id', $reservation->id)->lockForUpdate()->first()
                ?? $this->adoptInquiryThread($reservation)
                ?? Conversation::create(['reservation_id' => $reservation->id]);

            $participants = array_filter([
                $user->id,
                $this->managerUserId($reservation),
                ...$this->clientUserIds($reservation),
            ]);

            $conversation->users()->syncWithoutDetaching(array_values(array_unique($participants)));

            return $conversation;
        });
    }

    /**
     * To avoid a second thread with the same manager about the same warehouse,
     * a personal reservation takes over the pre-booking inquiry (HUC-04) its
     * tenant had about THAT warehouse, if it is not tied to another
     * reservation yet: the questions and the reservation chat stay in one
     * place. An inquiry about another warehouse is never reused.
     *
     * An organization reservation never adopts one: the inquiry was the
     * tenant's personal conversation and every member would read it.
     */
    private function adoptInquiryThread(Reservations $reservation): ?Conversation
    {
        $creator = $this->creatorUserId($reservation);
        $manager = $this->managerUserId($reservation);
        if ($reservation->organization_id !== null || $creator === null || $manager === null) {
            return null;
        }

        $inquiry = Conversation::where('store_room_id', $reservation->store_room_id)
            ->whereNull('reservation_id')
            ->whereHas('users', fn ($q) => $q->where('user_id', $creator))
            ->whereHas('users', fn ($q) => $q->where('user_id', $manager))
            ->orderBy('id')
            ->lockForUpdate()
            ->first();

        $inquiry?->update(['reservation_id' => $reservation->id]);

        return $inquiry;
    }

    /**
     * Participants of the thread who may still read it (a removed organization
     * member stays in the pivot but is skipped).
     *
     * @return list<int>
     */
    public function recipients(Conversation $conversation, Reservations $reservation, int $exceptUserId): array
    {
        return $conversation->users
            ->filter(fn (User $participant) => $participant->id !== $exceptUserId && $this->canAccess($participant, $reservation))
            ->map(fn (User $participant) => $participant->id)
            ->values()
            ->all();
    }

    /** @var array<int, int|null> manager user id per warehouse, per request */
    private array $managerByRoom = [];

    public function managerUserId(Reservations $reservation): ?int
    {
        $roomId = (int) $reservation->store_room_id;

        // withTrashed: a soft-deleted warehouse still has its manager, who
        // keeps reading the history of past bookings.
        return $this->managerByRoom[$roomId] ??= StoreRooms::withTrashed()
            ->join('landlords', 'landlords.id', '=', 'storeRooms.landlord_id')
            ->where('storeRooms.id', $roomId)
            ->value('landlords.user_id');
    }

    private function creatorUserId(Reservations $reservation): ?int
    {
        $reservation->loadMissing('tenants');

        return $reservation->tenants?->user_id;
    }

    /** @return list<int> */
    private function clientUserIds(Reservations $reservation): array
    {
        if ($reservation->organization_id !== null) {
            return DB::table('organization_user')
                ->where('organization_id', $reservation->organization_id)
                ->pluck('user_id')
                ->map(fn ($id) => (int) $id)
                ->all();
        }

        $creator = $this->creatorUserId($reservation);

        return $creator !== null ? [$creator] : [];
    }
}
