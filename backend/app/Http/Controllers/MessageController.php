<?php

namespace App\Http\Controllers;

use App\Enums\NotificationType;
use App\Http\Requests\StoreMessageRequest;
use App\Models\Conversation;
use App\Models\Message;
use App\Services\NotificationService;
use App\Services\ReservationChatService;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;

class MessageController extends Controller
{
    // Mensajes de una conversación
    public function index(Conversation $conversation)
    {
        Gate::authorize('view', $conversation);

        return $conversation
            ->messages()
            ->with('sender:id,name')
            ->orderBy('created_at', 'asc')
            ->paginate(20);
    }

    // Enviar mensaje
    public function store(StoreMessageRequest $request, Conversation $conversation, ReservationChatService $chats)
    {
        Gate::authorize('view', $conversation);

        // HUC-06 S2 / HUG-03 S3: outside the active period the reservation
        // chat is read-only, also for a request that skips the disabled field.
        $reservation = $conversation->reservation;
        if ($reservation !== null && ! $chats->isOpen($reservation)) {
            return response()->json([
                'message' => $chats->closedMessageFor($request->user(), $reservation),
            ], 422);
        }

        $file = $request->file('file');

        $message = Message::create([
            'conversation_id' => $conversation->id,
            'sender_id' => auth()->id(),
            'body' => $request->filled('body') ? $request->body : null,
            'file_path' => $file?->store('messages', 'public'),
            'file_type' => $file?->getClientMimeType(),
            'file_name' => $file?->getClientOriginalName(),
        ]);

        $preview = $message->body !== null ? Str::limit($message->body, 50) : 'Te envió un archivo';
        $title = 'Nuevo mensaje';
        $recipientIds = $conversation->users->where('id', '!=', auth()->id())->pluck('id')->all();

        // HUG-03 S2: a reservation message names who wrote and which booking;
        // a removed organization member in the thread is not notified.
        if ($reservation !== null) {
            $reservation->loadMissing('storeRooms');
            $sender = $request->user();
            $title = 'Nuevo mensaje sobre la reserva de '.($reservation->storeRooms->title ?? 'tu bodega');
            $preview = trim("{$sender->name} {$sender->lastname}").': '.$preview;
            $recipientIds = $chats->recipients($conversation, $reservation, (int) auth()->id());
        }

        foreach ($recipientIds as $recipientId) {
            NotificationService::send(
                auth()->id(),          // quien envía
                $recipientId,          // quien recibe
                NotificationType::MESSAGE,
                $title,
                $preview,
                [
                    'conversation_id' => $conversation->id,
                    'message_id' => $message->id,
                    // HUC-04: lets the receiver see which warehouse an inquiry is about.
                    'store_room_id' => $conversation->store_room_id,
                    // HUC-06 / HUG-03: the reservation a chat message belongs to.
                    'reservation_id' => $conversation->reservation_id,
                ]
            );
        }

        return $message;

    }

    // Marcar mensajes como leídos
    public function markRead(Conversation $conversation)
    {
        Gate::authorize('view', $conversation);

        Message::where('conversation_id', $conversation->id)
            ->where('sender_id', '!=', auth()->id())
            ->where('is_read', false)
            ->update(['is_read' => true]);

        return response()->json(['ok' => true]);
    }
}
