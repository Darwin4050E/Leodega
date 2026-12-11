<?php

namespace App\Http\Controllers;

use App\Http\Requests\StoreConversationRequest;
use App\Models\Conversation;
use App\Models\Message;
use Illuminate\Http\Request;

class ConversationController extends Controller
{
    // Listar chats del usuario. HUC-04: cada chat trae la bodega consultada
    // (null en un chat general) y ?type=inquiry deja solo las consultas
    // ("Mis consultas").
    public function index(Request $request)
    {
        return Conversation::whereHas('users', function ($q) {
            $q->where('user_id', auth()->id());
        })
            ->when($request->query('type') === 'inquiry', fn ($q) => $q->whereNotNull('store_room_id'))
            ->with(['users:id,name,lastname', 'lastMessage', 'storeRoom:id,title'])
            ->withCount([
                'messages as unread_count' => function ($q) {
                    $q->where('is_read', false)
                        ->where('sender_id', '!=', auth()->id());
                },
            ])
            ->orderByDesc(
                Message::select('created_at')
                    ->whereColumn('conversation_id', 'conversations.id')
                    ->latest()
                    ->limit(1)
            )
            ->get();
    }

    // Crear conversación (1 a 1)
    public function store(StoreConversationRequest $request)
    {
        $authId = auth()->id();

        // Buscar si ya existe conversación general entre ambos. HUC-04: los
        // hilos de consulta (store_room_id) son por bodega y no se reutilizan aquí.
        $conversation = Conversation::whereNull('store_room_id')->whereHas('users', function ($q) use ($authId) {
            $q->where('user_id', $authId);
        })
            ->whereHas('users', function ($q) use ($request) {
                $q->where('user_id', $request->user_id);
            })
            ->first();

        if ($conversation) {
            return $conversation;
        }

        $conversation = Conversation::create();

        $conversation->users()->attach([
            $authId,
            $request->user_id,
        ]);

        return $conversation;
    }
}
