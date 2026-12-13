<?php

namespace Tests\Feature;

use App\Models\Landlords;
use App\Models\Notifications;
use App\Models\Reports;
use App\Models\Reservations;
use App\Models\StoreRooms;
use App\Models\Tenants;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/**
 * HUA-04: the admin follows up a client's report. GET /reports/{id},
 * PATCH /reports/{report}/status and the open-reports counter.
 */
class ReportFollowUpTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    private User $client;

    private Reservations $reservation;

    protected function setUp(): void
    {
        parent::setUp();

        $this->admin = User::factory()->create(['role' => 'admin', 'state' => 'active']);
        $this->client = User::factory()->create(['role' => 'tenant', 'state' => 'active', 'name' => 'Ana']);
        $manager = User::factory()->create(['role' => 'landlord', 'state' => 'active']);
        $room = StoreRooms::factory()->approved()->create([
            'landlord_id' => Landlords::factory()->create(['user_id' => $manager->id])->id,
            'title' => 'Bodega Norte',
        ]);
        $this->reservation = Reservations::factory()->create([
            'store_room_id' => $room->id,
            'tenant_id' => Tenants::factory()->create(['user_id' => $this->client->id])->id,
            'status' => 'confirmed',
            'start_date' => today()->subDays(3),
            'end_date' => today()->addDays(5),
        ]);
    }

    private function newReport(string $status = 'pending'): Reports
    {
        return Reports::factory()->create([
            'user_id' => $this->client->id,
            'store_id' => $this->reservation->store_room_id,
            'reservation_id' => $this->reservation->id,
            'status' => $status,
            'report_type' => 'Infraestructura',
            'description' => 'Entra agua por el techo cuando llueve.',
        ]);
    }

    private function setStatus(Reports $report, array $payload): TestResponse
    {
        return $this->actingAs($this->admin, 'sanctum')->patchJson("/api/reports/{$report->id}/status", $payload);
    }

    // Scenario 1: the detail carries type, description, warehouse, reservation, client and date.
    public function test_the_detail_shows_everything_the_admin_needs_including_the_reservation()
    {
        $report = $this->newReport();

        $this->actingAs($this->admin, 'sanctum')->getJson("/api/reports/{$report->id}")
            ->assertOk()
            ->assertJsonPath('report.case_number', Reports::caseNumberFor($report->id))
            ->assertJsonPath('report.report_type', 'Infraestructura')
            ->assertJsonPath('report.description', 'Entra agua por el techo cuando llueve.')
            ->assertJsonPath('report.store.title', 'Bodega Norte')
            ->assertJsonPath('report.user.name', 'Ana')
            ->assertJsonPath('report.reservation.id', $this->reservation->id)
            ->assertJsonPath('report.reservation.status', 'confirmed')
            ->assertJsonStructure(['report' => ['created_at', 'reservation' => ['start_date', 'end_date']]]);
    }

    // Scenario 1: a pending report moves to "in review" and the client is told.
    public function test_a_pending_report_moves_to_review_and_the_client_is_notified()
    {
        $report = $this->newReport();

        $this->setStatus($report, ['status' => 'in_review'])
            ->assertOk()
            ->assertJsonPath('message', 'Reporte en revisión')
            ->assertJsonPath('report.status', 'in_review');

        $this->assertSame('in_review', $report->fresh()->status);
        // No answer was written: the client has no "new message" yet.
        $this->assertNull($report->fresh()->admin_response);
        $notification = Notifications::where('receiver_id', $this->client->id)->sole();
        $this->assertSame('Tu reporte está en revisión ('.Reports::caseNumberFor($report->id).')', $notification->title);

        $row = $this->actingAs($this->client, 'sanctum')->getJson('/api/tenant/reports')->json('0');
        $this->assertSame('in_review', $row['status']);
        $this->assertFalse($row['has_new_message']);
    }

    /** @return array<string, array{string}> */
    public static function notPending(): array
    {
        return ['in review' => ['in_review'], 'resolved' => ['resolved'], 'canceled' => ['canceled']];
    }

    #[\PHPUnit\Framework\Attributes\DataProvider('notPending')]
    public function test_only_a_pending_report_moves_to_review(string $status)
    {
        $report = $this->newReport($status);

        $this->setStatus($report, ['status' => 'in_review'])
            ->assertStatus(409)
            ->assertJsonPath('message', 'Solo un reporte pendiente puede pasar a revisión.');

        $this->assertSame($status, $report->fresh()->status);
    }

    // Scenario 2: a report in review is resolved with an answer and leaves the counter.
    public function test_a_report_in_review_is_resolved_and_leaves_the_open_counter()
    {
        $report = $this->newReport();
        $this->setStatus($report, ['status' => 'in_review'])->assertOk();
        $this->actingAs($this->admin, 'sanctum')->getJson('/api/dashboard/summary')->assertJsonPath('open_reports', 1);

        $this->setStatus($report, ['status' => 'resolved', 'response' => 'Reparamos el techo.'])->assertOk();

        $this->assertSame('resolved', $report->fresh()->status);
        $this->actingAs($this->admin, 'sanctum')->getJson('/api/dashboard/summary')->assertJsonPath('open_reports', 0);
    }

    /** @return array<string, array{string, array<string, string>}> */
    public static function closedChanges(): array
    {
        return [
            'resolve a resolved one' => ['resolved', ['status' => 'resolved', 'response' => 'Otra respuesta']],
            'reject a resolved one' => ['resolved', ['status' => 'canceled', 'cancelation_reason' => 'Otro motivo']],
            'resolve a rejected one' => ['canceled', ['status' => 'resolved', 'response' => 'Otra respuesta']],
        ];
    }

    // A closed report keeps the answer the client already got.
    #[\PHPUnit\Framework\Attributes\DataProvider('closedChanges')]
    public function test_a_closed_report_cannot_be_changed(string $closedStatus, array $payload)
    {
        $report = $this->newReport($closedStatus);
        $report->update(['admin_response' => 'Respuesta original']);

        $this->setStatus($report, $payload)
            ->assertStatus(409)
            ->assertJsonPath('message', 'Este reporte ya fue cerrado y no se puede cambiar.');

        $this->assertSame('Respuesta original', $report->fresh()->admin_response);
        $this->assertSame($closedStatus, $report->fresh()->status);
        $this->assertSame(0, Notifications::count());
    }

    // Scenario 3 still holds for a report in review.
    public function test_a_report_in_review_cannot_be_resolved_without_an_answer()
    {
        $report = $this->newReport('in_review');

        $this->setStatus($report, ['status' => 'resolved'])
            ->assertStatus(422)
            ->assertJsonPath('errors.response.0', 'Escribe un comentario para la persona que hizo el reporte antes de resolverlo.');

        $this->assertSame('in_review', $report->fresh()->status);
    }

    public function test_only_an_admin_follows_up_reports()
    {
        $report = $this->newReport();

        $this->actingAs($this->client, 'sanctum')->patchJson("/api/reports/{$report->id}/status", ['status' => 'in_review'])
            ->assertForbidden();
        $this->assertSame('pending', $report->fresh()->status);
    }
}
