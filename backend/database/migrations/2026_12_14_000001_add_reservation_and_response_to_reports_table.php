<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * HUC-08 / HUA-04: a report is about one reservation, and the admin can mark
 * it "in review" and answer the client.
 *
 * - `reservation_id`: the booking it is about. Reports written before keep
 *   null (they only had the warehouse).
 * - `admin_response` / `responded_at`: the admin's answer (written by HUA-04).
 * - `response_read_at`: when the client read it; null means "mensaje nuevo".
 * - status gains `in_review` (the ERS states: pendiente, en revisión, resuelto),
 *   next to the `canceled` the admin already uses.
 *
 * The status constraint follows 2026_08_14_000001_fix_reports_status_enum:
 * a column rebuild on SQLite, the named CHECK constraint on PostgreSQL.
 */
return new class extends Migration
{
    private const STATUSES = ['pending', 'in_review', 'resolved', 'canceled'];

    private const PREVIOUS_STATUSES = ['pending', 'resolved', 'canceled'];

    public function up(): void
    {
        Schema::table('reports', function (Blueprint $table) {
            $table->foreignId('reservation_id')
                ->nullable()
                ->after('store_id')
                ->constrained('reservations')
                ->nullOnDelete();
            $table->text('admin_response')->nullable()->after('status');
            $table->timestamp('responded_at')->nullable()->after('admin_response');
            $table->timestamp('response_read_at')->nullable()->after('responded_at');
        });

        $this->setStatuses(self::STATUSES);
    }

    public function down(): void
    {
        // A report left "in review" goes back to pending, the closest old state.
        DB::table('reports')->where('status', 'in_review')->update(['status' => 'pending']);
        $this->setStatuses(self::PREVIOUS_STATUSES);

        Schema::table('reports', function (Blueprint $table) {
            $table->dropConstrainedForeignId('reservation_id');
            $table->dropColumn(['admin_response', 'responded_at', 'response_read_at']);
        });
    }

    /** @param  list<string>  $statuses */
    private function setStatuses(array $statuses): void
    {
        if (Schema::getConnection()->getDriverName() === 'sqlite') {
            Schema::table('reports', function (Blueprint $table) use ($statuses) {
                $table->enum('status', $statuses)->default('pending')->change();
            });

            return;
        }

        $list = implode(',', array_map(fn (string $status) => "'{$status}'", $statuses));
        DB::statement('ALTER TABLE reports DROP CONSTRAINT IF EXISTS reports_status_check');
        DB::statement("ALTER TABLE reports ADD CONSTRAINT reports_status_check CHECK (status IN ({$list}))");
    }
};
