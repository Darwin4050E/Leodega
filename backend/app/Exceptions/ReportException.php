<?php

namespace App\Exceptions;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use RuntimeException;

/**
 * HUC-08: why a report cannot be created or read, with its HTTP status.
 */
class ReportException extends RuntimeException
{
    public const RESERVATION_NOT_FOUND_MESSAGE = 'Reserva no encontrada';

    public const NOT_REPORTABLE_MESSAGE = 'Solo puedes reportar una reserva activa o finalizada.';

    public const REPORT_NOT_FOUND_MESSAGE = 'Reporte no encontrado';

    private function __construct(string $message, private int $status)
    {
        parent::__construct($message);
    }

    /** Missing, foreign and not-yours reservations answer the same. */
    public static function reservationNotFound(): self
    {
        return new self(self::RESERVATION_NOT_FOUND_MESSAGE, 404);
    }

    public static function notReportable(): self
    {
        return new self(self::NOT_REPORTABLE_MESSAGE, 422);
    }

    public static function reportNotFound(): self
    {
        return new self(self::REPORT_NOT_FOUND_MESSAGE, 404);
    }

    public function render(Request $request): JsonResponse
    {
        return response()->json(['message' => $this->getMessage()], $this->status);
    }
}
