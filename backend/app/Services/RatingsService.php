<?php

namespace App\Services;

use App\Enums\NotificationType;
use App\Exceptions\DuplicateRatingException;
use App\Exceptions\RatingException;
use App\Models\Ratings;
use App\Models\Reservations;
use App\Models\StoreRooms;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class RatingsService
{
    public const DUPLICATE_MESSAGE = 'Ya calificaste esta reserva';

    private const NOTIFICATION_PREVIEW_LENGTH = 80;

    /**
     * HUC-09: the tenant who booked a FINISHED reservation rates it once.
     * The review is tied to the reservation and its warehouse (and so to the
     * warehouse's manager, who is notified).
     *
     * @param  array{reservation_id: int, stars: int, comment: string}  $data
     *
     * @throws RatingException si la reserva no es del usuario o no terminó.
     * @throws DuplicateRatingException si esa reserva ya tiene reseña.
     */
    public function create(User $user, array $data): Ratings
    {
        $rating = DB::transaction(function () use ($user, $data) {
            $reservation = Reservations::with('tenants')
                ->whereKey($data['reservation_id'])
                ->lockForUpdate()
                ->first();

            // Only the tenant who booked it (personal or for an organization).
            if (! $reservation || $reservation->tenants?->user_id !== $user->id) {
                throw RatingException::reservationNotFound();
            }

            if (! self::isFinished($reservation)) {
                throw RatingException::notFinished();
            }

            if (Ratings::where('reservation_id', $reservation->id)->exists()) {
                throw new DuplicateRatingException(self::DUPLICATE_MESSAGE);
            }

            return Ratings::create([
                'store_id' => $reservation->store_room_id,
                'user_id' => $user->id,
                'reservation_id' => $reservation->id,
                'stars' => $data['stars'],
                'comment' => $data['comment'],
            ]);
        });

        $this->notifyManager($user, $rating);

        return $rating;
    }

    /**
     * Same rule as the "Finalizadas" tab: confirmed and its end date passed.
     */
    public static function isFinished(Reservations $reservation): bool
    {
        return $reservation->status === 'confirmed'
            && Carbon::parse($reservation->end_date)->startOfDay()->lt(today());
    }

    private function notifyManager(User $author, Ratings $rating): void
    {
        $room = StoreRooms::withTrashed()->with('landlord')->find($rating->store_id);
        $managerId = $room?->landlord?->user_id;
        if ($managerId === null) {
            return;
        }

        NotificationService::send(
            $author->id,
            $managerId,
            NotificationType::RATING_RECEIVED,
            "Nueva reseña de {$rating->stars} ".($rating->stars === 1 ? 'estrella' : 'estrellas')." en {$room->title}",
            self::publicName($author).': '.Str::limit($rating->comment, self::NOTIFICATION_PREVIEW_LENGTH),
            [
                'rating_id' => $rating->id,
                'store_room_id' => $rating->store_id,
                'reservation_id' => $rating->reservation_id,
                'stars' => $rating->stars,
            ]
        );
    }

    /** "Ana T.": how an author is shown publicly, never the full last name. */
    public static function publicName(User $user): string
    {
        $initial = mb_substr(trim((string) $user->lastname), 0, 1);

        return trim($user->name.($initial !== '' ? ' '.mb_strtoupper($initial).'.' : ''));
    }

    /**
     * HUC-09 S1: the latest reviews of a warehouse for its public detail.
     *
     * @return list<array{id: int, stars: int, comment: string, author: string, created_at: string|null}>
     */
    public function latestFor(int $storeId, int $limit = 10): array
    {
        return Ratings::where('store_id', $storeId)
            ->with('user:id,name,lastname')
            ->latest('id')
            ->limit($limit)
            ->get()
            ->map(fn (Ratings $rating) => [
                'id' => $rating->id,
                'stars' => (int) $rating->stars,
                'comment' => $rating->comment,
                'author' => $rating->user ? self::publicName($rating->user) : 'Cliente',
                'created_at' => $rating->created_at?->toIso8601String(),
            ])
            ->all();
    }

    /**
     * HUC-09 S1: the manager's average over every review of all their
     * warehouses (deleted warehouses included: those reviews still happened).
     *
     * @return array{avg: float, count: int}
     */
    public function summaryForLandlord(int $landlordId): array
    {
        $ratings = Ratings::whereIn(
            'store_id',
            StoreRooms::withTrashed()->where('landlord_id', $landlordId)->select('id')
        );

        return [
            'avg' => round((clone $ratings)->avg('stars') ?? 0, 1),
            'count' => $ratings->count(),
        ];
    }

    /**
     * Shared rating summary used by both StoreRoomsController::index() and
     * ::detail(), so the two endpoints never diverge on how `rating_avg`
     * and `rating_count` are computed (see Engram obs #220, decision #3).
     *
     * The `?? 0` guard exists because Eloquent's avg() returns NULL when a
     * storeroom has zero ratings, and round(null, ...) is deprecated as of
     * PHP 8.1 even though it still returns a correct float(0) (obs #221).
     *
     * @return array{avg: float, count: int}
     */
    public function summaryFor(int $storeId): array
    {
        $ratings = Ratings::where('store_id', $storeId);

        return [
            'avg' => round($ratings->avg('stars') ?? 0, 1),
            'count' => $ratings->count(),
        ];
    }
}
