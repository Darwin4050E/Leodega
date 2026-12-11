<?php

namespace Tests\Feature;

use App\Models\Conversation;
use App\Models\Landlords;
use App\Models\Message;
use App\Models\StoreRooms;
use App\Models\Tenants;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/**
 * HUG-01: the manager sees each pre-booking inquiry as pending or answered
 * (scenario 2) and when the oldest unanswered client message arrived, so
 * pending inquiries can be ordered oldest first (scenario 3).
 * GET /conversations: `inquiry_status` and `pending_since`.
 */
class InquiryReplyStatusTest extends TestCase
{
    use RefreshDatabase;

    private User $manager;

    private StoreRooms $room;

    protected function setUp(): void
    {
        parent::setUp();

        $this->manager = User::factory()->create(['role' => 'landlord', 'state' => 'active']);
        $landlord = Landlords::factory()->create(['user_id' => $this->manager->id]);
        $this->room = StoreRooms::factory()->approved()->create(['landlord_id' => $landlord->id]);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function tenant(): User
    {
        $user = User::factory()->create(['role' => 'tenant', 'state' => 'active']);
        Tenants::factory()->create(['user_id' => $user->id]);

        return $user;
    }

    private function inquiry(User $client, ?StoreRooms $room = null): Conversation
    {
        $room ??= $this->room;
        $conversation = Conversation::create(['store_room_id' => $room->id]);
        $conversation->users()->attach([$client->id, $room->landlord->user_id]);

        return $conversation;
    }

    private function say(Conversation $conversation, User $sender, string $at): Message
    {
        Carbon::setTestNow($at);

        return Message::create([
            'conversation_id' => $conversation->id,
            'sender_id' => $sender->id,
            'body' => 'Mensaje',
        ]);
    }

    private function listFor(User $user): TestResponse
    {
        Carbon::setTestNow();

        return $this->actingAs($user, 'sanctum')->getJson('/api/conversations')->assertOk();
    }

    /** @return array<string, mixed>|null */
    private function row(TestResponse $response, Conversation $conversation): ?array
    {
        return collect($response->json())->firstWhere('id', $conversation->id);
    }

    // Scenario 3: a new inquiry waits for the manager since its first message.
    public function test_an_unanswered_inquiry_is_pending_since_its_first_client_message()
    {
        $client = $this->tenant();
        $thread = $this->inquiry($client);
        $this->say($thread, $client, '2026-12-01 09:00:00');
        $this->say($thread, $client, '2026-12-01 10:00:00');

        $row = $this->row($this->listFor($this->manager), $thread);

        $this->assertSame('pending', $row['inquiry_status']);
        $this->assertStringStartsWith('2026-12-01 09:00:00', $row['pending_since']);
    }

    // Scenario 2: the manager's reply marks the inquiry as answered.
    public function test_a_manager_reply_marks_the_inquiry_answered()
    {
        $client = $this->tenant();
        $thread = $this->inquiry($client);
        $this->say($thread, $client, '2026-12-01 09:00:00');
        $this->say($thread, $this->manager, '2026-12-01 11:00:00');

        $row = $this->row($this->listFor($this->manager), $thread);

        $this->assertSame('answered', $row['inquiry_status']);
        $this->assertNull($row['pending_since']);
    }

    // A new client message after the reply makes it pending again, counted
    // from that new message, not from the already-answered first one.
    public function test_a_client_follow_up_after_the_reply_is_pending_again_from_the_follow_up()
    {
        $client = $this->tenant();
        $thread = $this->inquiry($client);
        $this->say($thread, $client, '2026-12-01 09:00:00');
        $this->say($thread, $this->manager, '2026-12-01 11:00:00');
        $this->say($thread, $client, '2026-12-02 08:30:00');

        $row = $this->row($this->listFor($this->manager), $thread);

        $this->assertSame('pending', $row['inquiry_status']);
        $this->assertStringStartsWith('2026-12-02 08:30:00', $row['pending_since']);
    }

    // The order is decided by id, so a reply in the same second still counts.
    public function test_a_reply_in_the_same_second_as_the_question_answers_it()
    {
        $client = $this->tenant();
        $thread = $this->inquiry($client);
        $this->say($thread, $client, '2026-12-01 09:00:00');
        $this->say($thread, $this->manager, '2026-12-01 09:00:00');

        $this->assertSame('answered', $this->row($this->listFor($this->manager), $thread)['inquiry_status']);
    }

    // The client sees the same status on their side ("Mis consultas").
    public function test_the_client_sees_the_same_status()
    {
        $client = $this->tenant();
        $thread = $this->inquiry($client);
        $this->say($thread, $client, '2026-12-01 09:00:00');

        $this->assertSame('pending', $this->row($this->listFor($client), $thread)['inquiry_status']);

        $this->say($thread, $this->manager, '2026-12-01 10:00:00');

        $this->assertSame('answered', $this->row($this->listFor($client), $thread)['inquiry_status']);
    }

    // Each inquiry is measured against the manager of its own warehouse.
    public function test_status_uses_the_manager_of_each_warehouse()
    {
        $otherManager = User::factory()->create(['role' => 'landlord', 'state' => 'active']);
        $otherRoom = StoreRooms::factory()->approved()->create([
            'landlord_id' => Landlords::factory()->create(['user_id' => $otherManager->id])->id,
        ]);
        $client = $this->tenant();

        $mine = $this->inquiry($client);
        $this->say($mine, $client, '2026-12-01 09:00:00');
        $theirs = $this->inquiry($client, $otherRoom);
        $this->say($theirs, $client, '2026-12-01 09:00:00');
        $this->say($theirs, $otherManager, '2026-12-01 10:00:00');

        $response = $this->listFor($client);

        $this->assertSame('pending', $this->row($response, $mine)['inquiry_status']);
        $this->assertSame('answered', $this->row($response, $theirs)['inquiry_status']);

        // A manager never sees another manager's inquiries.
        $this->assertNull($this->row($this->listFor($this->manager), $theirs));
    }

    // A general chat is not an inquiry: no status, no date.
    public function test_a_general_chat_has_no_inquiry_status()
    {
        $client = $this->tenant();
        $chat = Conversation::create();
        $chat->users()->attach([$client->id, $this->manager->id]);
        $this->say($chat, $client, '2026-12-01 09:00:00');

        $row = $this->row($this->listFor($this->manager), $chat);

        $this->assertNull($row['inquiry_status']);
        $this->assertNull($row['pending_since']);
    }

    // The ?type=inquiry filter keeps the new fields.
    public function test_the_inquiry_filter_keeps_the_status()
    {
        $client = $this->tenant();
        $thread = $this->inquiry($client);
        $this->say($thread, $client, '2026-12-01 09:00:00');

        Carbon::setTestNow();
        $response = $this->actingAs($this->manager, 'sanctum')->getJson('/api/conversations?type=inquiry')->assertOk();

        $response->assertJsonCount(1);
        $response->assertJsonPath('0.inquiry_status', 'pending');
    }
}
