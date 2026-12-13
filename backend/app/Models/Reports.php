<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Reports extends Model
{
    //
    use HasFactory;

    protected $table = 'reports';

    protected $fillable = [
        'user_id',
        'store_id',
        'reported_user_id',
        'title',
        'priority',
        'report_type',
        'description',
        'status',
        // HUC-08: the reservation the report is about (null on older reports).
        'reservation_id',
        // HUA-04: the admin's answer and when the client read it.
        'admin_response',
        'responded_at',
        'response_read_at',
    ];

    protected $casts = [
        'responded_at' => 'datetime',
        'response_read_at' => 'datetime',
    ];

    // HUC-08 S1: the case number every response carries.
    protected $appends = ['case_number'];

    /** HUC-08: "REP-000012", the case number the client quotes. */
    public static function caseNumberFor(int $id): string
    {
        return 'REP-'.str_pad((string) $id, 6, '0', STR_PAD_LEFT);
    }

    public function getCaseNumberAttribute(): string
    {
        return self::caseNumberFor((int) $this->id);
    }

    /** HUA-04: pending or in review; resolved and canceled are closed. */
    public function isOpen(): bool
    {
        return in_array($this->status, ['pending', 'in_review'], true);
    }

    /** HUC-08 S2: the admin answered and the client has not read it yet. */
    public function hasUnreadResponse(): bool
    {
        return $this->admin_response !== null && $this->response_read_at === null;
    }

    /**
     * @return BelongsTo<Reservations, $this>
     */
    public function reservation(): BelongsTo
    {
        return $this->belongsTo(Reservations::class, 'reservation_id');
    }

    /**
     * @return HasMany<ReportEvidences, $this>
     */
    public function evidences(): HasMany
    {
        return $this->hasMany(ReportEvidences::class, 'report_id');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function reportedUser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reported_user_id');
    }

    /**
     * @return BelongsTo<StoreRooms, $this>
     */
    public function store(): BelongsTo
    {
        return $this->belongsTo(StoreRooms::class, 'store_id');
    }
}
