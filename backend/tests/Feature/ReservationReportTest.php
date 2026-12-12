<?php

namespace Tests\Feature;

use App\Enums\OrganizationRole;
use App\Http\Requests\StoreReportRequest;
use App\Models\Landlords;
use App\Models\Notifications;
use App\Models\Organization;
use App\Models\Reports;
use App\Models\Reservations;
use App\Models\StoreRooms;
use App\Models\Tenants;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/**
 * HUC-08: the client reports a problem with one of their reservations.
 * POST /reports, GET /tenant/reports and POST /tenant/reports/{id}/read.
 */
class ReservationReportTest extends TestCase
{
    use RefreshDatabase;

    private User $client;

    private User $admin;

    private User $manager;

    private StoreRooms $room;

    protected function setUp(): void
    {
        parent::setUp();

        $this->admin = User::factory()->create(['role' => 'admin', 'state' => 'active']);
        $this->manager = User::factory()->create(['role' => 'landlord', 'state' => 'active']);
        $landlord = Landlords::factory()->create(['user_id' => $this->manager->id]);
        $this->room = StoreRooms::factory()->approved()->create(['landlord_id' => $landlord->id, 'title' => 'Bodega Norte']);
        $this->client = $this->tenant();
    }

    private function tenant(): User
    {
        $user = User::factory()->create(['role' => 'tenant', 'state' => 'active']);
        Tenants::factory()->create(['user_id' => $user->id]);

        return $user;
    }

    /** A reservation of $this->room by $by, confirmed and running by default. */
    private function reservation(?User $by = null, array $attributes = []): Reservations
    {
        $by ??= $this->client;

        return Reservations::factory()->create($attributes + [
            'store_room_id' => $this->room->id,
            'tenant_id' => Tenants::where('user_id', $by->id)->value('id'),
            'status' => 'confirmed',
            'start_date' => today()->subDays(3),
            'end_date' => today()->addDays(5),
        ]);
    }

    private function report(User $as, Reservations $reservation, array $override = []): TestResponse
    {
        return $this->actingAs($as, 'sanctum')->postJson('/api/reports', array_merge([
            'reservation_id' => $reservation->id,
            'title' => 'Filtración de agua',
            'report_type' => 'Infraestructura',
            'priority' => 'high',
            'description' => 'Entra agua por el techo cuando llueve y mojó mis cajas.',
        ], $override));
    }

    // Scenario 1
    public function test_a_report_on_an_active_reservation_is_created_pending_with_its_case_number()
    {
        $reservation = $this->reservation();

        $response = $this->report($this->client, $reservation)
            ->assertCreated()
            ->assertJsonPath('message', 'Tu reporte fue enviado. Te notificaremos sobre su resolución.');

        $report = Reports::sole();
        $this->assertSame('pending', $report->status);
        $this->assertSame($reservation->id, $report->reservation_id);
        $this->assertSame($this->room->id, $report->store_id);
        $this->assertSame('REP-'.str_pad((string) $report->id, 6, '0', STR_PAD_LEFT), $response->json('case_number'));

        // The admin is notified, with the case number.
        $notification = Notifications::where('receiver_id', $this->admin->id)->sole();
        $this->assertSame($response->json('case_number'), $notification->data['case_number']);
        $this->assertSame($reservation->id, $notification->data['reservation_id']);
    }

    public function test_a_finished_reservation_can_be_reported()
    {
        $reservation = $this->reservation(attributes: ['start_date' => today()->subDays(10), 'end_date' => today()->subDay()]);

        $this->report($this->client, $reservation)->assertCreated();
    }

    public function test_evidence_files_are_attached()
    {
        Storage::fake('public');

        $this->actingAs($this->client, 'sanctum')->post('/api/reports', [
            'reservation_id' => $this->reservation()->id,
            'title' => 'Filtración de agua',
            'report_type' => 'Infraestructura',
            'priority' => 'high',
            'description' => 'Entra agua por el techo cuando llueve y mojó mis cajas.',
            'files' => [UploadedFile::fake()->create('evidencia.pdf', 100, 'application/pdf')],
        ], ['Accept' => 'application/json'])->assertCreated();

        $this->assertSame(1, Reports::sole()->evidences()->count());
    }

    /** @return array<string, array{string}> */
    public static function notReportable(): array
    {
        return ['pending payment' => ['pending'], 'canceled' => ['canceled']];
    }

    // Scenario 1 context: only an active or finished rental can be reported.
    #[\PHPUnit\Framework\Attributes\DataProvider('notReportable')]
    public function test_a_reservation_that_never_ran_cannot_be_reported(string $status)
    {
        $this->report($this->client, $this->reservation(attributes: ['status' => $status]))
            ->assertStatus(422)
            ->assertJsonPath('message', 'Solo puedes reportar una reserva activa o finalizada.');
        $this->assertSame(0, Reports::count());
    }

    // Only one's own reservation; foreign and unknown ids look the same.
    public function test_only_the_clients_own_reservation_can_be_reported()
    {
        $reservation = $this->reservation();

        $this->report($this->tenant(), $reservation)
            ->assertNotFound()
            ->assertJsonPath('message', 'Reserva no encontrada');
        $this->actingAs($this->client, 'sanctum')->postJson('/api/reports', [
            'reservation_id' => 999999,
            'title' => 'Filtración de agua',
            'report_type' => 'Infraestructura',
            'priority' => 'high',
            'description' => 'Entra agua por el techo cuando llueve y mojó mis cajas.',
        ])->assertNotFound();

        $this->assertSame(0, Reports::count());
    }

    // Any current member may report a reservation of their organization.
    public function test_a_member_can_report_an_organization_reservation_and_an_outsider_cannot()
    {
        $member = $this->tenant();
        $outsider = $this->tenant();
        $organization = Organization::factory()
            ->withMember($this->client, OrganizationRole::ADMIN)
            ->withMember($member, OrganizationRole::MEMBER)
            ->create();
        $reservation = $this->reservation(attributes: ['organization_id' => $organization->id]);

        $this->report($member, $reservation)->assertCreated();
        $this->report($outsider, $reservation)->assertNotFound();
    }

    /** @return array<string, array{string}> */
    public static function shortDescriptions(): array
    {
        return ['empty' => [''], 'only spaces' => ['                         '], 'too short' => ['Gotea el techo']];
    }

    // Scenario 3
    #[\PHPUnit\Framework\Attributes\DataProvider('shortDescriptions')]
    public function test_a_missing_or_short_description_is_refused_with_the_ers_message(string $description)
    {
        $this->report($this->client, $this->reservation(), ['description' => $description])
            ->assertStatus(422)
            ->assertJsonPath('errors.description.0', StoreReportRequest::DESCRIPTION_MESSAGE)
            ->assertJsonPath('errors.description.0', 'La descripción del problema es obligatoria y debe tener al menos 20 caracteres');

        $this->assertSame(0, Reports::count());
        $this->assertSame(0, Notifications::count());
    }

    // Scenario 2
    public function test_my_reports_lists_case_number_date_warehouse_status_and_new_message()
    {
        $first = $this->report($this->client, $this->reservation())->json('report.id');
        $second = $this->report($this->client, $this->reservation(), ['title' => 'Cerradura dañada'])->json('report.id');
        Reports::find($first)->update([
            'status' => 'in_review',
            'admin_response' => 'Enviamos a un técnico mañana.',
            'responded_at' => now(),
        ]);
        // Someone else's report never shows.
        $this->report($otherClient = $this->tenant(), $this->reservation($otherClient))->assertCreated();

        $rows = $this->actingAs($this->client, 'sanctum')->getJson('/api/tenant/reports')->assertOk()->json();

        $this->assertCount(2, $rows);
        // Newest first.
        $this->assertSame([$second, $first], array_column($rows, 'id'));
        $this->assertSame(Reports::caseNumberFor($first), $rows[1]['case_number']);
        $this->assertSame('Bodega Norte', $rows[1]['store_room']['title']);
        $this->assertNotNull($rows[1]['created_at']);
        $this->assertSame('in_review', $rows[1]['status']);
        $this->assertTrue($rows[1]['has_new_message']);
        $this->assertSame('Enviamos a un técnico mañana.', $rows[1]['admin_response']);
        $this->assertSame('pending', $rows[0]['status']);
        $this->assertFalse($rows[0]['has_new_message']);
    }

    // Scenario 2: reading the answer clears the indicator.
    public function test_reading_the_answer_clears_the_new_message_indicator()
    {
        $id = $this->report($this->client, $this->reservation())->json('report.id');
        Reports::find($id)->update(['admin_response' => 'Resuelto, gracias por avisar.', 'responded_at' => now(), 'status' => 'resolved']);

        $this->actingAs($this->client, 'sanctum')->postJson("/api/tenant/reports/{$id}/read")
            ->assertOk()
            ->assertJsonPath('has_new_message', false);

        $this->assertNotNull(Reports::find($id)->response_read_at);
        $this->assertFalse($this->actingAs($this->client, 'sanctum')->getJson('/api/tenant/reports')->json('0.has_new_message'));
    }

    public function test_a_client_cannot_mark_someone_elses_report()
    {
        $id = $this->report($this->client, $this->reservation())->json('report.id');

        $this->actingAs($this->tenant(), 'sanctum')->postJson("/api/tenant/reports/{$id}/read")
            ->assertNotFound()
            ->assertJsonPath('message', 'Reporte no encontrado');
    }

    public function test_my_reports_is_for_clients_only()
    {
        $this->actingAs($this->admin, 'sanctum')->getJson('/api/tenant/reports')->assertForbidden();
    }

    public function test_my_reports_needs_a_session()
    {
        $this->getJson('/api/tenant/reports')->assertUnauthorized();
    }

    private function decide(array $payload, int $reportId): TestResponse
    {
        return $this->actingAs($this->admin, 'sanctum')->patchJson("/api/reports/{$reportId}/status", $payload);
    }

    // HUA-04 S2: resolving sends a comment that the client reads as a new message.
    public function test_resolving_with_a_comment_reaches_the_client()
    {
        $id = $this->report($this->client, $this->reservation())->json('report.id');

        $this->decide(['status' => 'resolved', 'response' => '  Reparamos el techo el martes.  '], $id)->assertOk();

        $report = Reports::find($id);
        $this->assertSame('resolved', $report->status);
        $this->assertSame('Reparamos el techo el martes.', $report->admin_response);
        $this->assertNotNull($report->responded_at);

        $row = $this->actingAs($this->client, 'sanctum')->getJson('/api/tenant/reports')->json('0');
        $this->assertSame('Reparamos el techo el martes.', $row['admin_response']);
        $this->assertTrue($row['has_new_message']);

        $notification = Notifications::where('receiver_id', $this->client->id)->sole();
        $this->assertSame('report_answered', $notification->getRawOriginal('type'));
        $this->assertSame('Tu reporte fue resuelto ('.Reports::caseNumberFor($id).')', $notification->title);
        $this->assertSame('Reparamos el techo el martes.', $notification->body);
    }

    // HUA-04 S3: resolving without a comment is refused.
    #[\PHPUnit\Framework\Attributes\DataProvider('emptyComments')]
    public function test_resolving_without_a_comment_is_refused(?string $comment)
    {
        $id = $this->report($this->client, $this->reservation())->json('report.id');

        $this->decide(['status' => 'resolved', 'response' => $comment], $id)
            ->assertStatus(422)
            ->assertJsonPath('errors.response.0', 'Escribe un comentario para la persona que hizo el reporte antes de resolverlo.');

        $this->assertSame('pending', Reports::find($id)->status);
        $this->assertSame(0, Notifications::where('receiver_id', $this->client->id)->count());
    }

    /** @return array<string, array{string|null}> */
    public static function emptyComments(): array
    {
        return ['missing' => [null], 'empty' => [''], 'only spaces' => ['     ']];
    }

    // The rejection reason used to be dropped (no such column); now it is kept and sent.
    public function test_rejecting_keeps_the_reason_and_tells_the_client()
    {
        $id = $this->report($this->client, $this->reservation())->json('report.id');

        $this->decide(['status' => 'canceled', 'cancelation_reason' => 'Reporte duplicado del REP-000001.'], $id)->assertOk();

        $report = Reports::find($id);
        $this->assertSame('canceled', $report->status);
        $this->assertSame('Reporte duplicado del REP-000001.', $report->admin_response);
        $this->assertSame(
            'Tu reporte fue rechazado ('.Reports::caseNumberFor($id).')',
            Notifications::where('receiver_id', $this->client->id)->sole()->title
        );
    }

    public function test_rejecting_without_a_reason_is_refused()
    {
        $id = $this->report($this->client, $this->reservation())->json('report.id');

        $this->decide(['status' => 'canceled', 'cancelation_reason' => ' '], $id)
            ->assertStatus(422)
            ->assertJsonPath('errors.cancelation_reason.0', 'Escribe la razón del rechazo.');
    }

    // A new answer shows as unread again, even if the client read an older one.
    public function test_a_new_answer_is_unread_again()
    {
        $id = $this->report($this->client, $this->reservation())->json('report.id');
        Reports::find($id)->update(['admin_response' => 'Lo revisamos.', 'responded_at' => now(), 'response_read_at' => now()]);

        $this->decide(['status' => 'resolved', 'response' => 'Ya quedó reparado.'], $id)->assertOk();

        $this->assertNull(Reports::find($id)->response_read_at);
    }
}
