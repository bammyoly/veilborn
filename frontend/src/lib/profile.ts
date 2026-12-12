/** Exact order of VeilbornArena.profiles(address), as declared in the ABI. */
export type OnchainProfileTuple = readonly [string, number, number, number, number, boolean, boolean];
export function parseOnchainProfile(p: OnchainProfileTuple) {
  return { handle: p[0], xp: Number(p[1]), wins: Number(p[2]), losses: Number(p[3]), successfulDefenses: Number(p[4]), hasDefenseSquad: Boolean(p[5]), isNpcGuardian: Boolean(p[6]) };
}
