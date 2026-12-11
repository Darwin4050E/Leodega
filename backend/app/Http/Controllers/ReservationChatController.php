<?php

namespace App\Http\Controllers;

use App\Models\Reservations;
use App\Services\ReservationChatService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * HUC-06 / HUG-03: opens the chat of a reservation from its detail. The
 * client (or, on an organization booking, any current member) and the
 * manager of the warehouse share one thread per reservation.
 */
class ReservationChatController extends Controller
{
    public const FORBIDDEN_MESSAGE = 'No tienes acceso al chat de esta reserva';

    public function __construct(private ReservationChatService $chats) {}

    // POST /reservations/{id}/chat: finds or opens the thread (idempotent).
    public function open(Request $request, string $id): JsonResponse
    {
        $user = $request->user();
        $reservation = Reservations::find($id);

        // A foreign and a nonexistent reservation answer the same, so the
        // endpoint never reveals which ids exist.
        if (! $reservation || ! $this->chats->canAccess($user, $reservation)) {
            return response()->json(['message' => self::FORBIDDEN_MESSAGE], 403);
        }

        $conversation = $this->chats->open($user, $reservation);

        return response()->json([
            'conversation_id' => $conversation->id,
            'chat_open' => $this->chats->isOpen($reservation),
            'closed_message' => $this->chats->closedMessageFor($user, $reservation),
        ]);
    }
}
