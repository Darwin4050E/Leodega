<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * HUC-06 / HUG-03: the chat of a reservation is a conversation tied to it,
 * one per reservation (unique). Existing conversations keep
 * `reservation_id = null`. If the reservation row is ever removed the thread
 * survives as a general chat (nullOnDelete), so no message is lost.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('conversations', function (Blueprint $table) {
            $table->foreignId('reservation_id')
                ->nullable()
                ->unique()
                ->after('store_room_id')
                ->constrained('reservations')
                ->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('conversations', function (Blueprint $table) {
            $table->dropUnique(['reservation_id']);
            $table->dropConstrainedForeignId('reservation_id');
        });
    }
};
