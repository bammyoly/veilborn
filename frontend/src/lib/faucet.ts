/** Display policy only: the deployed token contract enforces the actual limit. */
export function starterFaucetStatus(policy: string | undefined, lastClaim: number | null, cooldownLeft: number) {
  const oneTime = policy === 'one-per-wallet';
  const claimed = oneTime && lastClaim !== null && lastClaim > 0;
  const checking = oneTime && lastClaim === null;
  const disabled = oneTime ? checking || claimed : cooldownLeft > 0;
  const label = checking ? 'Checking starter claim…'
    : claimed ? 'Starter cSHARD already claimed'
    : !oneTime && cooldownLeft > 0 ? `Starter faucet cooldown (${Math.ceil(cooldownLeft / 60)}m)`
    : 'Claim 500 starter cSHARD';
  return { oneTime, claimed, checking, disabled, label };
}
