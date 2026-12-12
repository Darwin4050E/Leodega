<?php

namespace App\Models;

use Carbon\Carbon;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Reservations extends Model
{
    //
    use HasFactory;

    protected $table = 'reservations';

    protected $fillable = [
        'store_room_id',
        'tenant_id',
        'organization_id',
        'start_date',
        'end_date',
        'status',
        'total_mount',
        'rent_subtotal',
        'cancelation_reason',
        'creation_date',
        'cancellation_policy_tier',
        'refund_amount',
    ];

    /**
     * @return BelongsTo<StoreRooms, $this>
     */
    public function storeRooms(): BelongsTo
    {
        return $this->belongsTo(StoreRooms::class, 'store_room_id');
    }

    /**
     * @return BelongsTo<Tenants, $this>
     */
    public function tenants(): BelongsTo
    {
        return $this->belongsTo(Tenants::class, 'tenant_id');
    }

    /**
     * HUE-05 D4: nullable, null for every personal reservation.
     */
    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class, 'organization_id');
    }

    /**
     * @return HasMany<Payments, $this>
     */
    public function payments(): HasMany
    {
        return $this->hasMany(Payments::class, 'reservation_id');
    }

    /**
     * @return HasOne<ReservationCancellationObligation, $this>
     */
    public function cancellationObligation(): HasOne
    {
        return $this->hasOne(ReservationCancellationObligation::class, 'reservation_id');
    }

    /**
     * Most recent 'paid' Payments row, by id (insertion order) rather than
     * payment_date, which is client-suppliable and not guaranteed monotonic.
     */
    public function latestPaidPayment(): ?Payments
    {
        return $this->payments->sortByDesc('id')->firstWhere('payment_state', 'paid');
    }

    /**
     * Single definition of the HUG-06 gestor cancellation rule: the
     * reservation must be paid (`confirmed` is only reachable from
     * PaymentService's paid branch), priced (legacy rows have a null
     * rent_subtotal and cannot be refunded), and not yet started —
     * strictly future, so a reservation beginning today is NOT cancellable.
     *
     * Both ReservationService::cancelByLandlord()'s guard and
     * landlordIndex()'s `can_be_cancelled` flag call this. Writing the rule
     * twice is exactly how a UI ends up enabling a button the server then
     * rejects with 409 — and the client cannot compute it on its own,
     * because it does not know what "today" is on the server.
     */
    public function isCancellableByLandlord(): bool
    {
        return $this->status === 'confirmed'
            && $this->rent_subtotal !== null
            && Carbon::parse($this->start_date)->startOfDay()->gt(today());
    }

    /**
     * sdd/tenant-self-cancel reconciliation #2: mirrors
     * isCancellableByLandlord()'s date gate EXACTLY (`start_date > today()`,
     * server-side date-only `today()`) so a reservation whose start date is
     * reached or passed is never cancellable via this path either, even
     * though the tenant path also allows `pending` (unpaid) reservations,
     * which the landlord path does not.
     */
    public function isCancellableByTenant(): bool
    {
        return in_array($this->status, ['pending', 'confirmed'], true)
            && Carbon::parse($this->start_date)->startOfDay()->gt(today());
    }

    /**
     * HUC-07 S3: a confirmed reservation whose rental already started and has
     * not ended ("en curso"). Same date-only `today()` as the cancel gates.
     */
    public function isInProgress(): bool
    {
        return $this->status === 'confirmed'
            && Carbon::parse($this->start_date)->startOfDay()->lte(today())
            && Carbon::parse($this->end_date)->startOfDay()->gte(today());
    }

    /**
     * sdd/hug02-payment-hold-expiry: single definition of the payment-hold
     * cutoff instant (`now() - payment_hold_minutes`). Every caller that
     * needs to reason about hold expiry -- scopeActiveHold,
     * scopeExpiredHold, isExpiredHold() -- routes through this one method,
     * so the single tunable (config key, `now()`) lives in one place and
     * `Carbon::setTestNow()`/`$this->travel()` control every caller
     * identically.
     */
    public function holdCutoff(): Carbon
    {
        return now()->subMinutes((int) config('reservations.payment_hold_minutes'));
    }

    /**
     * `pending` rows whose hold has NOT elapsed: `created_at` strictly
     * after the cutoff instant. Exclusive boundary -- a row created
     * EXACTLY at the cutoff is EXPIRED, not active (see scopeExpiredHold).
     */
    public function scopeActiveHold(Builder $query): Builder
    {
        return $query->where('status', 'pending')
            ->where('created_at', '>', $this->holdCutoff());
    }

    /**
     * `pending` rows whose hold HAS elapsed: `created_at` at or before the
     * cutoff instant. Mirrors scopeActiveHold()'s boundary exactly so the
     * two scopes partition every `pending` row with no gap and no overlap.
     */
    public function scopeExpiredHold(Builder $query): Builder
    {
        return $query->where('status', 'pending')
            ->where('created_at', '<=', $this->holdCutoff());
    }

    /**
     * Instance-level mirror of scopeExpiredHold()'s time boundary, for a
     * single already-fetched row (e.g. PaymentService's locked row) where
     * running a new query is unnecessary. Time-only check -- callers decide
     * whether `status === 'pending'` also matters.
     */
    public function isExpiredHold(): bool
    {
        return Carbon::parse($this->created_at)->lte($this->holdCutoff());
    }

    /**
     * sdd/hue-05-reservar-organizacion decision #589 (D12, refined): backs
     * the DELETE /account 409 guard (UserController::destroySelf). "Active"
     * here means a `confirmed` reservation that has NOT ended yet
     * (`end_date >= today`), OR an unexpired `pending` hold
     * (scopeActiveHold's exact cutoff) -- an ended confirmed reservation or
     * an expired hold must stop blocking account deletion, because the
     * `reservations.status` enum never transitions to a terminal
     * "finished" value on its own (only `pending|confirmed|canceled`).
     * Restricted to organization reservations (`organization_id` NOT NULL)
     * created by the given tenant; personal reservations never block D7.
     */
    public function scopeActiveOrganizationHoldFor(Builder $query, int $tenantId): Builder
    {
        return $query->where('tenant_id', $tenantId)
            ->whereNotNull('organization_id')
            ->where(function (Builder $query) {
                $query->where(function (Builder $query) {
                    $query->where('status', 'confirmed')
                        ->whereDate('end_date', '>=', today());
                })->orWhere(function (Builder $query) {
                    $query->activeHold();
                });
            });
    }
}
