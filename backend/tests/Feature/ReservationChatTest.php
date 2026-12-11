<?php

namespace Tests\Feature;

use App\Enums\NotificationType;
use App\Enums\OrganizationRole;
use App\Models\Conversation;
use App\Models\Landlords;
use App\Models\Message;
use App\Models\Notifications;
use App\Models\Organization;
use App\Models\Reservations;
use App\Models\StoreRooms;
use App\Models\Tenants;
use App\Models\User;
use App\Services\ReservationChatService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/**
 * HUC-06 (client) / HUG-03 (manager): the chat of a reservation.
 * POST /reservations/{id}/chat, messages in it and its side of GET /conversations.
 */
class ReservationChatTest extends TestCase
{
    use RefreshDatabase;

    private User $manager;

    private User $client;

    private StoreRooms $room;

    protected function setUp(): void
    {
        parent::setUp();

        $this->manager = User::factory()->create(['role' => 'landlord', 'state' => 'active', 'name' => 'Marta', 'lastname' => 'Gestora']);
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

    /** A reservation of $this->room booked by $by, confirmed and running today by default. */
    private function reservation(?User $by = null, array $attributes = []): Reservations
    {
        $by ??= $this->client;

        return Reservations::factory()->create($attributes + [
            'store_room_id' => $this->room->id,
            'tenant_id' => Tenants::where('user_id', $by->id)->value('id'),
            'status' => 'confirmed',
            'start_date' => today()->subDays(2),
            'end_date' => today()->addDays(5),
        ]);
    }

    private function openChat(User $as, Reservations $reservation): TestResponse
    {
        return $this->actingAs($as, 'sanctum')->postJson("/api/reservations/{$reservation->id}/chat");
    }

    private function write(User $as, int $conversationId, string $body = 'Hola, ¿a qué hora puedo pasar?'): TestResponse
    {
        return $this->actingAs($as, 'sanctum')->postJson("/api/conversations/{$conversationId}/messages", ['body' => $body]);
    }

    // HUC-06 S1: the client opens the chat from an active reservation and writes.
    public function test_the_client_opens_the_chat_of_an_active_reservation_and_the_manager_is_notified()
    {
        $reservation = $this->reservation();

        $response = $this->openChat($this->client, $reservation)
            ->assertOk()
            ->assertJsonPath('chat_open', true)
            ->assertJsonPath('closed_message', null);

        $conversation = Conversation::sole();
        $this->assertSame($conversation->id, $response->json('conversation_id'));
        $this->assertSame($reservation->id, $conversation->reservation_id);
        $this->assertEqualsCanonicalizing(
            [$this->client->id, $this->manager->id],
            $conversation->users()->pluck('user.id')->all()
        );

        $this->write($this->client, $conversation->id)->assertCreated();

        // HUG-03 S2: the alert names the client and the booking.
        $notification = Notifications::where('receiver_id', $this->manager->id)->sole();
        $this->assertSame(NotificationType::MESSAGE->value, $notification->getRawOriginal('type'));
        $this->assertSame('Nuevo mensaje sobre la reserva de Bodega Norte', $notification->title);
        $this->assertStringStartsWith('Ana Torres: ', $notification->body);
        $this->assertSame($reservation->id, $notification->data['reservation_id']);
        $this->assertSame($conversation->id, $notification->data['conversation_id']);
    }

    // HUG-03 S1: the manager writes from the reservation and the client is notified.
    public function test_the_manager_opens_the_same_thread_and_the_client_is_notified()
    {
        $reservation = $this->reservation();
        $clientThread = $this->openChat($this->client, $reservation)->json('conversation_id');

        $managerThread = $this->openChat($this->manager, $reservation)->assertOk()->json('conversation_id');

        $this->assertSame($clientThread, $managerThread);
        $this->assertSame(1, Conversation::count());

        $this->write($this->manager, $managerThread, 'Puedes pasar desde las 8:00.')->assertCreated();

        $this->assertSame(1, Notifications::where('receiver_id', $this->client->id)->count());
    }

    // An upcoming confirmed booking can already coordinate the move-in.
    public function test_an_upcoming_confirmed_reservation_has_an_open_chat()
    {
        $reservation = $this->reservation(attributes: ['start_date' => today()->addDays(3), 'end_date' => today()->addDays(9)]);

        $this->openChat($this->client, $reservation)->assertOk()->assertJsonPath('chat_open', true);
    }

    // The last day of the rental still counts as active.
    public function test_the_chat_stays_open_on_the_last_day()
    {
        $reservation = $this->reservation(attributes: ['end_date' => today()]);

        $this->openChat($this->client, $reservation)->assertJsonPath('chat_open', true);
    }

    /** @return array<string, array{array<string, mixed>}> */
    public static function closedReservations(): array
    {
        return [
            'finished' => [['end_date' => '-1 day', 'start_date' => '-6 days']],
            'canceled' => [['status' => 'canceled']],
            'pending payment' => [['status' => 'pending']],
        ];
    }

    // HUC-06 S2 / HUG-03 S3: outside the active period the history is read-only.
    /** @dataProvider closedReservations */
    #[\PHPUnit\Framework\Attributes\DataProvider('closedReservations')]
    public function test_a_reservation_outside_its_active_period_has_a_read_only_chat(array $state)
    {
        foreach (['start_date', 'end_date'] as $date) {
            if (isset($state[$date])) {
                $state[$date] = today()->modify($state[$date]);
            }
        }
        $reservation = $this->reservation(attributes: $state);

        $conversationId = $this->openChat($this->client, $reservation)
            ->assertOk()
            ->assertJsonPath('chat_open', false)
            ->assertJsonPath('closed_message', 'El chat solo está disponible durante el período activo de la reserva')
            ->json('conversation_id');

        $this->openChat($this->manager, $reservation)
            ->assertJsonPath('closed_message', 'Este chat no está disponible porque el período de alquiler ha finalizado.');

        // Writing is refused even when the request skips the disabled field.
        $this->write($this->client, $conversationId)
            ->assertStatus(422)
            ->assertJsonPath('message', 'El chat solo está disponible durante el período activo de la reserva');
        $this->write($this->manager, $conversationId)
            ->assertStatus(422)
            ->assertJsonPath('message', 'Este chat no está disponible porque el período de alquiler ha finalizado.');
        $this->assertSame(0, Message::count());
    }

    // The old messages stay readable once the period ended.
    public function test_the_history_stays_readable_after_the_period_ends()
    {
        $reservation = $this->reservation();
        $conversationId = $this->openChat($this->client, $reservation)->json('conversation_id');
        $this->write($this->client, $conversationId, 'Mensaje durante el alquiler')->assertCreated();

        $reservation->update(['start_date' => today()->subDays(10), 'end_date' => today()->subDay()]);

        $this->actingAs($this->client, 'sanctum')->getJson("/api/conversations/{$conversationId}/messages")
            ->assertOk()
            ->assertJsonPath('data.0.body', 'Mensaje durante el alquiler');
    }

    // Nobody else may open the chat of a reservation; unknown ids look the same.
    public function test_a_stranger_cannot_open_the_chat()
    {
        $reservation = $this->reservation();
        $otherManager = User::factory()->create(['role' => 'landlord', 'state' => 'active']);
        Landlords::factory()->create(['user_id' => $otherManager->id]);

        $this->openChat($this->tenant(), $reservation)
            ->assertForbidden()
            ->assertJsonPath('message', 'No tienes acceso al chat de esta reserva');
        $this->openChat($otherManager, $reservation)->assertForbidden();
        $this->actingAs($this->client, 'sanctum')->postJson('/api/reservations/999999/chat')
            ->assertForbidden()
            ->assertJsonPath('message', 'No tienes acceso al chat de esta reserva');
        $this->assertSame(0, Conversation::count());
    }

    public function test_an_admin_cannot_open_the_chat()
    {
        $reservation = $this->reservation();
        $admin = User::factory()->create(['role' => 'admin', 'state' => 'active']);

        $this->openChat($admin, $reservation)->assertForbidden();
    }

    public function test_a_guest_cannot_open_the_chat()
    {
        $reservation = $this->reservation();

        $this->postJson("/api/reservations/{$reservation->id}/chat")->assertUnauthorized();
    }

    // HUE-05 S2: every member of the organization shares the reservation chat.
    public function test_every_member_of_the_organization_shares_the_chat_of_its_reservation()
    {
        $member = $this->tenant('Luis', 'Miembro');
        $organization = Organization::factory()
            ->withMember($this->client, OrganizationRole::ADMIN)
            ->withMember($member, OrganizationRole::MEMBER)
            ->create();
        $reservation = $this->reservation(attributes: ['organization_id' => $organization->id]);

        $conversationId = $this->openChat($member, $reservation)->assertOk()->json('conversation_id');

        $this->assertEqualsCanonicalizing(
            [$this->client->id, $member->id, $this->manager->id],
            Conversation::find($conversationId)->users()->pluck('user.id')->all()
        );

        $this->write($this->manager, $conversationId, 'Recibido.')->assertCreated();

        $this->assertSame(1, Notifications::where('receiver_id', $this->client->id)->count());
        $this->assertSame(1, Notifications::where('receiver_id', $member->id)->count());
    }

    // HUE-03 S2: a member removed from the organization loses the chat.
    public function test_a_removed_member_loses_the_chat_of_the_organization_reservation()
    {
        $member = $this->tenant('Luis', 'Miembro');
        $organization = Organization::factory()
            ->withMember($this->client, OrganizationRole::ADMIN)
            ->withMember($member, OrganizationRole::MEMBER)
            ->create();
        $reservation = $this->reservation(by: $member, attributes: ['organization_id' => $organization->id]);
        $conversationId = $this->openChat($member, $reservation)->json('conversation_id');

        $organization->users()->detach($member->id);

        // Even the member who booked it: access follows current membership.
        $this->openChat($member, $reservation)->assertForbidden();
        $this->write($member, $conversationId)->assertForbidden();
        $this->actingAs($member, 'sanctum')->getJson("/api/conversations/{$conversationId}/messages")->assertForbidden();
        $this->assertNull(
            collect($this->actingAs($member, 'sanctum')->getJson('/api/conversations')->json())->firstWhere('id', $conversationId)
        );

        // And is no longer notified.
        $this->write($this->manager, $conversationId, 'Aviso para la organización')->assertCreated();
        $this->assertSame(0, Notifications::where('receiver_id', $member->id)->count());
        $this->assertSame(1, Notifications::where('receiver_id', $this->client->id)->count());
    }

    // On a personal reservation only the tenant who booked it is the client side.
    public function test_a_personal_reservation_chat_is_only_for_its_tenant()
    {
        $reservation = $this->reservation();

        $this->openChat($this->tenant(), $reservation)->assertForbidden();
    }

    // The inbox shows the reservation chat with what the screen needs.
    public function test_the_inbox_summarizes_the_reservation_chat_for_each_viewer()
    {
        $reservation = $this->reservation(attributes: ['status' => 'canceled']);
        $conversationId = $this->openChat($this->client, $reservation)->json('conversation_id');

        $clientRow = collect($this->actingAs($this->client, 'sanctum')->getJson('/api/conversations')->assertOk()->json())
            ->firstWhere('id', $conversationId);

        $this->assertSame($reservation->id, $clientRow['reservation_chat']['reservation_id']);
        $this->assertSame('Bodega Norte', $clientRow['reservation_chat']['store_room_title']);
        $this->assertFalse($clientRow['reservation_chat']['chat_open']);
        $this->assertSame(ReservationChatService::CLOSED_FOR_CLIENT, $clientRow['reservation_chat']['closed_message']);
        $this->assertArrayNotHasKey('reservation', $clientRow);
        $this->assertNull($clientRow['inquiry_status']);

        $managerRow = collect($this->actingAs($this->manager, 'sanctum')->getJson('/api/conversations')->json())
            ->firstWhere('id', $conversationId);
        $this->assertSame(ReservationChatService::CLOSED_FOR_MANAGER, $managerRow['reservation_chat']['closed_message']);
    }

    // A reservation chat never replaces the general chat between the same two people.
    public function test_a_general_chat_is_still_a_separate_thread()
    {
        $reservation = $this->reservation();
        $reservationThread = $this->openChat($this->client, $reservation)->json('conversation_id');

        $general = $this->actingAs($this->client, 'sanctum')
            ->postJson('/api/conversations', ['user_id' => $this->manager->id])
            ->assertCreated()
            ->json('id');

        $this->assertNotSame($reservationThread, $general);
        $this->assertNull(collect($this->actingAs($this->client, 'sanctum')->getJson('/api/conversations')->json())
            ->firstWhere('id', $general)['reservation_chat']);
    }

    // Opening twice is idempotent: one thread, no duplicated participants.
    public function test_opening_twice_keeps_one_thread()
    {
        $reservation = $this->reservation();

        $first = $this->openChat($this->client, $reservation)->json('conversation_id');
        $second = $this->openChat($this->client, $reservation)->json('conversation_id');

        $this->assertSame($first, $second);
        $this->assertSame(2, Conversation::find($first)->users()->count());
    }

    private function ask(User $as, ?StoreRooms $room = null, string $body = '¿Tiene acceso para camiones?'): int
    {
        $room ??= $this->room;

        return $this->actingAs($as, 'sanctum')
            ->postJson("/api/store-rooms/{$room->id}/inquiries", ['body' => $body])
            ->assertCreated()
            ->json('conversation_id');
    }

    private function otherRoomOfTheSameManager(): StoreRooms
    {
        return StoreRooms::factory()->approved()->create([
            'landlord_id' => $this->room->landlord_id,
            'title' => 'Bodega Sur',
        ]);
    }

    // Booking the warehouse the client asked about continues that same thread.
    public function test_booking_the_warehouse_of_an_inquiry_reuses_that_inquiry_thread()
    {
        $inquiry = $this->ask($this->client);
        $reservation = $this->reservation();

        $chat = $this->openChat($this->client, $reservation)->assertOk()->json('conversation_id');

        $this->assertSame($inquiry, $chat);
        $this->assertSame(1, Conversation::count());
        $this->assertSame($reservation->id, Conversation::find($chat)->reservation_id);
        // The pre-booking question is part of the reservation chat history.
        $this->actingAs($this->client, 'sanctum')->getJson("/api/conversations/{$chat}/messages")
            ->assertJsonPath('data.0.body', '¿Tiene acceso para camiones?');
        // The manager lands on the same thread.
        $this->assertSame($chat, $this->openChat($this->manager, $reservation)->json('conversation_id'));
    }

    // Once booked it shows as the reservation chat, not as a pending inquiry.
    public function test_a_booked_inquiry_is_listed_as_the_reservation_chat()
    {
        $thread = $this->ask($this->client);
        $this->openChat($this->client, $this->reservation());

        $row = collect($this->actingAs($this->manager, 'sanctum')->getJson('/api/conversations')->json())
            ->firstWhere('id', $thread);

        $this->assertSame('Bodega Norte', $row['reservation_chat']['store_room_title']);
        $this->assertNull($row['inquiry_status']);
        $this->assertNull($row['pending_since']);
        $this->actingAs($this->manager, 'sanctum')->getJson('/api/conversations?type=inquiry')->assertJsonCount(0);
    }

    // An inquiry about another warehouse is never reused, even with the same manager.
    public function test_an_inquiry_about_another_warehouse_is_not_reused()
    {
        $otherInquiry = $this->ask($this->client, $this->otherRoomOfTheSameManager());

        $chat = $this->openChat($this->client, $this->reservation())->json('conversation_id');

        $this->assertNotSame($otherInquiry, $chat);
        $this->assertNull(Conversation::find($otherInquiry)->reservation_id);
    }

    // Another client's inquiry about the same warehouse is never taken.
    public function test_another_clients_inquiry_is_not_reused()
    {
        $someoneElsesInquiry = $this->ask($this->tenant());

        $chat = $this->openChat($this->client, $this->reservation())->json('conversation_id');

        $this->assertNotSame($someoneElsesInquiry, $chat);
    }

    // The members of an organization would read the tenant's personal inquiry.
    public function test_an_organization_reservation_does_not_take_the_personal_inquiry()
    {
        $inquiry = $this->ask($this->client);
        $organization = Organization::factory()->withMember($this->client, OrganizationRole::ADMIN)->create();
        $reservation = $this->reservation(attributes: ['organization_id' => $organization->id]);

        $chat = $this->openChat($this->client, $reservation)->json('conversation_id');

        $this->assertNotSame($inquiry, $chat);
        $this->assertNull(Conversation::find($inquiry)->reservation_id);
    }

    // An inquiry already tied to a booking is not moved to a second booking.
    public function test_a_second_reservation_of_the_same_warehouse_gets_its_own_chat()
    {
        $inquiry = $this->ask($this->client);
        $first = $this->openChat($this->client, $this->reservation())->json('conversation_id');
        $second = $this->openChat($this->client, $this->reservation(attributes: [
            'start_date' => today()->addMonths(2),
            'end_date' => today()->addMonths(3),
        ]))->json('conversation_id');

        $this->assertSame($inquiry, $first);
        $this->assertNotSame($first, $second);
    }

    // While the reservation chat is open, "Preguntar al gestor" writes there.
    public function test_a_new_question_during_the_rental_goes_to_the_reservation_chat()
    {
        $chat = $this->ask($this->client);
        $this->openChat($this->client, $this->reservation());

        $this->assertSame($chat, $this->ask($this->client, body: 'Otra pregunta'));
        $this->assertSame(1, Conversation::count());
    }

    // After the rental the chat is read-only, so a new question opens a new inquiry.
    public function test_a_new_question_after_the_rental_opens_a_new_inquiry()
    {
        $chat = $this->ask($this->client);
        $reservation = $this->reservation();
        $this->openChat($this->client, $reservation);
        $reservation->update(['start_date' => today()->subDays(10), 'end_date' => today()->subDay()]);

        $newInquiry = $this->ask($this->client, body: '¿Está disponible otra vez?');

        $this->assertNotSame($chat, $newInquiry);
        $this->assertNull(Conversation::find($newInquiry)->reservation_id);
        $this->assertSame(0, Message::where('conversation_id', $chat)->where('body', '¿Está disponible otra vez?')->count());
    }
}
