<?php

namespace App\Http\Controllers;

use App\Http\Requests\StoreConversationRequest;
use App\Models\Conversation;
use App\Models\Message;
use App\Services\ReservationChatService;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ConversationController extends Controller
{
    // Listar chats del usuario. HUC-04: cada chat trae la bodega consultada
    // (null en un chat general) y ?type=inquiry deja solo las consultas
    // ("Mis consultas").
    //
    // HUG-01: cada consulta trae además `inquiry_status` ('pending' si el
    // cliente espera respuesta del gestor, 'answered' si no) y `pending_since`
    // (el primer mensaje del cliente que sigue sin respuesta), para que el
    // gestor priorice las más antiguas. En un chat general ambos son null.
    //
    // HUC-06 / HUG-03: un chat de reserva trae `reservation_chat` (bodega,
    // fechas, si se puede escribir y el aviso de solo lectura para quien
    // mira). Un chat de reserva al que el usuario ya no tiene acceso (miembro
    // eliminado de la organización) no aparece.
    public function index(Request $request, ReservationChatService $chats)
    {
        $user = $request->user();

        $conversations = Conversation::whereHas('users', function ($q) {
            $q->where('user_id', auth()->id());
        })
            ->when($request->query('type') === 'inquiry', fn ($q) => $q->whereNotNull('store_room_id')->whereNull('reservation_id'))
            ->addSelect(['pending_since' => $this->pendingSinceSubquery()])
            ->with([
                'users:id,name,lastname',
                'lastMessage',
                'storeRoom:id,title',
                'reservation:id,store_room_id,tenant_id,organization_id,start_date,end_date,status',
                'reservation.storeRooms' => fn ($q) => $q->withTrashed()->select('id', 'title'),
            ])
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

        return $conversations
            ->filter(fn (Conversation $conversation) => $conversation->reservation_id === null
                || ($conversation->reservation !== null && $chats->canAccess($user, $conversation->reservation)))
            ->each(function (Conversation $conversation) use ($user, $chats) {
                $conversation->setAttribute('inquiry_status', match (true) {
                    $conversation->store_room_id === null, $conversation->reservation_id !== null => null,
                    $conversation->getAttribute('pending_since') !== null => 'pending',
                    default => 'answered',
                });
                // An inquiry that became a reservation chat is no longer an inquiry.
                if ($conversation->reservation_id !== null) {
                    $conversation->setAttribute('pending_since', null);
                }

                $reservation = $conversation->reservation;
                $conversation->setAttribute('reservation_chat', $reservation === null ? null : [
                    'reservation_id' => $reservation->id,
                    'store_room_title' => $reservation->storeRooms?->title,
                    'start_date' => $reservation->start_date,
                    'end_date' => $reservation->end_date,
                    'chat_open' => $chats->isOpen($reservation),
                    'closed_message' => $chats->closedMessageFor($user, $reservation),
                ]);
                // The raw relation is summarized above; it is not sent as is.
                $conversation->unsetRelation('reservation');
            })
            ->values();
    }

    /**
     * HUG-01: fecha del primer mensaje del cliente que el gestor aún no
     * respondió, es decir, el más antiguo que no tiene ningún mensaje del
     * gestor después (por id, no por hora, para no empatar en el mismo
     * segundo). null si todo está respondido o si no es una consulta: en un
     * chat general no hay bodega, así que no hay gestor que comparar.
     */
    private function pendingSinceSubquery(): Builder
    {
        // Usuario gestor dueño de la bodega consultada.
        $managerUserId = fn (Builder $q) => $q->select('landlords.user_id')
            ->from('storeRooms')
            ->join('landlords', 'landlords.id', '=', 'storeRooms.landlord_id')
            ->whereColumn('storeRooms.id', 'conversations.store_room_id')
            ->limit(1);

        return DB::table('messages as pending')
            ->selectRaw('min(pending.created_at)')
            ->whereColumn('pending.conversation_id', 'conversations.id')
            ->where('pending.sender_id', '!=', $managerUserId)
            ->whereNotExists(fn (Builder $q) => $q->selectRaw('1')
                ->from('messages as reply')
                ->whereColumn('reply.conversation_id', 'pending.conversation_id')
                ->whereColumn('reply.id', '>', 'pending.id')
                ->where('reply.sender_id', $managerUserId));
    }

    // Crear conversación (1 a 1)
    public function store(StoreConversationRequest $request)
    {
        $authId = auth()->id();

        // Buscar si ya existe conversación general entre ambos. HUC-04: los
        // hilos de consulta (store_room_id) son por bodega y no se reutilizan aquí.
        $conversation = Conversation::whereNull('store_room_id')->whereNull('reservation_id')->whereHas('users', function ($q) use ($authId) {
            $q->where('user_id', $authId);
        })
            ->whereHas('users', function ($q) use ($request) {
                $q->where('user_id', $request->user_id);
            })
            ->first();

        if (! $conversation) {
            $conversation = Conversation::create();

            $conversation->users()->attach([
                $authId,
                $request->user_id,
            ]);
        }

        // Same shape as index(): the chat header reads the participants.
        return $conversation->load(['users:id,name,lastname', 'storeRoom:id,title']);
    }
}
