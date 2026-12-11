<?php

namespace App\Services;

use App\Enums\NotificationType;
use App\Exceptions\StoreRoomInquiryException;
use App\Models\Conversation;
use App\Models\Message;
use App\Models\StoreRooms;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * HUC-04: a client asks the manager of a warehouse a question before booking.
 *
 * Each (client, warehouse) pair has ONE inquiry thread: the first question
 * creates it, later questions are appended to it. A thread is a regular
 * conversation with `store_room_id` set, so the existing chat endpoints
 * (messages, mark as read) keep working on it unchanged.
 */
class StoreRoomInquiryService
{
    public const SENT_MESSAGE = 'Tu mensaje fue enviado. El gestor responderá pronto.';

    private const NOTIFICATION_PREVIEW_LENGTH = 80;

    public function __construct(
        private ReservationChatService $reservationChats = new ReservationChatService,
    ) {}

    /**
     * @return array{conversation: Conversation, message: Message}
     *
     * @throws StoreRoomInquiryException
     */
    public function send(User $client, int $storeRoomId, string $body): array
    {
        $room = $this->publishedRoomOrFail($storeRoomId);
        $managerId = (int) $room->landlord->user_id;

        if ($managerId === $client->id) {
            throw StoreRoomInquiryException::ownStoreRoom();
        }

        [$conversation, $message] = DB::transaction(function () use ($client, $room, $managerId, $body) {
            $conversation = $this->threadFor($client, $room->id)
                ?? $this->openThread($client, $room->id, $managerId);

            $message = Message::create([
                'conversation_id' => $conversation->id,
                'sender_id' => $client->id,
                'body' => $body,
            ]);

            // The list orders by the latest message; touching keeps updated_at meaningful too.
            $conversation->touch();

            return [$conversation, $message];
        });

        NotificationService::send(
            $client->id,
            $managerId,
            NotificationType::STORE_ROOM_INQUIRY,
            "Nueva consulta sobre {$room->title}",
            trim("{$client->name} {$client->lastname}").': '.Str::limit($body, self::NOTIFICATION_PREVIEW_LENGTH),
            [
                'conversation_id' => $conversation->id,
                'store_room_id' => $room->id,
                'message_id' => $message->id,
            ]
        );

        return ['conversation' => $conversation, 'message' => $message];
    }

    /**
     * The caller's inquiry thread about a warehouse, or null when they never
     * asked about it. Only the caller's own thread is ever returned.
     */
    public function threadFor(User $client, int $storeRoomId): ?Conversation
    {
        // HUC-06: an inquiry may have become the chat of a reservation of this
        // warehouse. It stays the thread while that chat can be written in; once
        // it is read-only (the rental ended), a new question opens a new inquiry.
        return Conversation::where('store_room_id', $storeRoomId)
            ->whereHas('users', fn ($q) => $q->where('user_id', $client->id))
            ->with('reservation')
            ->orderBy('id')
            ->get()
            ->first(fn (Conversation $thread) => $thread->reservation === null
                || $this->reservationChats->isOpen($thread->reservation));
    }

    private function openThread(User $client, int $storeRoomId, int $managerId): Conversation
    {
        $conversation = Conversation::create(['store_room_id' => $storeRoomId]);
        $conversation->users()->attach([$client->id, $managerId]);

        return $conversation;
    }

    /**
     * Same visibility rule as the public catalog: only approved, not deleted
     * warehouses can be asked about. A missing and an unpublished id get the
     * same 404.
     */
    private function publishedRoomOrFail(int $storeRoomId): StoreRooms
    {
        $room = StoreRooms::with('landlord')
            ->whereKey($storeRoomId)
            ->where('publication_status', 'approved')
            ->first();

        if (! $room || ! $room->landlord) {
            throw StoreRoomInquiryException::notAvailable();
        }

        return $room;
    }
}
