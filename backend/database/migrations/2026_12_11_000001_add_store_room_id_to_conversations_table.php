<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * HUC-04: a pre-booking inquiry is a conversation tied to the warehouse the
 * client asked about. Existing conversations keep `store_room_id = null` and
 * stay general chats. If the warehouse row is ever removed the thread
 * survives as a general chat (nullOnDelete), so no message is lost.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('conversations', function (Blueprint $table) {
            $table->foreignId('store_room_id')
                ->nullable()
                ->after('id')
                ->constrained('storeRooms')
                ->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('conversations', function (Blueprint $table) {
            $table->dropConstrainedForeignId('store_room_id');
        });
    }
};
