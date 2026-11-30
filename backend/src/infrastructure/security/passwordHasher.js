import bcrypt from 'bcryptjs';

export const createPasswordHasher = () => ({
  hash: (plain) => bcrypt.hash(plain, 10),
  verify: (plain, hash) => bcrypt.compare(plain, hash),
});
