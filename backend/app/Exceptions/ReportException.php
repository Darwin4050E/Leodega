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

    // HUA-04: a resolved or rejected report is closed.
    public const ALREADY_CLOSED_MESSAGE = 'Este reporte ya fue cerrado y no se puede cambiar.';

    public const NOT_PENDING_MESSAGE = 'Solo un reporte pendiente puede pasar a revisión.';

    public static function alreadyClosed(): self
    {
        return new self(self::ALREADY_CLOSED_MESSAGE, 409);
    }

    public static function notPending(): self
    {
        return new self(self::NOT_PENDING_MESSAGE, 409);
    }

    public function render(Request $request): JsonResponse
    {
        return response()->json(['message' => $this->getMessage()], $this->status);
    }
}
