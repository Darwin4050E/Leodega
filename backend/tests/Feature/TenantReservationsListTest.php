<?php

namespace Tests\Feature;

use App\Enums\NotificationType;
use App\Models\Landlords;
use App\Models\Notifications;
use App\Models\Reservations;
use App\Models\StoreRooms;
use App\Models\Tenants;
use App\Models\User;
use App\Services\ReservationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/**
 * HUC-07: the client's "Mis reservas". GET /tenant/reservations (with the
 * `in_progress` flag) and PATCH /tenant/reservations/{id}/cancel.
 */
class TenantReservationsListTest extends TestCase
{
    use RefreshDatabase;

    private User $manager;

    private User $client;

    private StoreRooms $room;

    protected function setUp(): void
    {
        parent::setUp();

        $this->manager = User::factory()->create(['role' => 'landlord', 'state' => 'active']);
        $landlord = Landlords::factory()->create(['user_id' => $this->manager->id]);
        $this->room = StoreRooms::factory()->approved()->create(['landlord_id' => $landlord->id, 'title' => 'Bodega Norte']);
        $this->client = User::factory()->create(['role' => 'tenant', 'state' => 'active']);
        Tenants::factory()->create(['user_id' => $this->client->id]);
    }

    private function reservation(array $attributes = []): Reservations
    {
        return Reservations::factory()->create($attributes + [
            'store_room_id' => $this->room->id,
            'tenant_id' => Tenants::where('user_id', $this->client->id)->value('id'),
            'status' => 'confirmed',
            'start_date' => today()->addDays(5),
            'end_date' => today()->addDays(10),
        ]);
    }

    /** @return \Illuminate\Support\Collection<int, array<string, mixed>> */
    private function list()
    {
        return collect($this->actingAs($this->client, 'sanctum')->getJson('/api/tenant/reservations')->assertOk()->json())
            ->keyBy('id');
    }

    private function cancel(Reservations $reservation): TestResponse
    {
        return $this->actingAs($this->client, 'sanctum')
            ->patchJson("/api/tenant/reservations/{$reservation->id}/cancel", ['reason' => 'Ya no la necesito']);
    }

    // Scenario 1: every reservation comes with what the card shows.
    public function test_the_list_brings_every_reservation_with_name_dates_price_and_status()
    {
        $upcoming = $this->reservation();
        $pending = $this->reservation(['status' => 'pending', 'start_date' => today()->addDays(20), 'end_date' => today()->addDays(25)]);
        $finished = $this->reservation(['start_date' => today()->subDays(10), 'end_date' => today()->subDay()]);
        $canceled = $this->reservation(['status' => 'canceled']);

        $rows = $this->list();

        $this->assertCount(4, $rows);
        foreach ([$upcoming, $pending, $finished, $canceled] as $reservation) {
            $row = $rows[$reservation->id];
            $this->assertSame('Bodega Norte', $row['store_rooms']['title']);
            $this->assertArrayHasKey('start_date', $row);
            $this->assertArrayHasKey('end_date', $row);
            $this->assertArrayHasKey('total_mount', $row);
        }
        $this->assertSame('pending', $rows[$pending->id]['status']);
        $this->assertSame('canceled', $rows[$canceled->id]['status']);
    }

    /** @return array<string, array{string, string, string, bool}> */
    public static function progressCases(): array
    {
        return [
            'started yesterday' => ['confirmed', '-1 day', '+5 days', true],
            'starts today' => ['confirmed', 'today', '+5 days', true],
            'last day today' => ['confirmed', '-5 days', 'today', true],
            'not started' => ['confirmed', '+1 day', '+5 days', false],
            'finished' => ['confirmed', '-10 days', '-1 day', false],
            'pending payment' => ['pending', '-1 day', '+5 days', false],
            'canceled' => ['canceled', '-1 day', '+5 days', false],
        ];
    }

    // Scenario 3: the server says which rentals are running.
    #[\PHPUnit\Framework\Attributes\DataProvider('progressCases')]
    public function test_in_progress_is_only_a_confirmed_rental_running_today(string $status, string $start, string $end, bool $expected)
    {
        $reservation = $this->reservation([
            'status' => $status,
            'start_date' => today()->modify($start),
            'end_date' => today()->modify($end),
        ]);

        $this->assertSame($expected, $this->list()[$reservation->id]['in_progress']);
    }

    // Scenario 2: cancelling a confirmed booking before it starts.
    public function test_a_confirmed_reservation_is_cancelled_before_it_starts_and_the_manager_is_notified()
    {
        $reservation = $this->reservation();
        $this->assertTrue($this->list()[$reservation->id]['can_be_cancelled']);

        $this->cancel($reservation)->assertOk();

        $this->assertSame('canceled', $reservation->fresh()->status);
        $this->assertSame('canceled', $this->list()[$reservation->id]['status']);
        $notification = Notifications::where('receiver_id', $this->manager->id)->sole();
        $this->assertSame(NotificationType::RESERVATION_CANCELED->value, $notification->getRawOriginal('type'));
    }

    // Scenario 2: the dates are free again for another client.
    public function test_cancelling_frees_the_dates_of_the_warehouse()
    {
        $reservation = $this->reservation();
        $this->cancel($reservation)->assertOk();

        $ranges = $this->getJson("/api/storeRooms/{$this->room->id}/reserved-dates")->assertOk()->json();

        $this->assertSame([], $ranges);
    }

    // Scenario 3: a running rental cannot be cancelled, also by direct request.
    public function test_a_running_rental_cannot_be_cancelled_and_gets_the_ers_message()
    {
        $reservation = $this->reservation(['start_date' => today()->subDays(2), 'end_date' => today()->addDays(3)]);
        $row = $this->list()[$reservation->id];
        $this->assertFalse($row['can_be_cancelled']);
        $this->assertTrue($row['in_progress']);

        $this->cancel($reservation)
            ->assertStatus(409)
            ->assertJsonPath('message', ReservationService::IN_PROGRESS_CANCEL_MESSAGE);

        $this->assertSame('confirmed', $reservation->fresh()->status);
        $this->assertSame(0, Notifications::count());
    }

    // Other refusals keep the generic text.
    public function test_a_finished_reservation_keeps_the_generic_refusal()
    {
        $reservation = $this->reservation(['start_date' => today()->subDays(10), 'end_date' => today()->subDay()]);

        $this->cancel($reservation)
            ->assertStatus(409)
            ->assertJsonPath('message', 'Esta reserva no puede cancelarse: ya fue cancelada, ya inició, o no existe.');
    }
}
