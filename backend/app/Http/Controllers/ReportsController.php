<?php

namespace App\Http\Controllers;

use App\Http\Requests\StoreReportRequest;
use App\Http\Requests\UpdateReportStatusRequest;
use App\Models\Reports;
use App\Services\ReportService;
use Illuminate\Http\Request;

class ReportsController extends ApiController
{
    //
    public function index()
    {
        return Reports::with(['user', 'store', 'evidences'])->get();
    }

    public function show($id)
    {
        // HUA-04 S1: the linked reservation too (its code and dates); the
        // case number comes with every report.
        $report = Reports::with([
            'user',
            'store',
            'evidences',
            'reservation:id,store_room_id,start_date,end_date,status',
        ])->findOrFail($id);

        return response()->json(['report' => $report]);
    }

    public function store(StoreReportRequest $request, ReportService $reportService)
    {
        $report = $reportService->create(
            auth()->id(),
            $request->only(['reservation_id', 'title', 'priority', 'report_type', 'description']),
            $request->hasFile('files') ? $request->file('files') : []
        );

        // HUC-08 S1: the ERS text and the case number the client keeps.
        return response()->json([
            'message' => ReportService::SENT_MESSAGE,
            'case_number' => $report->case_number,
            'report' => $report,
        ], 201);
    }

    // HUC-08 S2: GET /tenant/reports, "Mis reportes".
    public function mine(Request $request, ReportService $reportService)
    {
        return response()->json($reportService->listFor($request->user()));
    }

    // HUC-08 S2: POST /tenant/reports/{id}/read, the client read the answer.
    public function markRead(Request $request, string $id, ReportService $reportService)
    {
        $report = $reportService->markResponseRead($request->user(), (int) $id);

        return response()->json(['has_new_message' => $report->hasUnreadResponse()]);
    }

    /**
     * The admin resolves (with a comment) or rejects (with a reason) a report.
     * Before, the reason was written to a `cancelation_reason` column that
     * never existed, so it was silently dropped; now both texts are stored as
     * `admin_response` and reach the client.
     */
    public function updateStatus(UpdateReportStatusRequest $request, Reports $report, ReportService $reportService)
    {
        $status = $request->validated('status');
        $adminId = (int) $request->user()->id;

        // HUA-04 S1: moving to review carries no text.
        if ($status === 'in_review') {
            $reportService->markInReview($report, $adminId);
        } else {
            $reportService->decide($report, $status, $request->comment(), $adminId);
        }

        return response()->json([
            'message' => match ($status) {
                'in_review' => 'Reporte en revisión',
                'resolved' => 'Reporte resuelto',
                default => 'Reporte cancelado',
            },
            'report' => $report->load(['user', 'store', 'evidences']),
        ]);
    }
}
