<?php

namespace App\Exceptions;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use RuntimeException;

/**
 * HUC-04: a pre-booking inquiry that cannot be sent. The warehouse does not
 * exist or is not published (404, same answer for both so an unpublished
 * listing is not revealed), or it belongs to the caller (422). Every body is
 * a bare message.
 */
class StoreRoomInquiryException extends RuntimeException
{
    public const NOT_AVAILABLE_MESSAGE = 'Esta bodega no existe o ya no está disponible';

    public const OWN_STORE_ROOM_MESSAGE = 'No puedes enviar una consulta sobre tu propia bodega';

    private function __construct(string $message, private int $status)
    {
        parent::__construct($message);
    }

    public static function notAvailable(): self
    {
        return new self(self::NOT_AVAILABLE_MESSAGE, 404);
    }

    public static function ownStoreRoom(): self
    {
        return new self(self::OWN_STORE_ROOM_MESSAGE, 422);
    }

    public function render(Request $request): JsonResponse
    {
        return response()->json(['message' => $this->getMessage()], $this->status);
    }
}
