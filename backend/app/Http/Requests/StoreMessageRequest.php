<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class StoreMessageRequest extends FormRequest
{
    public const FILE_MAX_KB = 10240;

    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return true;
    }

    /**
     * A message is text, an attachment, or both. The web chat already sends
     * the attachment as `file`; before this rule it was silently dropped and a
     * file-only message was rejected for missing `body`.
     *
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'body' => 'nullable|string|max:2000|required_without:file',
            'file' => 'nullable|file|max:'.self::FILE_MAX_KB,
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'body.required_without' => 'Escribe un mensaje o adjunta un archivo.',
            'file.max' => 'El archivo no puede superar los 10 MB.',
        ];
    }
}
