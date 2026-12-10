<?php

namespace App\Services;

use App\Enums\NotificationType;
use App\Enums\OrganizationRole;
use App\Exceptions\OrganizationMembershipException;
use App\Models\Organization;
use App\Models\OrganizationMemberRemoval;
use App\Models\User;
use Illuminate\Support\Facades\DB;

/**
 * HUE-03 (escenario 2): an organization administrator removes a member.
 *
 * The membership row is deleted, so the removed user loses access to the
 * organization panel and context at once (every membership check reads
 * `organization_user`). Reservations the user made for the organization are
 * NOT touched: they stay linked to the organization and to the tenant that
 * created them, so they remain in the panel and in the history. A removal row
 * keeps the trace of who left, who removed them and when they had joined.
 */
class OrganizationMembershipService
{
    public const REMOVED_TITLE = 'Ya no eres miembro de una organización';

    /**
     * @throws OrganizationMembershipException
     */
    public function remove(Organization $organization, User $admin, int $userId, ?string $reason = null): OrganizationMemberRemoval
    {
        return DB::transaction(function () use ($organization, $admin, $userId, $reason) {
            $membership = DB::table('organization_user')
                ->where('organization_id', $organization->id)
                ->where('user_id', $userId)
                ->lockForUpdate()
                ->first();

            if ($membership === null) {
                throw OrganizationMembershipException::notAMember();
            }

            if ($userId === $admin->id) {
                throw OrganizationMembershipException::cannotRemoveSelf();
            }

            if ($membership->role === OrganizationRole::ADMIN->value) {
                throw OrganizationMembershipException::cannotRemoveAdmin();
            }

            DB::table('organization_user')->where('id', $membership->id)->delete();

            $removal = OrganizationMemberRemoval::create([
                'organization_id' => $organization->id,
                'user_id' => $userId,
                'removed_by_user_id' => $admin->id,
                'joined_at' => $membership->joined_at,
                'reason' => $reason,
                'removed_at' => now(),
            ]);

            $body = "{$admin->name} te removió de la organización {$organization->name}.";
            if ($reason !== null && $reason !== '') {
                $body .= " Motivo: {$reason}";
            }

            NotificationService::send(
                $admin->id,
                $userId,
                NotificationType::ORGANIZATION_MEMBER_REMOVED,
                self::REMOVED_TITLE,
                $body,
                ['organization_id' => $organization->id]
            );

            return $removal;
        });
    }
}
