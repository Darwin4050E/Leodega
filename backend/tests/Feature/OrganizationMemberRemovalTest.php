<?php

namespace Tests\Feature;

use App\Enums\NotificationType;
use App\Enums\OrganizationRole;
use App\Models\Notifications;
use App\Models\Organization;
use App\Models\OrganizationMemberRemoval;
use App\Models\Reservations;
use App\Models\Tenants;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/**
 * HUE-03 (escenario 2): DELETE /organizations/{organization}/members/{user}.
 * The organization administrator removes a member: the membership row goes,
 * a removal record and a notification are written, and the reservations the
 * member made for the organization are kept.
 */
class OrganizationMemberRemovalTest extends TestCase
{
    use RefreshDatabase;

    private Organization $organization;

    private User $admin;

    private User $member;

    protected function setUp(): void
    {
        parent::setUp();

        Carbon::setTestNow('2026-12-10 12:00:00');

        $this->admin = $this->tenant();
        $this->member = $this->tenant();
        $this->organization = Organization::factory()
            ->withMember($this->admin, OrganizationRole::ADMIN)
            ->withMember($this->member, OrganizationRole::MEMBER)
            ->create();
        // Fixed join times: the column default uses the database clock, not the test clock.
        $this->organization->users()->updateExistingPivot($this->admin->id, ['joined_at' => '2026-10-01 09:00:00']);
        $this->organization->users()->updateExistingPivot($this->member->id, ['joined_at' => '2026-11-01 09:00:00']);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();

        parent::tearDown();
    }

    private function tenant(): User
    {
        $user = User::factory()->create(['role' => 'tenant', 'state' => 'active']);
        Tenants::factory()->create(['user_id' => $user->id]);

        return $user;
    }

    private function remove(User $as, int $userId, array $body = [], ?Organization $organization = null): TestResponse
    {
        $organization ??= $this->organization;

        return $this->actingAs($as, 'sanctum')
            ->deleteJson("/api/organizations/{$organization->id}/members/{$userId}", $body);
    }

    private function isMember(User $user): bool
    {
        return $this->organization->users()->whereKey($user->id)->exists();
    }

    public function test_the_admin_removes_a_member()
    {
        $this->remove($this->admin, $this->member->id, ['reason' => 'Ya no trabaja en la empresa'])
            ->assertOk()
            ->assertJsonPath('message', 'Miembro removido de la organización');

        $this->assertFalse($this->isMember($this->member));

        $removal = OrganizationMemberRemoval::sole();
        $this->assertSame($this->organization->id, $removal->organization_id);
        $this->assertSame($this->member->id, $removal->user_id);
        $this->assertSame($this->admin->id, $removal->removed_by_user_id);
        $this->assertSame('Ya no trabaja en la empresa', $removal->reason);
        $this->assertSame('2026-11-01 09:00:00', $removal->joined_at->format('Y-m-d H:i:s'));
    }

    public function test_the_removed_member_is_notified()
    {
        $this->remove($this->admin, $this->member->id, ['reason' => 'Fin de contrato'])->assertOk();

        $notification = Notifications::where('receiver_id', $this->member->id)->sole();
        $this->assertSame(NotificationType::ORGANIZATION_MEMBER_REMOVED->value, $notification->type);
        $this->assertSame($this->admin->id, $notification->sender_id);
        $this->assertStringContainsString($this->organization->name, $notification->body);
        $this->assertStringContainsString('Fin de contrato', $notification->body);
    }

    public function test_the_reason_is_optional()
    {
        $this->remove($this->admin, $this->member->id)->assertOk();

        $this->assertNull(OrganizationMemberRemoval::sole()->reason);
    }

    public function test_a_reason_longer_than_200_characters_is_rejected()
    {
        $this->remove($this->admin, $this->member->id, ['reason' => str_repeat('a', 201)])
            ->assertStatus(422)
            ->assertJsonValidationErrors('reason');

        $this->assertTrue($this->isMember($this->member));
    }

    public function test_a_member_cannot_remove_anyone()
    {
        $other = $this->tenant();
        $this->organization->users()->attach($other->id, ['role' => OrganizationRole::MEMBER->value]);

        $this->remove($this->member, $other->id)->assertForbidden();

        $this->assertTrue($this->organization->users()->whereKey($other->id)->exists());
        $this->assertSame(0, OrganizationMemberRemoval::count());
    }

    public function test_an_outsider_gets_the_same_403()
    {
        $this->remove($this->tenant(), $this->member->id)->assertForbidden();

        $this->assertTrue($this->isMember($this->member));
    }

    public function test_the_admin_cannot_remove_themselves()
    {
        $this->remove($this->admin, $this->admin->id)
            ->assertStatus(422)
            ->assertJsonPath('message', 'No puedes removerte a ti mismo de la organización');

        $this->assertTrue($this->isMember($this->admin));
    }

    public function test_another_admin_cannot_be_removed()
    {
        $otherAdmin = $this->tenant();
        $this->organization->users()->attach($otherAdmin->id, ['role' => OrganizationRole::ADMIN->value]);

        $this->remove($this->admin, $otherAdmin->id)
            ->assertStatus(422)
            ->assertJsonPath('message', 'No puedes remover a un administrador de la organización');

        $this->assertTrue($this->organization->users()->whereKey($otherAdmin->id)->exists());
    }

    public function test_a_user_who_is_not_a_member_is_a_404()
    {
        $this->remove($this->admin, $this->tenant()->id)
            ->assertNotFound()
            ->assertJsonPath('message', 'Este usuario no es miembro de la organización');
    }

    public function test_a_landlord_cannot_use_the_route()
    {
        $landlord = User::factory()->create(['role' => 'landlord', 'state' => 'active']);

        $this->remove($landlord, $this->member->id)->assertForbidden();
    }

    public function test_the_removed_member_loses_access_to_the_panel()
    {
        $this->remove($this->admin, $this->member->id)->assertOk();

        $this->actingAs($this->member, 'sanctum')
            ->getJson("/api/organizations/{$this->organization->id}/panel/summary")
            ->assertForbidden();
    }

    public function test_reservations_made_by_the_removed_member_are_kept()
    {
        $reservation = Reservations::factory()->forOrganization($this->organization)->create([
            'tenant_id' => $this->member->tenant->id,
            'start_date' => '2026-12-20',
            'end_date' => '2026-12-30',
            'status' => 'confirmed',
        ]);

        $this->remove($this->admin, $this->member->id)->assertOk();

        $this->assertSame($this->organization->id, $reservation->fresh()->organization_id);
        $this->assertSame('confirmed', $reservation->fresh()->status);

        $rows = $this->actingAs($this->admin, 'sanctum')
            ->getJson("/api/organizations/{$this->organization->id}/panel/reservations")
            ->assertOk()
            ->json('data');
        $this->assertSame([$reservation->id], array_column($rows, 'id'));
    }

    public function test_the_history_shows_the_join_and_the_removal()
    {
        $this->remove($this->admin, $this->member->id)->assertOk();

        $rows = $this->actingAs($this->admin, 'sanctum')
            ->getJson("/api/organizations/{$this->organization->id}/panel/history")
            ->assertOk()
            ->json('data');

        $removed = collect($rows)->firstWhere('kind', 'member_removed');
        $this->assertSame($this->admin->name, $removed['actor_name']);
        $this->assertSame($this->member->name, $removed['target_label']);
        $this->assertSame(Carbon::parse('2026-12-10 12:00:00')->toISOString(), $removed['occurred_at']);

        $joined = collect($rows)->firstWhere('kind', 'removed_member_joined');
        $this->assertSame($this->member->name, $joined['actor_name']);
        $this->assertSame(Carbon::parse('2026-11-01 09:00:00')->toISOString(), $joined['occurred_at']);

        // The removal is the newest row of the feed.
        $this->assertSame('member_removed', $rows[0]['kind']);
    }

    public function test_the_removed_member_can_be_invited_again()
    {
        $this->remove($this->admin, $this->member->id)->assertOk();

        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/organizations/{$this->organization->id}/invitations", ['email' => $this->member->email])
            ->assertCreated();
    }
}
