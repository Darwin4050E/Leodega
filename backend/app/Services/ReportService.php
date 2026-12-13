<?php

namespace App\Services;

use App\Enums\NotificationType;
use App\Exceptions\ReportException;
use App\Models\Reports;
use App\Models\Reservations;
use App\Models\StoreRooms;
use App\Models\User;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

class ReportService
{
    // ERS HUC-08 S1.
    public const SENT_MESSAGE = 'Tu reporte fue enviado. Te notificaremos sobre su resolución.';

    /**
     * Extraído de ReportsController::store: crea el reporte, adjunta la
     * evidencia subida (si hay) y notifica a todos los admins más al
     * landlord dueño de la bodega (evitando duplicar si el landlord también
     * es admin). Antes toda esta orquestación vivía en el controlador.
     *
     * HUC-08: el reporte es sobre una reserva del cliente (o de su
     * organización) que esté activa o finalizada; la bodega sale de ella.
     *
     * @throws ReportException
     */
    public function create(?int $reportingUserId, array $data, iterable $files = []): Reports
    {
        $reservation = $this->reportableReservation($reportingUserId, (int) $data['reservation_id']);

        $report = Reports::create([
            'user_id' => $reportingUserId,
            'store_id' => $reservation->store_room_id,
            'reservation_id' => $reservation->id,
            'title' => $data['title'],
            'priority' => $data['priority'],
            'report_type' => $data['report_type'],
            'description' => $data['description'],
            'status' => 'pending',
            'cancelation_reason' => null,
        ]);

        foreach ($files as $file) {
            $path = $file->store('reports', 'public');

            $report->evidences()->create([
                'file_path' => $path,
                'file_type' => $file->getClientMimeType(),
            ]);
        }

        $this->notifyAdminsAndLandlord($reportingUserId, $report);

        return $report;
    }

    /**
     * HUC-08 S1: the reservation must be the caller's (as the tenant who booked
     * it, or as a current member of its organization) and active or finished,
     * i.e. confirmed: a pending or canceled booking had no rental to report.
     *
     * @throws ReportException
     */
    private function reportableReservation(?int $userId, int $reservationId): Reservations
    {
        $reservation = Reservations::with('tenants')->find($reservationId);
        $user = $userId !== null ? User::find($userId) : null;

        $isOwn = $reservation !== null && $user !== null && (
            $reservation->organization_id !== null
                ? $user->roleInOrganization($reservation->organization_id) !== null
                : $reservation->tenants?->user_id === $user->id
        );

        if (! $isOwn) {
            throw ReportException::reservationNotFound();
        }

        if ($reservation->status !== 'confirmed') {
            throw ReportException::notReportable();
        }

        return $reservation;
    }

    /**
     * HUC-08 S2: the caller's reports, newest first, for "Mis reportes".
     *
     * @return list<array<string, mixed>>
     */
    public function listFor(User $user): array
    {
        return Reports::where('user_id', $user->id)
            ->with(['store' => fn ($q) => $q->withTrashed()->select('id', 'title')])
            ->latest('id')
            ->get()
            ->map(fn (Reports $report) => [
                'id' => $report->id,
                'case_number' => $report->case_number,
                'created_at' => $report->created_at?->toIso8601String(),
                'title' => $report->title,
                'report_type' => $report->report_type,
                'status' => $report->status,
                'store_room' => $report->store ? ['id' => $report->store->id, 'title' => $report->store->title] : null,
                'reservation_id' => $report->reservation_id,
                'admin_response' => $report->admin_response,
                'responded_at' => $report->responded_at?->toIso8601String(),
                'has_new_message' => $report->hasUnreadResponse(),
            ])
            ->values()
            ->all();
    }

    /**
     * HUA-04 S1: the admin starts working on a pending report. The client
     * sees "En revisión" in "Mis reportes" and is notified. Only a pending
     * report can move to review.
     *
     * @throws ReportException
     */
    public function markInReview(Reports $report, int $adminId): Reports
    {
        if ($report->status !== 'pending') {
            throw ReportException::notPending();
        }

        $report->update(['status' => 'in_review']);

        NotificationService::send(
            $adminId,
            $report->user_id,
            NotificationType::REPORT_ANSWERED,
            "Tu reporte está en revisión ({$report->case_number})",
            'Un administrador está revisando tu reporte. Te avisaremos cuando se resuelva.',
            [
                'report_id' => $report->id,
                'case_number' => $report->case_number,
                'status' => 'in_review',
            ]
        );

        return $report;
    }

    /**
     * The admin resolves or rejects a report with a comment for the client
     * (HUA-04 S2). The comment is what the client reads in "Mis reportes", it
     * shows there as a new message, and the client is notified.
     */
    public function decide(Reports $report, string $status, string $comment, int $adminId): Reports
    {
        // A closed report keeps the answer the client already received.
        if (! $report->isOpen()) {
            throw ReportException::alreadyClosed();
        }

        $report->update([
            'status' => $status,
            'admin_response' => $comment,
            'responded_at' => now(),
            // A new answer is unread again, even if an older one was read.
            'response_read_at' => null,
        ]);

        // reports.user_id is required, so the author always exists.
        NotificationService::send(
            $adminId,
            $report->user_id,
            NotificationType::REPORT_ANSWERED,
            ($status === 'resolved' ? 'Tu reporte fue resuelto' : 'Tu reporte fue rechazado')." ({$report->case_number})",
            Str::limit($comment, 120),
            [
                'report_id' => $report->id,
                'case_number' => $report->case_number,
                'status' => $status,
            ]
        );

        return $report;
    }

    /**
     * HUC-08 S2: the client read the admin's answer; the indicator goes away.
     * Only the author's own report; anything else is the same 404.
     *
     * @throws ReportException
     */
    public function markResponseRead(User $user, int $reportId): Reports
    {
        $report = Reports::where('user_id', $user->id)->find($reportId);
        if (! $report) {
            throw ReportException::reportNotFound();
        }

        if ($report->hasUnreadResponse()) {
            $report->update(['response_read_at' => now()]);
        }

        return $report;
    }

    private function notifyAdminsAndLandlord(?int $reportingUserId, Reports $report): void
    {
        $admins = User::where('role', 'admin')->get();

        foreach ($admins as $admin) {
            NotificationService::send(
                $reportingUserId,
                $admin->id,
                NotificationType::STORE_REPORTED,
                'Nuevo Reporte Creado',
                $report->title,
                [
                    'report_id' => $report->id,
                    'store_id' => $report->store_id,
                    'priority' => $report->priority,
                    // HUC-08: the case number and the reservation it is about.
                    'case_number' => $report->case_number,
                    'reservation_id' => $report->reservation_id,
                ]
            );
        }

        $store = StoreRooms::with('landlord.user')->find($report->store_id);

        if ($store && $store->landlord && $store->landlord->user) {
            $landlordUserId = $store->landlord->user->id;

            // Evitar duplicar si también es admin
            if (! $admins->contains('id', $landlordUserId)) {
                Log::info('Notificación a landlord', [
                    'to' => $landlordUserId,
                    'report_id' => $report->id,
                ]);

                NotificationService::send(
                    $reportingUserId,
                    $landlordUserId,
                    NotificationType::STORE_REPORTED,
                    'Reporte en tu bodega',
                    $report->title,
                    [
                        'report_id' => $report->id,
                        'store_id' => $report->store_id,
                        'priority' => $report->priority,
                        'case_number' => $report->case_number,
                        'reservation_id' => $report->reservation_id,
                    ]
                );
            }
        }
    }
}
