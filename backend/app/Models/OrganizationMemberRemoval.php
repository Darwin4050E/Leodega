<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use LogicException;

/**
 * HUE-03: one removal of a member from an organization. Append-only: rows are
 * inserted by OrganizationMembershipService and never modified or removed.
 */
class OrganizationMemberRemoval extends Model
{
    public $timestamps = false;

    // Written only by OrganizationMembershipService, never from request data.
    protected $fillable = [
        'organization_id',
        'user_id',
        'removed_by_user_id',
        'joined_at',
        'reason',
        'removed_at',
    ];

    protected function casts(): array
    {
        return [
            'joined_at' => 'datetime',
            'removed_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::updating(function () {
            throw new LogicException('Organization member removals are append-only and cannot be updated.');
        });

        static::deleting(function () {
            throw new LogicException('Organization member removals are append-only and cannot be deleted.');
        });
    }

    /**
     * @return BelongsTo<Organization, $this>
     */
    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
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
    public function removedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'removed_by_user_id');
    }
}
