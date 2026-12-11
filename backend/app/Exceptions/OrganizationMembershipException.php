<?php

namespace App\Exceptions;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use RuntimeException;

/**
 * HUE-03: a member removal that cannot proceed. The target is not a member of
 * the organization (404), or it is the caller or another administrator (422).
 * Every body is a bare message.
 */
class OrganizationMembershipException extends RuntimeException
{
    public const NOT_A_MEMBER_MESSAGE = 'Este usuario no es miembro de la organización';

    public const CANNOT_REMOVE_SELF_MESSAGE = 'No puedes removerte a ti mismo de la organización';

    public const CANNOT_REMOVE_ADMIN_MESSAGE = 'No puedes remover a un administrador de la organización';

    private function __construct(string $message, private int $status)
    {
        parent::__construct($message);
    }

    public static function notAMember(): self
    {
        return new self(self::NOT_A_MEMBER_MESSAGE, 404);
    }

    public static function cannotRemoveSelf(): self
    {
        return new self(self::CANNOT_REMOVE_SELF_MESSAGE, 422);
    }

    public static function cannotRemoveAdmin(): self
    {
        return new self(self::CANNOT_REMOVE_ADMIN_MESSAGE, 422);
    }

    public function render(Request $request): JsonResponse
    {
        return response()->json(['message' => $this->getMessage()], $this->status);
    }
}
