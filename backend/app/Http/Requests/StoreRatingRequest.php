<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

/**
 * HUC-09: a review rates one finished reservation. Who may rate it and
 * whether it is finished is RatingsService's job; this only checks the shape.
 */
class StoreRatingRequest extends FormRequest
{
    public const COMMENT_MIN = 10;

    // ratings.comment is a string(255) column.
    public const COMMENT_MAX = 255;

    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'reservation_id' => 'required|integer|min:1',
            'stars' => 'required|integer|between:1,5',
            'comment' => 'required|string|min:'.self::COMMENT_MIN.'|max:'.self::COMMENT_MAX,
        ];
    }

    public function messages(): array
    {
        return [
            'reservation_id.required' => 'Indica la reserva que quieres calificar.',
            'reservation_id.integer' => 'La reserva no es válida.',
            'reservation_id.min' => 'La reserva no es válida.',
            'stars.required' => 'Elige una puntuación del 1 al 5.',
            'stars.integer' => 'Elige una puntuación del 1 al 5.',
            'stars.between' => 'Elige una puntuación del 1 al 5.',
            'comment.required' => 'Escribe un comentario de al menos '.self::COMMENT_MIN.' caracteres.',
            'comment.string' => 'Escribe un comentario de al menos '.self::COMMENT_MIN.' caracteres.',
            'comment.min' => 'Escribe un comentario de al menos '.self::COMMENT_MIN.' caracteres.',
            'comment.max' => 'El comentario no puede superar los '.self::COMMENT_MAX.' caracteres.',
        ];
    }

    protected function prepareForValidation(): void
    {
        // Spaces alone never count toward the minimum.
        if (is_string($this->input('comment'))) {
            $this->merge(['comment' => trim($this->input('comment'))]);
        }
    }
}
