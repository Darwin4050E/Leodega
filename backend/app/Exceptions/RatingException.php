<?php

namespace App\Exceptions;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use RuntimeException;

/**
 * HUC-09: why a review cannot be published, with its HTTP status.
 */
class RatingException extends RuntimeException
{
    public const NOT_FOUND_MESSAGE = 'Reserva no encontrada';

    // ERS HUC-09 S2.
    public const NOT_FINISHED_MESSAGE = 'Solo puedes calificar una bodega una vez finalizado tu período de alquiler.';

    private function __construct(string $message, private int $status)
    {
        parent::__construct($message);
    }

    /** Missing, foreign and not-yours reservations answer the same. */
    public static function reservationNotFound(): self
    {
        return new self(self::NOT_FOUND_MESSAGE, 404);
    }

    public static function notFinished(): self
    {
        return new self(self::NOT_FINISHED_MESSAGE, 422);
    }

    public function render(Request $request): JsonResponse
    {
        return response()->json(['message' => $this->getMessage()], $this->status);
    }
}
