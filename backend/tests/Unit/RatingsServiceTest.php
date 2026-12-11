<?php

namespace Tests\Unit;

use App\Exceptions\DuplicateRatingException;
use App\Models\Ratings;
use App\Models\Reservations;
use App\Models\StoreRooms;
use App\Models\Tenants;
use App\Models\User;
use App\Services\RatingsService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class RatingsServiceTest extends TestCase
{
    use RefreshDatabase;

    /** HUC-09: a confirmed reservation of $user whose end date already passed. */
    private function finishedReservation(User $user): Reservations
    {
        return Reservations::factory()->create([
            'tenant_id' => Tenants::factory()->create(['user_id' => $user->id])->id,
            'status' => 'confirmed',
            'start_date' => today()->subDays(10),
            'end_date' => today()->subDay(),
        ]);
    }

    public function test_create_persists_a_rating_tied_to_the_reservation_and_its_warehouse()
    {
        $user = User::factory()->create();
        $reservation = $this->finishedReservation($user);

        $rating = (new RatingsService)->create($user, [
            'reservation_id' => $reservation->id,
            'stars' => 4,
            'comment' => 'Buena ubicación',
        ]);

        $this->assertDatabaseHas('ratings', [
            'id' => $rating->id,
            'store_id' => $reservation->store_room_id,
            'reservation_id' => $reservation->id,
            'user_id' => $user->id,
            'stars' => 4,
        ]);
    }

    public function test_create_throws_when_the_reservation_already_has_a_review()
    {
        $user = User::factory()->create();
        $reservation = $this->finishedReservation($user);

        Ratings::factory()->create([
            'store_id' => $reservation->store_room_id,
            'user_id' => $user->id,
            'reservation_id' => $reservation->id,
        ]);

        $this->expectException(DuplicateRatingException::class);

        (new RatingsService)->create($user, [
            'reservation_id' => $reservation->id,
            'stars' => 2,
            'comment' => 'Otra vez la misma reserva',
        ]);
    }

    public function test_summary_for_returns_average_and_count_when_ratings_exist()
    {
        $storeRoom = StoreRooms::factory()->create();

        Ratings::factory()->create(['store_id' => $storeRoom->id, 'stars' => 4]);
        Ratings::factory()->create(['store_id' => $storeRoom->id, 'stars' => 2]);

        $summary = (new RatingsService)->summaryFor($storeRoom->id);

        $this->assertSame(3.0, $summary['avg']);
        $this->assertSame(2, $summary['count']);
    }

    /**
     * Eloquent's avg() returns NULL with zero matching rows, and PHP 8.1+
     * deprecates round(null, ...). summaryFor() must guard against this so
     * the notice never resurfaces (see Engram obs #221).
     */
    public function test_summary_for_returns_zero_avg_and_count_without_deprecation_notice()
    {
        $storeRoom = StoreRooms::factory()->create();

        $errorLevel = error_reporting(E_ALL);

        try {
            $summary = (new RatingsService)->summaryFor($storeRoom->id);
        } finally {
            error_reporting($errorLevel);
        }

        $this->assertSame(0.0, $summary['avg']);
        $this->assertSame(0, $summary['count']);
    }
}
