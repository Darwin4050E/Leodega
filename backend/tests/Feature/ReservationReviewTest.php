<?php

namespace Tests\Feature;

use App\Enums\NotificationType;
use App\Enums\OrganizationRole;
use App\Models\Landlords;
use App\Models\Notifications;
use App\Models\Organization;
use App\Models\Ratings;
use App\Models\Reservations;
use App\Models\StoreRooms;
use App\Models\Tenants;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/**
 * HUC-09: the client rates a finished reservation once. POST /ratings, the
 * `review` / `can_review` fields of GET /tenant/reservations and the public
 * reviews of GET /store-rooms/{id}/detail.
 */
class ReservationReviewTest extends TestCase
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
        $this->client = $this->tenant('Ana', 'Torres');
    }

    private function tenant(string $name = 'Cliente', string $lastname = 'Prueba'): User
    {
        $user = User::factory()->create(['role' => 'tenant', 'state' => 'active', 'name' => $name, 'lastname' => $lastname]);
        Tenants::factory()->create(['user_id' => $user->id]);

        return $user;
    }

    /** A reservation of $this->room by $by; finished (ended yesterday) by default. */
    private function reservation(?User $by = null, array $attributes = []): Reservations
    {
        $by ??= $this->client;

        return Reservations::factory()->create($attributes + [
            'store_room_id' => $this->room->id,
            'tenant_id' => Tenants::where('user_id', $by->id)->value('id'),
            'status' => 'confirmed',
            'start_date' => today()->subDays(10),
            'end_date' => today()->subDay(),
        ]);
    }

    private function rate(User $as, Reservations $reservation, int $stars = 5, string $comment = 'Excelente bodega, muy limpia.'): TestResponse
    {
        return $this->actingAs($as, 'sanctum')->postJson('/api/ratings', [
            'reservation_id' => $reservation->id,
            'stars' => $stars,
            'comment' => $comment,
        ]);
    }

    // Scenario 1
    public function test_a_finished_reservation_is_rated_and_the_manager_is_notified()
    {
        $reservation = $this->reservation();

        $this->rate($this->client, $reservation, 4, 'Buen acceso y gestor atento.')
            ->assertCreated()
            ->assertJsonPath('message', 'Tu reseña fue publicada');

        $rating = Ratings::sole();
        $this->assertSame($reservation->id, $rating->reservation_id);
        $this->assertSame($this->room->id, $rating->store_id);

        $notification = Notifications::where('receiver_id', $this->manager->id)->sole();
        $this->assertSame(NotificationType::RATING_RECEIVED->value, $notification->getRawOriginal('type'));
        $this->assertSame('Nueva reseña de 4 estrellas en Bodega Norte', $notification->title);
        $this->assertSame('Ana T.: Buen acceso y gestor atento.', $notification->body);
        $this->assertSame($reservation->id, $notification->data['reservation_id']);
    }

    // Scenario 1: it shows publicly on the warehouse and in the manager's average.
    public function test_the_review_shows_on_the_public_detail_with_the_manager_average()
    {
        $otherRoom = StoreRooms::factory()->approved()->create(['landlord_id' => $this->room->landlord_id]);
        Ratings::factory()->create(['store_id' => $otherRoom->id, 'stars' => 2]);
        $this->rate($this->client, $this->reservation(), 5, 'Excelente bodega, muy limpia.')->assertCreated();

        $response = $this->getJson("/api/store-rooms/{$this->room->id}/detail")->assertOk();

        $response->assertJsonPath('rating_avg', 5)
            ->assertJsonPath('rating_count', 1)
            ->assertJsonPath('reviews.0.stars', 5)
            ->assertJsonPath('reviews.0.comment', 'Excelente bodega, muy limpia.')
            ->assertJsonPath('reviews.0.author', 'Ana T.')
            // Manager: (5 + 2) / 2 over all their warehouses.
            ->assertJsonPath('landlord.rating_avg', 3.5)
            ->assertJsonPath('landlord.rating_count', 2);
        $this->assertArrayNotHasKey('user_id', $response->json('reviews.0'));
    }

    /** @return array<string, array{array<string, mixed>}> */
    public static function notFinished(): array
    {
        return [
            'still running' => [['start_date' => '-3 days', 'end_date' => '+3 days']],
            'ends today' => [['start_date' => '-3 days', 'end_date' => 'today']],
            'not started' => [['start_date' => '+3 days', 'end_date' => '+9 days']],
            'pending payment' => [['status' => 'pending']],
            'canceled' => [['status' => 'canceled']],
        ];
    }

    // Scenario 2: by direct request too.
    #[\PHPUnit\Framework\Attributes\DataProvider('notFinished')]
    public function test_a_reservation_that_is_not_finished_cannot_be_rated(array $state)
    {
        foreach (['start_date', 'end_date'] as $date) {
            if (isset($state[$date])) {
                $state[$date] = today()->modify($state[$date]);
            }
        }

        $this->rate($this->client, $this->reservation(attributes: $state))
            ->assertStatus(422)
            ->assertJsonPath('message', 'Solo puedes calificar una bodega una vez finalizado tu período de alquiler.');
        $this->assertSame(0, Ratings::count());
    }

    // Scenario 3
    public function test_a_second_review_of_the_same_reservation_is_refused()
    {
        $reservation = $this->reservation();
        $this->rate($this->client, $reservation)->assertCreated();

        $this->rate($this->client, $reservation, 1, 'Cambié de opinión sobre esto.')
            ->assertStatus(409)
            ->assertJsonPath('message', 'Ya calificaste esta reserva');
        $this->assertSame(1, Ratings::count());
        $this->assertSame(5, (int) Ratings::sole()->stars);
    }

    // Each finished reservation can be rated, even of the same warehouse.
    public function test_another_finished_reservation_of_the_same_warehouse_can_be_rated()
    {
        $this->rate($this->client, $this->reservation())->assertCreated();

        $this->rate($this->client, $this->reservation(attributes: [
            'start_date' => today()->subDays(40),
            'end_date' => today()->subDays(30),
        ]))->assertCreated();

        $this->assertSame(2, Ratings::count());
    }

    // Only the tenant who booked it; foreign and unknown ids look the same.
    public function test_only_the_tenant_who_booked_it_can_rate_it()
    {
        $reservation = $this->reservation();

        $this->rate($this->tenant(), $reservation)
            ->assertNotFound()
            ->assertJsonPath('message', 'Reserva no encontrada');
        $this->rate($this->manager, $reservation)->assertNotFound();
        $this->actingAs($this->client, 'sanctum')->postJson('/api/ratings', [
            'reservation_id' => 999999,
            'stars' => 5,
            'comment' => 'No existe esta reserva',
        ])->assertNotFound()->assertJsonPath('message', 'Reserva no encontrada');

        $this->assertSame(0, Ratings::count());
    }

    // On an organization booking, the member who made it rates it; not the others.
    public function test_on_an_organization_reservation_only_its_creator_rates_it()
    {
        $member = $this->tenant('Luis', 'Miembro');
        $organization = Organization::factory()
            ->withMember($this->client, OrganizationRole::ADMIN)
            ->withMember($member, OrganizationRole::MEMBER)
            ->create();
        $reservation = $this->reservation(by: $member, attributes: ['organization_id' => $organization->id]);

        $this->rate($this->client, $reservation)->assertNotFound();
        $this->rate($member, $reservation)->assertCreated();
    }

    public function test_a_guest_cannot_rate()
    {
        $this->postJson('/api/ratings', [
            'reservation_id' => $this->reservation()->id,
            'stars' => 5,
            'comment' => 'Sin iniciar sesión',
        ])->assertUnauthorized();
    }

    /** @return array<string, array{array<string, mixed>, string, string}> */
    public static function invalidPayloads(): array
    {
        return [
            'comment too short' => [['comment' => 'Muy bien'], 'comment', 'Escribe un comentario de al menos 10 caracteres.'],
            'only spaces' => [['comment' => '              '], 'comment', 'Escribe un comentario de al menos 10 caracteres.'],
            'comment too long' => [['comment' => str_repeat('a', 256)], 'comment', 'El comentario no puede superar los 255 caracteres.'],
            'no stars' => [['stars' => null], 'stars', 'Elige una puntuación del 1 al 5.'],
            'six stars' => [['stars' => 6], 'stars', 'Elige una puntuación del 1 al 5.'],
            'no reservation' => [['reservation_id' => null], 'reservation_id', 'Indica la reserva que quieres calificar.'],
        ];
    }

    #[\PHPUnit\Framework\Attributes\DataProvider('invalidPayloads')]
    public function test_invalid_reviews_are_refused_with_a_spanish_message(array $override, string $field, string $message)
    {
        $payload = array_merge([
            'reservation_id' => $this->reservation()->id,
            'stars' => 5,
            'comment' => 'Excelente bodega, muy limpia.',
        ], $override);

        $this->actingAs($this->client, 'sanctum')->postJson('/api/ratings', $payload)
            ->assertStatus(422)
            ->assertJsonPath("errors.{$field}.0", $message);
        $this->assertSame(0, Ratings::count());
    }

    // Scenarios 2 and 3 on the client's list.
    public function test_the_reservations_list_says_which_ones_can_be_rated_and_shows_the_sent_review()
    {
        $finished = $this->reservation();
        $running = $this->reservation(attributes: ['start_date' => today()->subDay(), 'end_date' => today()->addDays(5)]);
        $reviewed = $this->reservation(attributes: ['start_date' => today()->subDays(40), 'end_date' => today()->subDays(30)]);
        $this->rate($this->client, $reviewed, 3, 'Correcta, nada especial.')->assertCreated();

        $rows = collect($this->actingAs($this->client, 'sanctum')->getJson('/api/tenant/reservations')->assertOk()->json())
            ->keyBy('id');

        $this->assertTrue($rows[$finished->id]['can_review']);
        $this->assertNull($rows[$finished->id]['review']);
        $this->assertFalse($rows[$running->id]['can_review']);
        $this->assertFalse($rows[$reviewed->id]['can_review']);
        $this->assertSame(3, $rows[$reviewed->id]['review']['stars']);
        $this->assertSame('Correcta, nada especial.', $rows[$reviewed->id]['review']['comment']);
    }
}
