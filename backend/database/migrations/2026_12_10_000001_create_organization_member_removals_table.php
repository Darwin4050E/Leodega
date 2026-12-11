<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * HUE-03 (escenario 2): registro de miembros removidos de una organización.
 *
 * Al remover a un miembro se borra su fila de `organization_user` (pierde el
 * acceso de inmediato), así que aquí queda la huella: quién fue removido,
 * quién lo removió, cuándo se había unido y cuándo salió. El historial del
 * panel lee esta tabla para mostrar tanto el ingreso como la salida.
 * Append-only: las filas nunca se modifican ni se borran.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('organization_member_removals', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->restrictOnDelete();
            $table->foreignId('user_id')->nullable()->constrained('user')->nullOnDelete();
            $table->foreignId('removed_by_user_id')->nullable()->constrained('user')->nullOnDelete();
            $table->timestamp('joined_at')->nullable();
            $table->string('reason', 200)->nullable();
            $table->timestamp('removed_at')->useCurrent();

            $table->index(['organization_id', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('organization_member_removals');
    }
};
