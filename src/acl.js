import db from './db.js';

// 返回用户在某个空间内的角色；非成员返回 null
export function spaceRole(spaceId, userId) {
  const row = db
    .prepare('SELECT role FROM space_members WHERE space_id = ? AND user_id = ?')
    .get(spaceId, userId);
  return row ? row.role : null;
}

const WRITE_ROLES = ['owner', 'admin', 'member'];
const MANAGE_ROLES = ['owner', 'admin'];

export function canWriteDoc(role) {
  return role !== null && WRITE_ROLES.includes(role);
}

export function canManageMembers(role) {
  return role !== null && MANAGE_ROLES.includes(role);
}

export function canDeleteSpace(role) {
  return role === 'owner';
}
