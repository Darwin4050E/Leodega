<?php

namespace Tests\Feature;

use App\Enums\NotificationType;
use App\Models\Conversation;
use App\Models\Landlords;
use App\Models\Message;
use App\Models\Notifications;
use App\Models\StoreRooms;
use App\Models\Tenants;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/**
 * HUC-04: a client sends a question to the manager of a warehouse before
 * booking. POST /store-rooms/{id}/inquiries, GET /store-rooms/{id}/inquiry and
 * the inquiry side of GET /conversations.
 */
class StoreRoomInquiryTest extends TestCase
{
    use RefreshDatabase;

    private User $client;

    private User $manager;

    private StoreRooms $room;

    protected function setUp(): void
    {
        parent::setUp();

        $this->client = $this->tenant('Ana', 'Torres');
        $this->manager = User::factory()->create(['role' => 'landlord', 'state' => 'active']);
        $landlord = Landlords::factory()->create(['user_id' => $this->manager->id]);
        $this->room = StoreRooms::factory()->approved()->create([
            'landlord_id' => $landlord->id,
            'title' => 'Bodega Norte',
        ]);
    }

    private function tenant(string $name = 'Cliente', string $lastname = 'Prueba'): User
    {
        $user = User::factory()->create(['role' => 'tenant', 'state' => 'active', 'name' => $name, 'lastname' => $lastname]);
        Tenants::factory()->create(['user_id' => $user->id]);

        return $user;
    }

    private function ask(User $as, string $body = '¿La bodega tiene acceso para camiones?', ?int $roomId = null): TestResponse
    {
        $roomId ??= $this->room->id;

        return $this->actingAs($as, 'sanctum')->postJson("/api/store-rooms/{$roomId}/inquiries", ['body' => $body]);
    }

    // Scenario 1
    public function test_a_client_sends_an_inquiry_and_gets_the_confirmation()
    {
        $response = $this->ask($this->client)
            ->assertCreated()
            ->assertJsonPath('message', 'Tu mensaje fue enviado. El gestor responderá pronto.');

        $conversation = Conversation::sole();
        $this->assertSame($this->room->id, $conversation->store_room_id);
        $this->assertSame($conversation->id, $response->json('conversation_id'));
        $this->assertEqualsCanonicalizing(
            [$this->client->id, $this->manager->id],
            $conversation->users()->pluck('user.id')->all()
        );

        $message = Message::sole();
        $this->assertSame($this->client->id, $message->sender_id);
        $this->assertSame('¿La bodega tiene acceso para camiones?', $message->body);
    }

    // Scenario 1
    public function test_the_manager_is_notified_with_the_client_and_the_warehouse()
    {
        $this->ask($this->client)->assertCreated();

        $notification = Notifications::where('receiver_id', $this->manager->id)->sole();
        $this->assertSame(NotificationType::STORE_ROOM_INQUIRY->value, $notification->type);
        $this->assertSame('Nueva consulta sobre Bodega Norte', $notification->title);
        $this->assertStringContainsString('Ana Torres', $notification->body);
        $this->assertStringContainsString('acceso para camiones', $notification->body);
        $this->assertSame($this->room->id, $notification->data['store_room_id']);
    }

    // Scenario 2: the client keeps the conversation going in the same thread
    public function test_a_second_inquiry_about_the_same_warehouse_reuses_the_thread()
    {
        $first = $this->ask($this->client)->json('conversation_id');
        $second = $this->ask($this->client, '¿Y tiene vigilancia nocturna?')->json('conversation_id');

        $this->assertSame($first, $second);
        $this->assertSame(1, Conversation::count());
        $this->assertSame(2, Message::count());
    }

    public function test_an_inquiry_about_another_warehouse_of_the_same_manager_opens_another_thread()
    {
        $other = StoreRooms::factory()->approved()->create(['landlord_id' => $this->room->landlord_id]);

        $first = $this->ask($this->client)->json('conversation_id');
        $second = $this->ask($this->client, 'Otra pregunta', $other->id)->json('conversation_id');

        $this->assertNotSame($first, $second);
    }

    public function test_two_clients_get_separate_threads_about_the_same_warehouse()
    {
        $first = $this->ask($this->client)->json('conversation_id');
        $second = $this->ask($this->tenant())->json('conversation_id');

        $this->assertNotSame($first, $second);
    }

    public function test_the_inquiry_thread_is_not_reused_by_the_general_chat()
    {
        $inquiry = $this->ask($this->client)->json('conversation_id');

        $general = $this->actingAs($this->client, 'sanctum')
            ->postJson('/api/conversations', ['user_id' => $this->manager->id])
            ->assertCreated()
            ->json('id');

        $this->assertNotSame($inquiry, $general);
    }

    // Scenario 2: the manager answers through the existing chat and the client reads it
    public function test_the_manager_can_answer_in_the_thread_and_the_client_reads_it_in_order()
    {
        $conversationId = $this->ask($this->client)->json('conversation_id');

        $this->actingAs($this->manager, 'sanctum')
            ->postJson("/api/conversations/{$conversationId}/messages", ['body' => 'Sí, tiene rampa de carga.'])
            ->assertSuccessful();

        $messages = $this->actingAs($this->client, 'sanctum')
            ->getJson("/api/conversations/{$conversationId}/messages")
            ->assertOk()
            ->json('data');

        $this->assertSame(
            ['¿La bodega tiene acceso para camiones?', 'Sí, tiene rampa de carga.'],
            array_column($messages, 'body')
        );
        $this->assertSame([$this->client->id, $this->manager->id], array_column($messages, 'sender_id'));
    }

    // Scenario 3
    public function test_a_visitor_without_a_session_gets_401()
    {
        $this->postJson("/api/store-rooms/{$this->room->id}/inquiries", ['body' => 'Hola'])->assertUnauthorized();

        $this->assertSame(0, Conversation::count());
    }

    public function test_a_manager_or_an_admin_cannot_send_an_inquiry()
    {
        $this->ask($this->manager)->assertForbidden();
        $this->ask(User::factory()->create(['role' => 'admin', 'state' => 'active']))->assertForbidden();

        $this->assertSame(0, Conversation::count());
    }

    public function test_an_empty_or_too_long_question_is_rejected()
    {
        $this->ask($this->client, '')->assertStatus(422)->assertJsonValidationErrors('body');
        $this->ask($this->client, '   ')->assertStatus(422)->assertJsonValidationErrors('body');
        $this->ask($this->client, str_repeat('a', 2001))->assertStatus(422)->assertJsonValidationErrors('body');

        $this->assertSame(0, Conversation::count());
    }

    public function test_a_pending_or_missing_warehouse_is_the_same_404()
    {
        $pending = StoreRooms::factory()->create(['landlord_id' => $this->room->landlord_id]);

        $this->ask($this->client, 'Hola', $pending->id)
            ->assertNotFound()
            ->assertJsonPath('message', 'Esta bodega no existe o ya no está disponible');
        $this->ask($this->client, 'Hola', 999999)->assertNotFound();

        $this->assertSame(0, Conversation::count());
    }

    public function test_a_deleted_warehouse_is_a_404()
    {
        $this->room->delete();

        $this->ask($this->client)->assertNotFound();
    }

    public function test_a_client_who_also_manages_the_warehouse_cannot_ask_themselves()
    {
        // Edge case: the same account owns the landlord profile of the room.
        Landlords::where('id', $this->room->landlord_id)->update(['user_id' => $this->client->id]);

        $this->ask($this->client)
            ->assertStatus(422)
            ->assertJsonPath('message', 'No puedes enviar una consulta sobre tu propia bodega');
    }

    public function test_show_returns_the_callers_own_thread_or_null()
    {
        $this->actingAs($this->client, 'sanctum')
            ->getJson("/api/store-rooms/{$this->room->id}/inquiry")
            ->assertOk()
            ->assertExactJson(['conversation_id' => null]);

        $conversationId = $this->ask($this->client)->json('conversation_id');

        $this->actingAs($this->client, 'sanctum')
            ->getJson("/api/store-rooms/{$this->room->id}/inquiry")
            ->assertExactJson(['conversation_id' => $conversationId]);

        // Another client never sees it.
        $this->actingAs($this->tenant(), 'sanctum')
            ->getJson("/api/store-rooms/{$this->room->id}/inquiry")
            ->assertExactJson(['conversation_id' => null]);
    }

    // "Mis consultas"
    public function test_the_conversation_list_carries_the_warehouse_and_can_keep_only_inquiries()
    {
        $inquiryId = $this->ask($this->client)->json('conversation_id');
        $generalId = $this->actingAs($this->client, 'sanctum')
            ->postJson('/api/conversations', ['user_id' => $this->manager->id])
            ->json('id');

        $all = $this->actingAs($this->client, 'sanctum')->getJson('/api/conversations')->assertOk()->json();
        $this->assertEqualsCanonicalizing([$inquiryId, $generalId], array_column($all, 'id'));
        $byId = collect($all)->keyBy('id');
        $this->assertSame(['id' => $this->room->id, 'title' => 'Bodega Norte'], $byId[$inquiryId]['store_room']);
        $this->assertNull($byId[$generalId]['store_room']);

        $inquiries = $this->actingAs($this->client, 'sanctum')->getJson('/api/conversations?type=inquiry')->json();
        $this->assertSame([$inquiryId], array_column($inquiries, 'id'));
    }

    public function test_the_manager_sees_the_inquiry_in_their_list_with_the_warehouse()
    {
        $conversationId = $this->ask($this->client)->json('conversation_id');

        $list = $this->actingAs($this->manager, 'sanctum')->getJson('/api/conversations?type=inquiry')->json();

        $this->assertSame([$conversationId], array_column($list, 'id'));
        $this->assertSame('Bodega Norte', $list[0]['store_room']['title']);
        $this->assertSame(1, $list[0]['unread_count']);
    }

    // Attachments in the chat (the web already sent them; the API dropped them)
    public function test_a_message_can_carry_an_attachment_without_text()
    {
        Storage::fake('public');
        $conversationId = $this->ask($this->client)->json('conversation_id');

        $response = $this->actingAs($this->client, 'sanctum')
            ->post("/api/conversations/{$conversationId}/messages", [
                'file' => UploadedFile::fake()->create('plano.pdf', 100, 'application/pdf'),
            ], ['Accept' => 'application/json'])
            ->assertSuccessful();

        $message = Message::latest('id')->first();
        $this->assertNull($message->body);
        $this->assertSame('plano.pdf', $message->file_name);
        $this->assertSame('application/pdf', $message->file_type);
        Storage::disk('public')->assertExists($message->file_path);
        $this->assertStringEndsWith('storage/'.$message->file_path, $response->json('file_url'));
    }

    public function test_a_message_without_text_or_attachment_is_rejected()
    {
        $conversationId = $this->ask($this->client)->json('conversation_id');

        $this->actingAs($this->client, 'sanctum')
            ->postJson("/api/conversations/{$conversationId}/messages", [])
            ->assertStatus(422)
            ->assertJsonValidationErrors('body');
    }
}
