<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Conversation extends Model
{
    use HasFactory;

    // HUC-04 / HUC-06: set only by StoreRoomInquiryService and
    // ReservationChatService, never from request data.
    protected $fillable = ['store_room_id', 'reservation_id'];

    /**
     * HUC-06 / HUG-03: the reservation this chat belongs to; null otherwise.
     *
     * @return BelongsTo<Reservations, $this>
     */
    public function reservation(): BelongsTo
    {
        return $this->belongsTo(Reservations::class, 'reservation_id');
    }

    /**
     * HUC-04: the warehouse a pre-booking inquiry is about; null on a general chat.
     *
     * @return BelongsTo<StoreRooms, $this>
     */
    public function storeRoom(): BelongsTo
    {
        return $this->belongsTo(StoreRooms::class, 'store_room_id')->withTrashed();
    }

    /**
     * @return BelongsToMany<User, $this>
     */
    public function users(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'conversation_user');
    }

    /**
     * @return HasMany<Message, $this>
     */
    public function messages(): HasMany
    {
        return $this->hasMany(Message::class);
    }

    /**
     * @return HasOne<Message, $this>
     */
    public function lastMessage(): HasOne
    {
        return $this->hasOne(Message::class)->latestOfMany();
    }

    public function unreadMessagesFor($userId)
    {
        return $this->messages()
            ->where('sender_id', '!=', $userId)
            ->where('is_read', false);
    }
}
