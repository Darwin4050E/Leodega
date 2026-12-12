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
        $report = Reports::with(['user', 'store', 'evidences'])->findOrFail($id);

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

        $reportService->decide($report, $status, $request->comment(), (int) $request->user()->id);

        return response()->json([
            'message' => $status === 'resolved' ? 'Reporte resuelto' : 'Reporte cancelado',
            'report' => $report->load(['user', 'store', 'evidences']),
        ]);
    }
}
