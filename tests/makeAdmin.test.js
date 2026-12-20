const User = require('../models/User');
const RefreshToken = require('../models/RefreshToken');
const { promoteUserToAdmin } = require('../services/adminSeedService');
const { ROLES } = require('../config/constants');
const tokenService = require('../services/tokenService');

describe('Initial Admin Promotion CLI Service (make-admin)', () => {
  it('rejects missing or invalid ADMIN_EMAIL values', async () => {
    await expect(promoteUserToAdmin('')).rejects.toThrow('ADMIN_EMAIL');
    await expect(promoteUserToAdmin('not-an-email')).rejects.toThrow('ADMIN_EMAIL');
  });

  it('reports clearly when no registered account exists for ADMIN_EMAIL', async () => {
    await expect(promoteUserToAdmin('missing.user@example.com')).rejects.toThrow(
      'Please register the account first'
    );
  });

  it('promotes an existing registered user to ADMIN without altering password hash, status, or other users, and revokes tokens', async () => {
    const [target, bystander] = await User.create([
      {
        name: 'First Admin',
        email: 'first.admin@example.com',
        phone: '+15557770001',
        password: 'Password123',
        role: ROLES.INTERN,
        isActive: true,
      },
      {
        name: 'Regular Intern',
        email: 'bystander@example.com',
        phone: '+15557770002',
        password: 'Password123',
        role: ROLES.INTERN,
        isActive: true,
      },
    ]);

    const originalHash = (await User.findById(target._id).select('+password')).password;
    await tokenService.issueTokenPair(target);
    expect(await RefreshToken.countDocuments({ user: target._id, revokedAt: null })).toBe(1);

    const result = await promoteUserToAdmin('FIRST.ADMIN@example.com');
    expect(result.promoted).toBe(true);
    expect(result.previousRole).toBe(ROLES.INTERN);
    expect(result.user.role).toBe(ROLES.ADMIN);

    const updatedTarget = await User.findById(target._id).select('+password');
    expect(updatedTarget.password).toBe(originalHash);
    expect(updatedTarget.isActive).toBe(true);
    expect(await RefreshToken.countDocuments({ user: target._id, revokedAt: null })).toBe(0);

    // Bystander account untouched
    const updatedBystander = await User.findById(bystander._id);
    expect(updatedBystander.role).toBe(ROLES.INTERN);

    // Idempotent when run again
    const secondRun = await promoteUserToAdmin('first.admin@example.com');
    expect(secondRun.promoted).toBe(false);
    expect(secondRun.alreadyAdmin).toBe(true);
  });
});
