<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

/**
 * The admin resolves or rejects a report. HUA-04 S2/S3: resolving needs a
 * comment for the client (`response`) and rejecting a reason
 * (`cancelation_reason`); either one is what the client reads in
 * "Mis reportes".
 */
class UpdateReportStatusRequest extends FormRequest
{
    public const RESPONSE_REQUIRED_MESSAGE = 'Escribe un comentario para la persona que hizo el reporte antes de resolverlo.';

    public const REASON_REQUIRED_MESSAGE = 'Escribe la razón del rechazo.';

    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            // HUA-04 S1: in_review needs no text; resolving and rejecting do.
            'status' => ['required', 'in:in_review,resolved,canceled'],
            'response' => ['required_if:status,resolved', 'nullable', 'string', 'max:2000'],
            'cancelation_reason' => ['required_if:status,canceled', 'nullable', 'string', 'max:1000'],
        ];
    }

    public function messages(): array
    {
        return [
            'status.required' => 'Indica si el reporte se resuelve o se rechaza.',
            'status.in' => 'Indica si el reporte pasa a revisión, se resuelve o se rechaza.',
            'response.required_if' => self::RESPONSE_REQUIRED_MESSAGE,
            'response.max' => 'El comentario no puede superar los 2000 caracteres.',
            'cancelation_reason.required_if' => self::REASON_REQUIRED_MESSAGE,
            'cancelation_reason.max' => 'La razón no puede superar los 1000 caracteres.',
        ];
    }

    protected function prepareForValidation(): void
    {
        // Spaces alone are not a comment: trimmed to empty, required_if fails.
        foreach (['response', 'cancelation_reason'] as $field) {
            if (is_string($this->input($field))) {
                $this->merge([$field => trim($this->input($field))]);
            }
        }
    }

    /** The text the client will read, whichever decision it is. */
    public function comment(): string
    {
        return (string) ($this->validated('status') === 'resolved'
            ? $this->validated('response')
            : $this->validated('cancelation_reason'));
    }
}
