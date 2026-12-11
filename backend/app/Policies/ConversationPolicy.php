<?php

namespace App\Policies;

use App\Models\Conversation;
use App\Models\User;
use App\Services\ReservationChatService;

class ConversationPolicy
{
    /**
     * Formaliza el check manual que antes vivía duplicado en
     * MessageController (authorizeConversation() y el condicional propio de
     * markRead): solo un participante de la conversación puede verla,
     * mandar mensajes o marcarlos como leídos.
     */
    public function view(User $user, Conversation $conversation): bool
    {
        if (! $conversation->users()->where('user_id', $user->id)->exists()) {
            return false;
        }

        // HUC-06 / HUG-03: on a reservation chat being a participant is not
        // enough; access is re-checked live, so a member removed from the
        // organization can no longer read or write in its reservation chats.
        if ($conversation->reservation_id !== null) {
            $reservation = $conversation->reservation;

            return $reservation !== null && app(ReservationChatService::class)->canAccess($user, $reservation);
        }

        return true;
    }
}
