import { ForbiddenError } from '../middleware/errorHandler.js';

export const GROUP_ROLES = ['owner', 'admin', 'member', 'viewer'];

/**
 * Role-based & resource-ownership authorization helper.
 */
export function assertGroupMember(members, userId) {
  const actor = members.find((m) => m.userId === userId);
  if (!actor) {
    throw new ForbiddenError('You are not a member of this expense group.');
  }
  return actor;
}

export function assertCanUpdateGroup(actor) {
  if (!['owner', 'admin'].includes(actor.role)) {
    throw new ForbiddenError('Only group owners and admins can modify workspace settings.');
  }
}

export function assertCanDeleteGroup(actor) {
  if (actor.role !== 'owner') {
    throw new ForbiddenError('Only a group owner can delete this workspace.');
  }
}

export function assertCanManageMembers(actor) {
  if (!['owner', 'admin'].includes(actor.role)) {
    throw new ForbiddenError('Only group owners and admins can manage members or invite codes.');
  }
}

export function assertCanUpdateMemberRole(actor, targetMember, nextRole) {
  assertCanManageMembers(actor);
  if (targetMember.role === 'owner' && actor.role !== 'owner') {
    throw new ForbiddenError('Only an owner can modify another owner role.');
  }
  if (nextRole === 'owner' && actor.role !== 'owner') {
    throw new ForbiddenError('Only an owner can promote a member to owner.');
  }
}

export function assertCanRemoveMember(actor, targetMember) {
  assertCanManageMembers(actor);
  if (targetMember.role === 'owner') {
    throw new ForbiddenError('Cannot remove a group owner directly.');
  }
}

export function assertCanCreateExpense(actor) {
  if (actor.role === 'viewer') {
    throw new ForbiddenError('Viewers have read-only access and cannot log expenses.');
  }
}

export function assertCanModifyExpense(actor, expense, userId) {
  if (['owner', 'admin'].includes(actor.role)) return;
  if (actor.role === 'viewer') {
    throw new ForbiddenError('Viewers have read-only access.');
  }
  const isCreator = expense.createdByUserId === userId;
  const isPayer = expense.paidByMemberId === actor.id;
  if (!isCreator && !isPayer) {
    throw new ForbiddenError(
      'Members can only edit or delete expenses they created or paid for.',
    );
  }
}

export function assertCanCreateSettlement(actor, fromMember, toMember) {
  if (['owner', 'admin'].includes(actor.role)) return;
  if (actor.role === 'viewer') {
    throw new ForbiddenError('Viewers have read-only access.');
  }
  if (fromMember.id !== actor.id && toMember.id !== actor.id) {
    throw new ForbiddenError(
      'Members can only record settlements involving themselves (ask an admin for third-party settlements).',
    );
  }
}

export function assertCanDeleteSettlement(actor, settlement, userId) {
  if (['owner', 'admin'].includes(actor.role)) return;
  if (actor.role === 'viewer') {
    throw new ForbiddenError('Viewers have read-only access.');
  }
  if (settlement.createdByUserId !== userId && settlement.fromMemberId !== actor.id) {
    throw new ForbiddenError('Members can only revert settlements they recorded or paid.');
  }
}

export function assertCanManageRecurring(actor) {
  if (actor.role === 'viewer') {
    throw new ForbiddenError('Viewers have read-only access and cannot manage recurring bills.');
  }
}
