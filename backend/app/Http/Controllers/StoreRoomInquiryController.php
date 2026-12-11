<?php

namespace App\Http\Controllers;

use App\Services\StoreRoomInquiryService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * HUC-04: pre-booking inquiries from a client to the manager of a warehouse.
 */
class StoreRoomInquiryController extends Controller
{
    public const BODY_MAX = 2000;

    /**
     * POST /store-rooms/{id}/inquiries: sends a question about the warehouse,
     * opening the client's thread for it the first time.
     */
    public function store(Request $request, StoreRoomInquiryService $inquiries, string $id): JsonResponse
    {
        $data = $request->validate(
            ['body' => ['required', 'string', 'max:'.self::BODY_MAX]],
            [
                'body.required' => 'Escribe tu consulta antes de enviarla.',
                'body.max' => 'La consulta no puede superar los '.self::BODY_MAX.' caracteres.',
            ]
        );

        $body = trim($data['body']);
        if ($body === '') {
            return response()->json([
                'message' => 'Escribe tu consulta antes de enviarla.',
                'errors' => ['body' => ['Escribe tu consulta antes de enviarla.']],
            ], 422);
        }

        $result = $inquiries->send($request->user(), (int) $id, $body);

        return response()->json([
            'message' => StoreRoomInquiryService::SENT_MESSAGE,
            'conversation_id' => $result['conversation']->id,
            'message_id' => $result['message']->id,
        ], 201);
    }

    /**
     * GET /store-rooms/{id}/inquiry: the caller's own thread about the
     * warehouse, so the detail page can link to it. `conversation_id` is null
     * when the caller never asked about it.
     */
    public function show(Request $request, StoreRoomInquiryService $inquiries, string $id): JsonResponse
    {
        $conversation = $inquiries->threadFor($request->user(), (int) $id);

        return response()->json(['conversation_id' => $conversation?->id]);
    }
}
