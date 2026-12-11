<?php

namespace App\Http\Controllers;

use App\Enums\NotificationType;
use App\Http\Requests\StoreMessageRequest;
use App\Models\Conversation;
use App\Models\Message;
use App\Services\NotificationService;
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
    public function store(StoreMessageRequest $request, Conversation $conversation)
    {
        Gate::authorize('view', $conversation);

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

        $conversation->users
            ->where('id', '!=', auth()->id())
            ->each(function ($user) use ($conversation, $message, $preview) {
                NotificationService::send(
                    auth()->id(),          // quien envía
                    $user->id,             // quien recibe
                    NotificationType::MESSAGE,
                    'Nuevo mensaje',
                    $preview,
                    [
                        'conversation_id' => $conversation->id,
                        'message_id' => $message->id,
                        // HUC-04: lets the receiver see which warehouse an inquiry is about.
                        'store_room_id' => $conversation->store_room_id,
                    ]
                );
            });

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
