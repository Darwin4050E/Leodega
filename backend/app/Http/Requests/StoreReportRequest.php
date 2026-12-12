<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

/**
 * HUC-08: a report is about one of the client's reservations. Who may report
 * it and whether it is active or finished is ReportService's job; this only
 * checks the shape. The warehouse comes from the reservation.
 */
class StoreReportRequest extends FormRequest
{
    public const DESCRIPTION_MIN = 20;

    // ERS HUC-08 S3.
    public const DESCRIPTION_MESSAGE = 'La descripción del problema es obligatoria y debe tener al menos 20 caracteres';

    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'reservation_id' => 'required|integer|min:1',
            'title' => 'required|string|max:255',
            'report_type' => 'required|string|max:255',
            'priority' => 'required|in:low,medium,high',
            'description' => 'required|string|min:'.self::DESCRIPTION_MIN,
            'files.*' => 'file|max:10240',
        ];
    }

    public function messages(): array
    {
        return [
            'reservation_id.required' => 'Indica la reserva sobre la que quieres reportar.',
            'reservation_id.integer' => 'La reserva no es válida.',
            'reservation_id.min' => 'La reserva no es válida.',
            'title.required' => 'Escribe un título para el reporte.',
            'title.max' => 'El título no puede superar los 255 caracteres.',
            'report_type.required' => 'Selecciona el tipo de problema.',
            'priority.required' => 'Selecciona el nivel de urgencia.',
            'priority.in' => 'Selecciona un nivel de urgencia válido.',
            'description.required' => self::DESCRIPTION_MESSAGE,
            'description.string' => self::DESCRIPTION_MESSAGE,
            'description.min' => self::DESCRIPTION_MESSAGE,
            'files.*.file' => 'Cada evidencia debe ser un archivo.',
            'files.*.max' => 'Cada evidencia puede pesar como máximo 10 MB.',
        ];
    }

    protected function prepareForValidation(): void
    {
        // Spaces alone never count toward the minimum.
        foreach (['title', 'description'] as $field) {
            if (is_string($this->input($field))) {
                $this->merge([$field => trim($this->input($field))]);
            }
        }
    }
}
